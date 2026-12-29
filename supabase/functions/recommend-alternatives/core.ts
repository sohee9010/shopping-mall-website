// AI 대안 추천의 판단 규칙. 네트워크·DB를 쓰지 않는 순수 함수만 둔다 → node --test 로 AI 없이 검증한다.
// AI와 화면이 보낸 값은 모두 믿지 않고, 아래 허용 목록에 있는 값만 통과시킨다.

export const FITS = ['slim', 'regular', 'relaxed', 'oversized'] as const // 붙는 정도 순서
export const MATERIALS = ['cotton', 'knit', 'wool', 'denim', 'linen', 'satin', 'chiffon', 'corduroy', 'blend'] as const
export const STYLES = ['minimal', 'classic', 'casual', 'feminine', 'street', 'sporty'] as const
export const OCCASIONS = ['work', 'daily', 'formal', 'date', 'active'] as const
export const COLORS = [
  '화이트', '아이보리', '크림', '베이지', '카멜', '브라운', '그레이', '차콜', '블랙',
  '네이비', '라이트블루', '인디고', '카키', '핑크', '버건디', '레드', '옐로', '그린', '퍼플',
] as const
export const SUBTYPES = ['니트', '블라우스', '셔츠', '티셔츠', '팬츠', '슬랙스', '데님', '스커트'] as const

const COLOR_FAMILIES: string[][] = [
  ['화이트', '아이보리', '크림'], ['베이지', '카멜', '브라운'], ['그레이', '차콜', '블랙'],
  ['네이비', '라이트블루', '인디고'], ['카키', '그린'], ['핑크', '레드', '버건디', '퍼플'],
]
const SUBTYPE_FAMILIES: string[][] = [['셔츠', '블라우스'], ['팬츠', '슬랙스']]

const LABELS: Record<string, string> = {
  slim: '슬림한 핏', regular: '기본 핏', relaxed: '여유 있는 핏', oversized: '오버핏',
  cotton: '코튼', knit: '니트', wool: '울', denim: '데님', linen: '린넨', satin: '새틴', chiffon: '시폰', corduroy: '코듀로이', blend: '혼방',
  minimal: '미니멀', classic: '클래식', casual: '캐주얼', feminine: '페미닌', street: '스트리트', sporty: '스포티',
  work: '출근', daily: '일상', formal: '격식 있는 자리', date: '데이트', active: '운동',
}
export const label = (v: string): string => LABELS[v] ?? v

export interface Features {
  subtype: string | null
  colors: string[]
  fit: string | null
  materials: string[]
  styles: string[]
  formality: number | null
}
export interface Conditions {
  types: string[] // 문장에서 말한 옷 종류. 빈 배열 = 상관없음
  minPrice: number | null
  maxPrice: number | null
  fits: string[] // 허용하는 핏. 빈 배열 = 상관없음
  occasions: string[]
  styles: string[] // 원하는 분위기: 거르지 않고 점수로만 쓴다
  colors: string[]
  materials: string[]
  excludeColors: string[]
  excludeMaterials: string[]
  excludeStyles: string[]
  formalityMin: number | null
}
export interface Candidate {
  id: number; name: string; brand: string | null; category: string; gender: string
  price: number; stock: number; sales: number; image: string | null
  colors: string[]; fit: string | null; materials: string[]; styles: string[]; occasions: string[]; formality: number | null
}
export interface Suggestion { key: string; label: string; count: number; conditions: Conditions }

export const EMPTY_CONDITIONS: Conditions = {
  types: [],
  minPrice: null, maxPrice: null, fits: [], occasions: [], styles: [], colors: [], materials: [],
  excludeColors: [], excludeMaterials: [], excludeStyles: [], formalityMin: null,
}

// ---- 입력 정리 ----
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const pickList = (v: unknown, allowed: readonly string[]): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && allowed.includes(x)))] : []
const pickOne = (v: unknown, allowed: readonly string[]): string | null => (typeof v === 'string' && allowed.includes(v) ? v : null)
const pickPrice = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100_000_000 ? Math.floor(v) : null
const pickLevel = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null)

export function cleanFeatures(raw: unknown): Features {
  const r = obj(raw)
  return {
    subtype: pickOne(r.subtype, SUBTYPES), colors: pickList(r.colors, COLORS), fit: pickOne(r.fit, FITS),
    materials: pickList(r.materials, MATERIALS), styles: pickList(r.styles, STYLES), formality: pickLevel(r.formality),
  }
}

export function cleanConditions(raw: unknown): Conditions {
  const r = obj(raw)
  return {
    types: pickList(r.types, SUBTYPES),
    minPrice: pickPrice(r.minPrice), maxPrice: pickPrice(r.maxPrice), fits: pickList(r.fits, FITS),
    occasions: pickList(r.occasions, OCCASIONS), styles: pickList(r.styles, STYLES), colors: pickList(r.colors, COLORS),
    materials: pickList(r.materials, MATERIALS), excludeColors: pickList(r.excludeColors, COLORS),
    excludeMaterials: pickList(r.excludeMaterials, MATERIALS), excludeStyles: pickList(r.excludeStyles, STYLES),
    formalityMin: pickLevel(r.formalityMin),
  }
}

/** '10만 원 이하', '5만원대', '89,000원 미만' 같은 분명한 가격 표현을 규칙으로 읽는다 (AI 실패 시 대체 + AI 답 교정) */
export function parsePrice(text: string): { minPrice: number | null; maxPrice: number | null } {
  const won = (n: string, man: string | undefined) => Math.round(Number(n.replace(/,/g, '')) * (man ? 10_000 : 1))
  const num = '(\\d[\\d,]*(?:\\.\\d+)?)\\s*(만)?\\s*(?:원)?'
  let minPrice: number | null = null
  let maxPrice: number | null = null
  const band = text.match(/(\d+)\s*만\s*(?:원)?\s*대/)
  if (band) {
    const base = Number(band[1])
    minPrice = base * 10_000
    maxPrice = (base + (base >= 10 && base % 10 === 0 ? 10 : 1)) * 10_000 - 1
  }
  const max = text.match(new RegExp(`${num}\\s*(이하|미만|이내|까지|안으로|안쪽|아래|밑|안\\s*넘)`))
  if (max) maxPrice = won(max[1], max[2]) - (max[3] === '미만' ? 1 : 0)
  const min = text.match(new RegExp(`${num}\\s*(이상|초과|부터|넘는)`))
  if (min) minPrice = won(min[1], min[2]) + (min[3] === '초과' ? 1 : 0)
  const ok = (n: number | null) => (n !== null && n >= 1_000 ? n : null) // '3개 이하' 같은 숫자를 가격으로 읽지 않는다
  return { minPrice: ok(minPrice), maxPrice: ok(maxPrice) }
}

/** 문장에 분명히 적힌 옷 종류를 규칙으로 읽는다. AI가 문장을 못 읽었을 때만 쓴다 */
export function parseTypes(text: string): string[] {
  const words: [RegExp, string][] = [
    [/청바지|데님|(?<![가-힣])진(?=\s|$|,)/g, '데님'], [/티셔츠|반팔티/g, '티셔츠'], [/블라우스/g, '블라우스'], [/(?<!티)셔츠/g, '셔츠'],
    [/니트|스웨터/g, '니트'], [/스커트|치마/g, '스커트'], [/슬랙스/g, '슬랙스'], [/(?<!청)바지|팬츠/g, '팬츠'],
  ]
  const notWanted = /^\s*(말고|빼고|제외|싫|아닌|대신|에\s|와\s|과\s|랑|이랑|하고\s*어울|위에|안에)/ // '치마에 어울리는 니트', '블라우스 말고 티셔츠'
  return words.filter(([re]) => [...text.matchAll(re)].some((m) => !notWanted.test(text.slice(m.index! + m[0].length)))).map(([, type]) => type)
}

/** AI가 문장에서 뽑은 값 → 검색 조건. '덜 붙게'는 올린 옷의 핏을 기준으로 푼다 */
export function buildConditions(raw: unknown, text: string, imageFit: string | null): Conditions {
  const r = obj(raw)
  const c = cleanConditions(raw)
  const direction = pickOne(r.fitDirection, ['looser', 'tighter'])
  if (direction) {
    const at = imageFit ? FITS.indexOf(imageFit as (typeof FITS)[number]) : -1
    let allowed: string[]
    if (direction === 'looser') allowed = at < 0 ? FITS.slice(1) : FITS.slice(Math.min(at + 1, 2)) // 이미 여유 있는 옷이면 '여유 있는 핏 이상'
    else allowed = at < 0 ? FITS.slice(0, 2) : FITS.slice(0, Math.max(at, 1))
    const both = c.fits.filter((f) => allowed.includes(f))
    c.fits = both.length ? both : [...allowed]
  }
  const excluded = pickList(r.excludeFits, FITS)
  if (excluded.length) c.fits = (c.fits.length ? c.fits : [...FITS]).filter((f) => !excluded.includes(f))
  if (r.neat === true) c.formalityMin = Math.max(c.formalityMin ?? 0, 4)
  const rule = parsePrice(text)
  if (rule.minPrice !== null) c.minPrice = rule.minPrice
  if (rule.maxPrice !== null) c.maxPrice = rule.maxPrice
  // 같은 값이 '원함'과 '제외'에 동시에 있으면 제외를 따른다
  c.colors = c.colors.filter((x) => !c.excludeColors.includes(x))
  c.materials = c.materials.filter((x) => !c.excludeMaterials.includes(x))
  c.styles = c.styles.filter((x) => !c.excludeStyles.includes(x))
  return c
}

// ---- 거르기·정렬 ----
const overlaps = (a: string[], b: string[]) => a.some((x) => b.includes(x))

/** 고객이 쓰는 말과 매장 분류가 다르다: 여성 분류에는 '셔츠·슬랙스'가 없고, 청바지는 분류가 아니라 소재로 알 수 있다 */
function isType(p: Candidate, type: string): boolean {
  const denim = p.materials.includes('denim')
  if (type === '데님') return denim
  if (type === '팬츠') return ['팬츠', '슬랙스', '데님'].includes(p.category)
  if (type === '슬랙스') return ['팬츠', '슬랙스'].includes(p.category) && !denim
  if (type === '셔츠' || type === '블라우스') return ['셔츠', '블라우스'].includes(p.category)
  return p.category === type
}

/** 사용자가 직접 말한 조건은 모두 지켜야 통과한다. 가격은 DB에서도 거르지만 조건 제안 계산에도 같은 함수를 쓴다 */
export function matches(p: Candidate, c: Conditions): boolean {
  if (c.types.length && !c.types.some((t) => isType(p, t))) return false
  if (c.minPrice !== null && p.price < c.minPrice) return false
  if (c.maxPrice !== null && p.price > c.maxPrice) return false
  if (c.fits.length && !(p.fit && c.fits.includes(p.fit))) return false
  if (c.occasions.length && !overlaps(p.occasions, c.occasions)) return false
  if (c.materials.length && !overlaps(p.materials, c.materials)) return false
  if (overlaps(p.materials, c.excludeMaterials) || overlaps(p.styles, c.excludeStyles)) return false
  if (c.formalityMin !== null && (p.formality ?? 0) < c.formalityMin) return false
  const usable = p.colors.filter((x) => !c.excludeColors.includes(x))
  if (c.excludeColors.length && !usable.length) return false
  if (c.colors.length && !overlaps(usable, c.colors)) return false
  return true
}

const sameFamily = (families: string[][], a: string, b: string) => families.some((f) => f.includes(a) && f.includes(b))
const share = (want: string[], have: string[]) => (want.length ? want.filter((x) => have.includes(x)).length / want.length : 0)

/** 올린 옷과 비슷한 정도. 사용자가 말로 바꾼 특징(핏·색 등)은 이미 거르기에 썼으므로 이미지 쪽 점수에서 뺀다 */
export function score(p: Candidate, f: Features | null, c: Conditions): number {
  let s = share(c.styles, p.styles) * 2
  if (!f) return s
  if (f.subtype) s += p.category === f.subtype ? 3 : sameFamily(SUBTYPE_FAMILIES, p.category, f.subtype) ? 2 : 0
  if (!c.colors.length && f.colors.length) {
    const usable = p.colors.filter((x) => !c.excludeColors.includes(x))
    s += overlaps(usable, f.colors) ? 3 : usable.some((a) => f.colors.some((b) => sameFamily(COLOR_FAMILIES, a, b))) ? 1.5 : 0
  }
  if (!c.fits.length && f.fit && p.fit) s += Math.max(0, 2 - Math.abs(FITS.indexOf(f.fit as never) - FITS.indexOf(p.fit as never)))
  if (!c.materials.length) s += share(f.materials, p.materials) * 2
  if (!c.styles.length) s += share(f.styles, p.styles) * 2
  if (c.formalityMin === null && f.formality && p.formality) s += Math.max(0, 1 - Math.abs(f.formality - p.formality) / 2)
  return s
}

export const rank = (list: Candidate[], f: Features | null, c: Conditions): Candidate[] =>
  list.map((p) => ({ p, s: score(p, f, c) })).sort((a, b) => b.s - a.s || b.p.sales - a.p.sales || a.p.id - b.p.id).map((x) => x.p)

// ---- AI 선택 검증 ----
export const MAX_PICKS = 5
export const MIN_PICKS = 3

/** 추천 이유에 숫자·가격·재고 이야기가 있으면 버린다 (가격과 재고는 DB 값만 보여 준다) */
export function safeReason(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.replace(/\s+/g, ' ').trim()
  if (t.length < 5 || t.length > 90) return null
  return /[0-9<>]|만\s*원|천\s*원|재고|품절|할인|세일|무료|최저가|https?:/.test(t) ? null : t
}

export function templateReason(p: Candidate, c: Conditions): string {
  const parts: string[] = []
  if (p.fit) parts.push(label(p.fit))
  const occasion = p.occasions.find((o) => c.occasions.includes(o)) ?? p.occasions[0]
  if (occasion) parts.push(`${label(occasion)}에 어울리는 스타일`)
  return parts.length ? `${parts.join(', ')}의 상품입니다.` : '조건에 맞는 상품입니다.'
}

/** AI가 고른 id 중 후보 목록에 있는 것만 남기고, 부족하면 점수 순서로 채운다 */
export function verifyPicks(raw: unknown, ranked: Candidate[], c: Conditions): { product: Candidate; reason: string }[] {
  const byId = new Map(ranked.map((p) => [p.id, p]))
  const out: { product: Candidate; reason: string }[] = []
  const add = (p: Candidate | undefined, reason: unknown) => {
    if (!p || out.length >= MAX_PICKS || out.some((x) => x.product.id === p.id)) return
    out.push({ product: p, reason: safeReason(reason) ?? templateReason(p, c) })
  }
  const picks = obj(raw).picks
  if (Array.isArray(picks)) for (const x of picks) { const o = obj(x); if (typeof o.id === 'number') add(byId.get(o.id), o.reason) }
  for (const p of ranked) { if (out.length >= MIN_PICKS) break; add(p, null) }
  return out
}

// ---- 다시 추천 ----
export function refine(action: 'cheaper' | 'neater', c: Conditions, shown: Candidate[]): Conditions {
  if (!shown.length) return c
  const next = { ...c }
  if (action === 'cheaper') {
    // 방금 본 상품들의 평균보다 싸게. 가격이 모두 같아도 반드시 내려간다
    const prices = shown.map((p) => p.price)
    const avg = Math.floor(prices.reduce((a, b) => a + b, 0) / prices.length)
    next.maxPrice = Math.min(avg, Math.max(...prices) - 1, c.maxPrice ?? Infinity)
    if (next.minPrice !== null && next.minPrice > next.maxPrice) next.minPrice = null
  } else {
    const avg = shown.reduce((a, p) => a + (p.formality ?? 3), 0) / shown.length
    next.formalityMin = Math.min(5, Math.max(Math.floor(avg) + 1, c.formalityMin ?? 0))
  }
  return next
}

// ---- 조건 풀기 제안 ----
const wonText = (n: number) => `${n.toLocaleString('ko-KR')}원`

/** 화면에 보여 줄 요약: AI가 사진과 문장을 어떻게 이해했는지 사용자가 확인할 수 있게 한다 */
export function summarize(f: Features | null, c: Conditions): { features: string[]; conditions: string[] } {
  const join = (v: string[]) => (v.length ? [v.map(label).join('·')] : [])
  const price = c.minPrice !== null && c.maxPrice !== null ? [`${wonText(c.minPrice)}~${wonText(c.maxPrice)}`]
    : c.maxPrice !== null ? [`${wonText(c.maxPrice)} 이하`] : c.minPrice !== null ? [`${wonText(c.minPrice)} 이상`] : []
  const excluded = [...c.excludeColors, ...c.excludeMaterials, ...c.excludeStyles]
  return {
    features: f ? [...(f.subtype ? [f.subtype] : []), ...join(f.colors), ...(f.fit ? [label(f.fit)] : []), ...join(f.materials.filter((m) => label(m) !== f.subtype)), ...join(f.styles)] : [],
    conditions: [
      ...join(c.types), ...price, ...join(c.fits), ...join(c.occasions), ...join(c.styles), ...join(c.colors), ...join(c.materials.filter((m) => !c.types.includes(label(m)))),
      ...(c.formalityMin !== null ? [`단정함 ${c.formalityMin}단계 이상`] : []),
      ...(excluded.length ? [`${excluded.map(label).join('·')} 제외`] : []),
    ],
  }
}

/** 조건을 하나씩(안 되면 가격과 함께 둘) 풀어 보고, 실제로 상품이 더 나오는 것만 제안한다 */
export function suggest(all: Candidate[], c: Conditions): Suggestion[] {
  const base = all.filter((p) => matches(p, c)).length
  const count = (x: Conditions) => all.filter((p) => matches(p, x)).length
  const options: { key: string; label: string; conditions: Conditions }[] = []
  if (c.types.length) options.push({ key: 'types', label: `'${c.types.join('·')}' 조건 빼기`, conditions: { ...c, types: [] } })
  if (c.fits.length) options.push({ key: 'fits', label: '핏 조건 빼기', conditions: { ...c, fits: [] } })
  if (c.occasions.length) options.push({ key: 'occasions', label: `'${c.occasions.map(label).join('·')}' 조건 빼기`, conditions: { ...c, occasions: [] } })
  if (c.colors.length) options.push({ key: 'colors', label: '색 조건 빼기', conditions: { ...c, colors: [] } })
  if (c.materials.length) options.push({ key: 'materials', label: '소재 조건 빼기', conditions: { ...c, materials: [] } })
  if (c.formalityMin !== null) options.push({ key: 'formality', label: '단정함 조건 빼기', conditions: { ...c, formalityMin: null } })
  if (c.excludeColors.length || c.excludeMaterials.length || c.excludeStyles.length)
    options.push({ key: 'exclude', label: '제외 조건 빼기', conditions: { ...c, excludeColors: [], excludeMaterials: [], excludeStyles: [] } })
  if (c.minPrice !== null) options.push({ key: 'minPrice', label: '최소 가격 빼기', conditions: { ...c, minPrice: null } })

  // 예산: 없애지 않고, 다음으로 싼 상품이 들어오는 금액까지만 올린다
  const raise = (x: Conditions) => {
    if (x.maxPrice === null) return null
    const above = all.filter((p) => p.price > x.maxPrice! && matches(p, { ...x, maxPrice: null })).map((p) => p.price)
    if (!above.length) return null
    const to = Math.ceil(Math.min(...above) / 10_000) * 10_000
    return { conditions: { ...x, maxPrice: to }, text: `예산을 ${wonText(to)}까지 올리기` }
  }
  const price = raise(c)
  const singles = [...(price ? [{ key: 'maxPrice', label: price.text, conditions: price.conditions }] : []), ...options]
    .map((o) => ({ ...o, count: count(o.conditions) })).filter((o) => o.count > base)
  if (singles.length) return singles.sort((a, b) => Number(b.key === 'maxPrice') - Number(a.key === 'maxPrice') || b.count - a.count).slice(0, 3)

  const pairs: Suggestion[] = []
  options.forEach((o, i) => {
    const r = raise(o.conditions)
    if (r) pairs.push({ key: `${o.key}+maxPrice`, label: `${o.label} + ${r.text}`, conditions: r.conditions, count: count(r.conditions) })
    options.slice(i + 1).forEach((q) => {
      const merged = { ...o.conditions } as unknown as Record<string, unknown>
      for (const [k, v] of Object.entries(q.conditions)) if (JSON.stringify(v) !== JSON.stringify((c as unknown as Record<string, unknown>)[k])) merged[k] = v
      const conditions = merged as unknown as Conditions
      pairs.push({ key: `${o.key}+${q.key}`, label: `${o.label} + ${q.label}`, conditions, count: count(conditions) })
    })
  })
  return pairs.filter((o) => o.count > base).sort((a, b) => b.count - a.count).slice(0, 3)
}

// ---- 업로드 검사 ----
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
/** 파일 이름이나 브라우저가 보낸 형식이 아니라 실제 앞부분 바이트로 JPG·PNG·WebP를 판별한다 */
export function detectImageType(b: Uint8Array): string | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x)
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  return null
}
