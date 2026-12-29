// =====================================================================
// AI 대안 추천 Edge Function
// =====================================================================
// 요청(FormData): kind 상의|하의, gender 여성|남성|전체, text 원하는 조건, image 옷 사진
//   다시 추천: state(직전 응답의 state JSON), action cheaper|neater, shownIds(JSON 배열)
// 순서
//   1) 로그인·입력 검사 → 하루 사용 횟수 차감
//   2) AI: 사진 특징, 문장 조건을 JSON으로 추출 (동시에)
//   3) DB: 종류·성별·가격·판매 상태·재고로 거르기 → 핏·상황·제외 조건 거르기 → 비슷한 순서로 정렬
//   4) AI: 상위 후보 안에서만 선택. 서버가 id를 후보와 대조하고, 응답 직전에 DB를 다시 읽어 가격·재고를 확정
//   5) AI가 실패하면 판매량순 일반 검색 결과(mode: basic), 선택만 실패하면 비슷한 순서(mode: tags), 결과가 없으면 none
// 이미지는 이 요청의 메모리에서만 쓰고 저장하지 않는다.
// =====================================================================
import '@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from '@supabase/supabase-js'
import {
  buildConditions, cleanConditions, cleanFeatures, detectImageType, EMPTY_CONDITIONS, matches, MAX_IMAGE_BYTES, MAX_PICKS,
  parsePrice, parseTypes, rank, refine, suggest, summarize, verifyPicks,
} from './core.ts'
import type { Candidate, Conditions, Features } from './core.ts'
import { choose, readImage, readSentence } from './gemini.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const MAX_TEXT = 200
const MAX_BODY_BYTES = MAX_IMAGE_BYTES + 64 * 1024
const AI_CANDIDATES = 12
const limitOf = (name: string, fallback: number) => {
  const n = Number(Deno.env.get(name))
  return Number.isInteger(n) && n > 0 ? n : fallback
}

function serviceKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
  return keys.default ?? Object.values(keys)[0]
}

/** 크기를 속인 요청도 막도록, 실제로 읽은 바이트가 한도를 넘으면 그 자리에서 멈춘다 */
async function readBody(req: Request): Promise<Uint8Array | null> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return null
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of req.body ?? []) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) return null
    chunks.push(chunk)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

const parseJson = (v: FormDataEntryValue | null): unknown => {
  try { return typeof v === 'string' ? JSON.parse(v) : null } catch { return null }
}

/** 실패 종류만 남긴다. 사용자의 문장이나 사진은 로그에 쓰지 않는다 */
async function attempt(step: string, run: () => Promise<unknown>): Promise<{ ok: boolean; value: unknown }> {
  try { return { ok: true, value: await run() } }
  catch (e) { console.error(`AI ${step} 실패:`, e instanceof Error ? e.message : 'unknown'); return { ok: false, value: null } }
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { code: 'METHOD_NOT_ALLOWED' })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } })

  // ---- 1. 로그인·입력 검사 ----
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = await db.auth.getUser(token)
  if (!auth?.user) return json(401, { code: 'UNAUTHORIZED', message: '로그인 후 이용할 수 있습니다' })

  const body = await readBody(req)
  if (!body) return json(413, { code: 'IMAGE_TOO_LARGE', message: '이미지는 5MB 이하만 올릴 수 있습니다' })
  let form: FormData
  try { form = await new Response(body, { headers: { 'Content-Type': req.headers.get('content-type') ?? '' } }).formData() }
  catch { return json(400, { code: 'INVALID_REQUEST', message: '요청 형식이 올바르지 않습니다' }) }

  const kind = form.get('kind')
  const gender = form.get('gender') ?? '전체'
  if (kind !== '상의' && kind !== '하의') return json(400, { code: 'INVALID_KIND', message: '상의와 하의 중 하나를 골라 주세요' })
  if (gender !== '여성' && gender !== '남성' && gender !== '전체') return json(400, { code: 'INVALID_GENDER', message: '성별 선택을 확인해 주세요' })
  const textValue = form.get('text')
  const text = typeof textValue === 'string' ? textValue.trim() : ''
  if (text.length > MAX_TEXT) return json(400, { code: 'TEXT_TOO_LONG', message: `조건은 ${MAX_TEXT}자 이하로 적어 주세요` })

  const state = parseJson(form.get('state')) as { features?: unknown; conditions?: unknown } | null
  const action = form.get('action')
  const file = form.get('image')
  let image: { bytes: Uint8Array; type: string } | null = null
  if (!state && file instanceof File && file.size > 0) {
    if (file.size > MAX_IMAGE_BYTES) return json(413, { code: 'IMAGE_TOO_LARGE', message: '이미지는 5MB 이하만 올릴 수 있습니다' })
    const bytes = new Uint8Array(await file.arrayBuffer())
    const type = detectImageType(bytes)
    if (!type) return json(415, { code: 'INVALID_IMAGE', message: 'JPG, PNG, WebP 이미지만 올릴 수 있습니다' })
    image = { bytes, type }
  }
  if (!state && !image && !text) return json(400, { code: 'EMPTY_REQUEST', message: '옷 사진이나 원하는 조건을 입력해 주세요' })

  const find = async (c: Pick<Conditions, 'minPrice' | 'maxPrice'>, ids: number[] | null = null): Promise<Candidate[]> => {
    const { data, error } = await db.rpc('find_alternative_candidates', {
      p_kind: kind, p_gender: gender === '전체' ? null : gender, p_min_price: c.minPrice, p_max_price: c.maxPrice, p_ids: ids,
    })
    if (error) throw new Error(`후보 조회 실패: ${error.message}`)
    return data as Candidate[]
  }

  const notices: string[] = []
  const { data: allowed, error: quotaError } = await db.rpc('consume_ai_quota', {
    p_user_id: auth.user.id, p_user_limit: limitOf('AI_DAILY_USER_LIMIT', 30), p_total_limit: limitOf('AI_DAILY_TOTAL_LIMIT', 200),
  })
  if (quotaError) console.error('사용 횟수 확인 실패:', quotaError.message)
  const aiAllowed = allowed === true // 횟수를 확인하지 못하면 AI를 쓰지 않는다 (비용 보호)
  if (!aiAllowed) notices.push('오늘 AI 추천 사용 횟수를 모두 써서 AI 없이 보여 드립니다.')

  // ---- 2. 특징과 조건 ----
  let features: Features | null = null
  let conditions: Conditions = EMPTY_CONDITIONS
  let basic = false
  if (state) {
    features = state.features ? cleanFeatures(state.features) : null
    conditions = cleanConditions(state.conditions)
    if (action === 'cheaper' || action === 'neater') {
      const rawIds = parseJson(form.get('shownIds'))
      const ids = Array.isArray(rawIds) ? rawIds.filter((x): x is number => Number.isSafeInteger(x)).slice(0, MAX_PICKS) : []
      // 기준 가격은 화면이 보낸 값이 아니라 DB에서 다시 읽는다
      conditions = refine(action, conditions, ids.length ? await find(EMPTY_CONDITIONS, ids) : [])
    }
  } else if (aiAllowed) {
    const [seen, read] = await Promise.all([
      image ? attempt('이미지 분석', () => readImage(image!.bytes, image!.type, kind)) : null,
      text ? attempt('문장 분석', () => readSentence(text)) : null,
    ])
    image = null
    if (seen?.ok && (seen.value as { found?: unknown })?.found === true) features = cleanFeatures(seen.value)
    else if (seen) notices.push(`${seen.ok ? `사진에서 ${kind}를 찾지 못해` : '사진을 분석하지 못해'} ${text ? '적어 주신 조건만 사용했습니다.' : '일반 검색 결과를 보여 드립니다.'}`)
    if (read && !read.ok) basic = true
    else if (read) conditions = buildConditions(read.value, text, features?.fit ?? null)
    if (!features && !text) basic = true
  } else basic = true

  if (basic) {
    conditions = { ...EMPTY_CONDITIONS, types: parseTypes(text), ...parsePrice(text) }
    if (aiAllowed && text) notices.push('AI 분석에 실패해 일반 검색 결과를 보여 드립니다. 가격과 옷 종류 외의 조건은 반영되지 않았습니다.')
    else if (text) notices.push('가격과 옷 종류 외의 조건은 반영되지 않았습니다.')
  }

  // ---- 3. DB로 거르고 정렬 ----
  const found = (await find(conditions)).filter((p) => matches(p, conditions))
  const ranked = basic ? found : rank(found, features, conditions) // 일반 검색은 DB가 준 판매량 순서 그대로

  // ---- 4. 후보 안에서 선택 + 재확인 ----
  let mode: 'ai' | 'tags' | 'basic' | 'none' = basic ? 'basic' : 'tags'
  let picks: { product: Candidate; reason: string | null }[] = []
  if (basic) picks = ranked.slice(0, MAX_PICKS).map((product) => ({ product, reason: null }))
  else if (ranked.length) {
    const top = ranked.slice(0, AI_CANDIDATES)
    const chosen = aiAllowed ? await attempt('상품 선택', () => choose(top, features, conditions)) : null
    if (chosen?.ok) mode = 'ai'
    else if (chosen) notices.push('AI가 추천 이유를 쓰지 못해 비슷한 순서로 보여 드립니다.')
    picks = chosen?.ok ? verifyPicks(chosen.value, top, conditions)
      : verifyPicks({ picks: top.slice(0, MAX_PICKS).map((p) => ({ id: p.id })) }, top, conditions)
  }
  if (picks.length) {
    // AI를 기다리는 동안 품절되거나 가격이 바뀌었을 수 있다 → 지금 DB 값으로 확정
    const fresh = new Map((await find(conditions, picks.map((x) => x.product.id))).map((p) => [p.id, p]))
    picks = picks.flatMap((x) => {
      const product = fresh.get(x.product.id)
      return product && matches(product, conditions) ? [{ ...x, product }] : []
    })
  }

  if (!picks.length) mode = 'none'

  // ---- 5. 결과가 3개보다 적으면 어떤 조건을 풀지 제안 ----
  const suggestions = picks.length < 3 ? suggest(await find(EMPTY_CONDITIONS), conditions) : []

  return json(200, {
    mode, notices, suggestions,
    products: picks.map(({ product: p, reason }) => ({
      id: p.id, name: p.name, brand: p.brand, price: p.price, stock: p.stock, image: p.image,
      colors: p.colors.filter((x) => !conditions.excludeColors.includes(x)), reason,
    })),
    summary: summarize(features, conditions),
    state: { features, conditions },
  })
}

Deno.serve(async (req) => {
  try { return await handle(req) }
  catch (e) {
    console.error('추천 처리 실패:', e instanceof Error ? e.message : 'unknown')
    return json(500, { code: 'RECOMMEND_FAILED', message: '추천을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요' })
  }
})
