// =====================================================================
// AI 대안 추천 평가: 테스트 20개로 기존 키워드 검색과 비교한다 (로컬 DB 전용)
// =====================================================================
// node scripts/eval/run.mjs --check   AI 없이 테스트마다 정답 상품이 몇 개인지만 확인
// node scripts/eval/run.mjs           실제 실행 → docs/eval/results.json, results.md (Gemini 호출, 약 5분)
// node scripts/eval/run.mjs --report  저장된 results.json으로 results.md만 다시 만든다 (AI 호출 없음)
//   옵션: --cases <테스트 파일> --out <docs/eval의 결과 이름> (기본: cases.json, results)
//   먼저 켜 둘 것: npm run db:start, npx supabase functions serve --env-file supabase/functions/.env
//
// 비교 대상 (모두 첫 5개만 채점)
//   A 문장 검색   : 문장을 검색창에 그대로 입력. 사진만 있는 테스트는 고객이 칠 만한 말(query)
//   B 핵심어+가격 : 고객이 핵심 단어를 골라 치고 가격 필터도 직접 넣음 (기존 검색을 잘 쓴 경우)
//   C AI 추천     : recommend-alternatives 함수
// 채점은 추천 코드(core.ts)를 쓰지 않고 여기서 따로 한다. 상품 속성은 결과를 받은 뒤 DB에서 읽는다.
// 기존 검색은 다시 구현하지 않고 사이트가 쓰는 advancedSearchProducts를 그대로 부른다.
// =====================================================================
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createClient } from '@supabase/supabase-js'

process.loadEnvFile('.env.local')
const { VITE_SUPABASE_URL: URL_, VITE_SUPABASE_ANON_KEY: ANON, SUPABASE_LOCAL_SECRET_KEY: SECRET } = process.env
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_ ?? '')) throw new Error('로컬 DB에서만 실행합니다')
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1] }
const { cases } = JSON.parse(readFileSync(`scripts/eval/${arg('--cases', 'cases.json')}`, 'utf8'))
const OUT = `docs/eval/${arg('--out', 'results')}`
const TOP = 5
const GAP_MS = 14_000 // 무료 등급의 분당 호출 제한에 걸리지 않게 요청 사이를 띄운다. 응답 시간에는 넣지 않는다
const GROUP = { 12: ['여성', '상의'], 14: ['여성', '하의'], 22: ['남성', '상의'], 23: ['남성', '하의'] }

const db = createClient(URL_, SECRET, { auth: { persistSession: false } })
const loadProducts = async () => {
  const { data, error } = await db.from('products')
    .select('id,name,price,stock,status,image_urls,category:categories(name,parent_id),tag:product_tags(*),variants:product_variants(option1,stock,is_active)')
  if (error) throw error
  return new Map(data.map((p) => {
    const colorSkus = p.variants.filter((v) => v.is_active && v.option1 && (p.tag?.colors ?? []).length === 0)
    const [gender, kind] = GROUP[p.category?.parent_id] ?? []
    return [p.id, {
      ...p, gender, kind, category: p.category?.name,
      soldOut: p.status !== 'forsale' || !p.variants.some((v) => v.is_active && v.stock > 0),
      colors: colorSkus.length ? [...new Set(colorSkus.filter((v) => v.stock > 0).map((v) => v.option1))] : p.tag?.colors ?? [],
    }]
  }))
}

/** 어긋난 조건 목록. 비어 있으면 조건에 모두 맞는 상품 */
const wrong = (p, c) => {
  const e = c.expect
  const t = p.tag
  const some = (a, b) => a.some((x) => b.includes(x))
  return [
    p.soldOut && '품절', p.gender !== c.gender && '성별', p.kind !== c.kind && '상하의',
    e.category && !e.category.includes(p.category) && '종류',
    e.minPrice && p.price < e.minPrice && '최소 가격', e.maxPrice && p.price > e.maxPrice && '최대 가격',
    e.fits && !e.fits.includes(t?.fit) && '핏', e.occasions && !some(t?.occasions ?? [], e.occasions) && '상황',
    e.materials && !some(t?.materials ?? [], e.materials) && '소재', e.formalityMin && (t?.formality ?? 0) < e.formalityMin && '단정함',
    e.colors && !some(p.colors, e.colors) && '색', e.excludeStyles && some(t?.styles ?? [], e.excludeStyles) && '제외 스타일',
    e.excludeColors && !p.colors.some((x) => !e.excludeColors.includes(x)) && '제외 색',
  ].filter(Boolean)
}

let products = await loadProducts()
const answersOf = (c) => [...products.values()].filter((p) => p.name !== c.photo && !wrong(p, c).length).length
if (process.argv.includes('--check')) {
  for (const c of cases) console.log(c.id, `정답 ${answersOf(c)}개`, c.photo && ![...products.values()].some((p) => p.name === c.photo) ? '사진 상품 없음!' : '', '|', c.text || `(사진만) ${c.photo}`)
} else if (process.argv.includes('--report')) {
  const saved = JSON.parse(readFileSync(`${OUT}.json`, 'utf8'))
  report(saved.rows, saved.ranAt)
} else await main()

async function main() {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
  const { advancedSearchProducts } = await vite.ssrLoadModule('/src/services/productService.ts')
  const auth = await createClient(URL_, ANON).auth.signInWithPassword({ email: 'customer@etage.test', password: 'etage1234!' })
  if (auth.error) throw auth.error
  await advancedSearchProducts('준비', {}) // 첫 연결 시간은 재지 않는다

  const timed = async (fn) => { const s = performance.now(); const value = await fn(); return { value, ms: Math.round(performance.now() - s) } }
  const photo = async (c) => {
    const src = [...products.values()].find((p) => p.name === c.photo).image_urls[0]
    if (src.startsWith('/')) return readFileSync(`public${src.replace('/shopping-mall-website', '')}`)
    const r = await fetch(src)
    if (!r.ok) throw new Error(`사진 받기 실패: ${c.photo}`)
    return Buffer.from(await r.arrayBuffer())
  }
  const recommend = async (c, image) => {
    const form = new FormData()
    form.append('kind', c.kind); form.append('gender', c.gender); form.append('text', c.text)
    if (image) form.append('image', new Blob([image]), 'photo')
    const r = await fetch(`${URL_}/functions/v1/recommend-alternatives`, { method: 'POST', headers: { Authorization: `Bearer ${auth.data.session.access_token}`, apikey: ANON }, body: form })
    const body = await r.json()
    if (!r.ok) throw new Error(`${c.id} HTTP ${r.status} ${body.code}`)
    return body
  }

  const rows = []
  for (const [i, c] of cases.entries()) {
    const image = c.photo ? await photo(c) : null
    if (i) await new Promise((done) => setTimeout(done, GAP_MS))
    const a = await timed(() => advancedSearchProducts(c.query, {}))
    const b = await timed(() => advancedSearchProducts(c.keyword, c.priceFilter ?? {}))
    const ai = await timed(() => recommend(c, image))
    products = await loadProducts()
    const grade = (list, ms) => {
      const shown = list.map((p) => products.get(p.id)).filter((p) => p.name !== c.photo).slice(0, TOP)
      return { ms, items: shown.map((p) => ({ name: p.name, wrong: wrong(p, c), soldOut: p.soldOut })) }
    }
    const row = {
      id: c.id, answers: answersOf(c), A: grade(a.value, a.ms), B: grade(b.value, b.ms),
      C: { ...grade(ai.value.products, ai.ms), mode: ai.value.mode, summary: ai.value.summary, suggestions: ai.value.suggestions.map((s) => s.label),
        priceMismatch: ai.value.products.filter((p) => p.price !== products.get(p.id).price).length },
    }
    rows.push(row)
    console.log(c.id, `정답 ${row.answers}`, ...['A', 'B', 'C'].map((k) => `${k} ${row[k].items.filter((x) => !x.wrong.length).length}/${row[k].items.length} ${row[k].ms}ms`), row.C.mode)
  }
  await vite.close()
  const ranAt = new Date().toISOString()
  writeFileSync(`${OUT}.json`, JSON.stringify({ ranAt, rows }, null, 2) + '\n')
  report(rows, ranAt)
}

function report(rows, ranAt) {
  const good = (r) => r.items.filter((x) => !x.wrong.length).length
  // 정답 상품이 없는 테스트는 아무것도 보여 주지 않아야 맞다
  const rate = (row, k) => (row[k].items.length ? good(row[k]) / row[k].items.length : row.answers ? 0 : 1)
  // 기존 검색 화면에는 성별·상하의 선택이 없다 → 그 차이를 뺀 비교도 함께 낸다
  const looseRate = (row, k) => {
    const ok = row[k].items.filter((x) => x.wrong.every((w) => w === '성별' || w === '상하의')).length
    return row[k].items.length ? ok / row[k].items.length : row.answers ? 0 : 1
  }
  const pct = (n) => `${Math.round(n * 100)}%`
  const median = (v) => { const s = [...v].sort((x, y) => x - y); return Math.round((s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2) }
  const line = (label, fn) => `| ${label} | ${['A', 'B', 'C'].map(fn).join(' | ')} |`
  const avg = (list, k) => pct(list.reduce((s, r) => s + rate(r, k), 0) / list.length)
  const photo = rows.filter((r) => r.id.startsWith('I'))
  const text = rows.filter((r) => !r.id.startsWith('I'))
  const md = `# AI 대안 추천 평가 결과

자동 생성: \`node scripts/eval/run.mjs\` (${new Date(ranAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} 실행, 로컬 DB, 테스트당 1회)

| | A 문장 그대로 검색 | B 핵심어 + 가격 필터 | C AI 추천 |
|---|---|---|---|
${line(`조건 일치율 (전체 ${rows.length}개)`, (k) => avg(rows, k))}${photo.length ? `
${line(`조건 일치율 (사진 ${photo.length}개)`, (k) => avg(photo, k))}
${line(`조건 일치율 (문장 ${text.length}개)`, (k) => avg(text, k))}` : ''}
${line('조건 일치율 (성별·상하의는 채점에서 제외)', (k) => pct(rows.reduce((s, r) => s + looseRate(r, k), 0) / rows.length))}
${line('맞는 상품을 1개 이상 찾은 테스트', (k) => { const has = rows.filter((r) => r.answers); return `${has.filter((r) => good(r[k])).length} / ${has.length}` })}
${line('보여 준 상품 중 조건에 맞는 상품', (k) => `${rows.reduce((s, r) => s + good(r[k]), 0)} / ${rows.reduce((s, r) => s + r[k].items.length, 0)}`)}
${line('품절 상품을 보여 준 수', (k) => rows.reduce((s, r) => s + r[k].items.filter((x) => x.soldOut).length, 0))}
${line('응답 시간 중앙값', (k) => `${median(rows.map((r) => r[k].ms))}ms`)}
${line('응답 시간 최댓값', (k) => `${Math.max(...rows.map((r) => r[k].ms))}ms`)}

- 조건 일치율: 첫 ${TOP}개 중 기대 조건을 **모두** 만족한 비율을 테스트마다 구해 평균. 맞는 상품이 있는데 아무것도 못 보여 주면 0%, 맞는 상품이 없을 때 아무것도 안 보여 주면 100%.
- '성별·상하의 제외' 줄은 결과를 본 뒤 추가했다. 기존 검색에는 성별 선택이 없어 불리하므로, 그 영향을 뺀 값도 보여 주기 위해서다.
- 품절 상품이 0개인 것은 기존 검색도 판매 중인 상품만 보여 주기 때문에 AI 추천만의 장점은 아니다.
- AI 추천의 가격이 DB와 다른 상품: ${rows.reduce((s, r) => s + r.C.priceMismatch, 0)}개
- AI 추천의 처리 방식: ${Object.entries(Object.groupBy(rows, (r) => r.C.mode)).map(([m, v]) => `${m} ${v.length}건`).join(', ')} (ai = AI가 고름, tags = AI 선택 실패로 비슷한 순서, basic = 일반 검색으로 대체, none = 맞는 상품 없음)

## 테스트별 결과 (조건에 맞는 상품 / 보여 준 상품)

| 테스트 | 입력 | DB의 정답 수 | A | B | C | C가 어긴 조건 |
|---|---|---|---|---|---|---|
${rows.map((r) => {
    const c = cases.find((x) => x.id === r.id)
    const bad = [...new Set(r.C.items.flatMap((x) => x.wrong))].join(', ')
    return `| ${r.id} | ${c.photo ? '사진' : ''}${c.photo && c.text ? ' + ' : ''}${c.text} (${c.gender} ${c.kind}) | ${r.answers} | ${['A', 'B', 'C'].map((k) => `${good(r[k])}/${r[k].items.length}`).join(' | ')} | ${bad || '-'} |`
  }).join('\n')}
`
  writeFileSync(`${OUT}.md`, md)
  console.log(md.split('\n## ')[0])
}
