// 실행: npm run test:recommend  (AI·DB 없이 판단 규칙만 검사)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildConditions, cleanConditions, cleanFeatures, detectImageType, EMPTY_CONDITIONS as E, matches, parsePrice, parseTypes, rank, refine,
  safeReason, suggest, summarize, verifyPicks,
} from './core.ts'
import type { Candidate } from './core.ts'

const p = (id: number, o: Partial<Candidate> = {}): Candidate => ({
  id, name: `상품${id}`, brand: 'B', category: '셔츠', gender: '남성', price: 90_000, stock: 5, sales: 0, image: null,
  colors: ['블랙'], fit: 'regular', materials: ['cotton'], styles: ['minimal'], occasions: ['work'], formality: 4, ...o,
})

test('가격 문장을 규칙으로 읽는다', () => {
  const max = (s: string) => parsePrice(s).maxPrice
  assert.equal(max('10만 원 이하, 덜 붙게, 출근용'), 100_000)
  assert.equal(max('10만원 미만'), 99_999)
  assert.equal(max('89,000원까지'), 89_000)
  assert.equal(max('7.5만원 안 넘는 걸로'), 75_000)
  assert.deepEqual(parsePrice('5만원대 티셔츠'), { minPrice: 50_000, maxPrice: 59_999 })
  assert.deepEqual(parsePrice('10만원대'), { minPrice: 100_000, maxPrice: 199_999 })
  assert.deepEqual(parsePrice('5만원 이상 10만원 이하'), { minPrice: 50_000, maxPrice: 100_000 })
  assert.deepEqual(parsePrice('색은 3개 이하'), { minPrice: null, maxPrice: null })
})

test('AI가 가격을 틀려도 문장에 적힌 금액을 따른다', () => {
  assert.equal(buildConditions({ maxPrice: 1_000_000 }, '10만 원 이하', null).maxPrice, 100_000)
})

test("'덜 붙게'는 올린 옷보다 여유 있는 핏을, 이미 여유 있으면 그 이상을 허용한다", () => {
  const fits = (img: string | null) => buildConditions({ fitDirection: 'looser' }, '', img).fits
  assert.deepEqual(fits('slim'), ['regular', 'relaxed', 'oversized'])
  assert.deepEqual(fits('regular'), ['relaxed', 'oversized'])
  assert.deepEqual(fits('relaxed'), ['relaxed', 'oversized'])
  assert.deepEqual(fits('oversized'), ['relaxed', 'oversized'])
  assert.deepEqual(fits(null), ['regular', 'relaxed', 'oversized'])
})

test('허용 목록에 없는 값과 잘못된 형식은 버린다', () => {
  assert.deepEqual(cleanConditions({ fits: ['slim', 'x'], maxPrice: '1', formalityMin: 9, colors: 'x' }), { ...E, fits: ['slim'] })
  assert.deepEqual(cleanConditions(null), E)
  assert.equal(cleanFeatures({ fit: 'huge' }).fit, null)
})

test('직접 말한 조건은 모두 지킨다', () => {
  assert.equal(matches(p(1), { ...E, maxPrice: 90_000, fits: ['regular'], occasions: ['work', 'date'] }), true)
  assert.equal(matches(p(1), { ...E, maxPrice: 89_999 }), false)
  assert.equal(matches(p(1), { ...E, excludeColors: ['블랙'] }), false)
  assert.equal(matches(p(1, { colors: ['블랙', '화이트'] }), { ...E, excludeColors: ['블랙'] }), true)
  assert.equal(matches(p(1), { ...E, excludeMaterials: ['cotton'] }), false)
  assert.equal(matches(p(1, { fit: null }), { ...E, fits: ['regular'] }), false)
})

test('올린 옷과 비슷한 상품이 앞에 온다', () => {
  const f = cleanFeatures({ subtype: '니트', colors: ['블랙'], fit: 'relaxed', materials: ['knit'], styles: ['minimal'], formality: 3 })
  const same = p(2, { category: '니트', fit: 'relaxed', materials: ['knit'], formality: 3 })
  assert.deepEqual(rank([p(1, { sales: 99 }), same], f, E).map((x) => x.id), [2, 1])
})

test('AI가 만든 상품 id는 후보에 없으면 버리고, 부족하면 후보로 채운다', () => {
  const list = [p(1), p(2), p(3), p(4)]
  const out = verifyPicks({ picks: [{ id: 999, reason: '없는 상품입니다' }, { id: 3, reason: '출근할 때 입기 좋습니다' }, { id: 3, reason: '중복 상품입니다' }] }, list, E)
  assert.deepEqual(out.map((x) => x.product.id), [3, 1, 2])
  assert.deepEqual(verifyPicks('깨진 답', list, E).map((x) => x.product.id), [1, 2, 3])
  assert.deepEqual(verifyPicks({ picks: [{ id: 1, reason: '' }] }, [], E), [])
})

test('추천 이유에 가격·재고·숫자가 있으면 쓰지 않는다', () => {
  for (const bad of ['단돈 5만 원입니다', '재고가 넉넉합니다', '지금 30% 저렴합니다', '짧음', null]) assert.equal(safeReason(bad), null)
  assert.equal(safeReason('여유 있는 핏이라 출근할 때 편합니다.'), '여유 있는 핏이라 출근할 때 편합니다.')
})

test('더 싸게·더 단정하게는 방금 본 상품을 기준으로 조건을 좁힌다', () => {
  assert.equal(refine('cheaper', E, [p(1, { price: 100_000 }), p(2, { price: 60_000 })]).maxPrice, 80_000)
  assert.equal(refine('cheaper', E, [p(1), p(2)]).maxPrice, 89_999)
  assert.equal(refine('cheaper', { ...E, maxPrice: 50_000 }, [p(1)]).maxPrice, 50_000)
  assert.equal(refine('neater', E, [p(1, { formality: 3 }), p(2, { formality: 4 })]).formalityMin, 4)
  assert.equal(refine('neater', E, [p(1, { formality: 5 })]).formalityMin, 5)
})

test('결과가 없으면 실제로 상품이 나오는 조건만 제안한다', () => {
  const s = suggest([p(1, { price: 149_000 }), p(2, { price: 50_000, fit: 'slim' })], { ...E, maxPrice: 100_000, fits: ['regular'], colors: ['블랙'] })
  assert.deepEqual(s.map((x) => [x.key, x.count]), [['maxPrice', 1], ['fits', 1]])
  assert.equal(s[0].label, '예산을 150,000원까지 올리기')
  const pair = suggest([p(1, { price: 149_000, fit: 'slim' })], { ...E, maxPrice: 100_000, fits: ['regular'] })
  assert.deepEqual(pair.map((x) => [x.key, x.count]), [['fits+maxPrice', 1]])
  assert.deepEqual(suggest([], { ...E, maxPrice: 1_000 }), [])
})

test('이미지 형식은 실제 바이트로 확인한다', () => {
  assert.equal(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assert.equal(detectImageType(new TextEncoder().encode('<svg onload=alert(1)>')), null)
  assert.equal(detectImageType(new Uint8Array()), null)
})

test('화면용 요약은 적용한 조건만 한글로 보여 준다', () => {
  assert.deepEqual(summarize(null, E), { features: [], conditions: [] })
  const s = summarize({ subtype: '니트', colors: ['차콜'], fit: 'regular', materials: ['knit', 'wool'], styles: [], formality: 3 },
    { ...E, maxPrice: 100_000, fits: ['relaxed', 'oversized'], occasions: ['work'], excludeColors: ['블랙'] })
  assert.deepEqual(s.features, ['니트', '차콜', '기본 핏', '울'])
  assert.deepEqual(s.conditions, ['100,000원 이하', '여유 있는 핏·오버핏', '출근', '블랙 제외'])
})

test('문장에서 말한 옷 종류만 통과시키고, 매장 분류에 없는 이름도 알아듣는다', () => {
  const pants = p(1, { category: '팬츠', materials: ['wool'] })
  const jeans = p(2, { category: '팬츠', materials: ['denim'] })
  const skirt = p(3, { category: '스커트', materials: ['wool'] })
  const pass = (type: string) => [pants, jeans, skirt].filter((x) => matches(x, { ...E, types: [type] })).map((x) => x.id)
  assert.deepEqual([pass('슬랙스'), pass('팬츠'), pass('데님'), pass('스커트')], [[1], [1, 2], [2], [3]])
  assert.equal(matches(p(4, { category: '블라우스' }), { ...E, types: ['셔츠'] }), true)
  assert.equal(matches(p(5, { category: '티셔츠' }), { ...E, types: ['셔츠'] }), false)
  assert.deepEqual(cleanConditions({ types: ['니트', '신발'] }).types, ['니트'])
})

test('AI가 실패하면 옷 종류를 규칙으로 읽는다', () => {
  assert.deepEqual(parseTypes('검은 티셔츠'), ['티셔츠'])
  assert.deepEqual(parseTypes('8만 원 이하 청바지'), ['데님'])
  assert.deepEqual(parseTypes('스커트에 어울리는 셔츠'), ['셔츠'])
  assert.deepEqual(parseTypes('니트 말고 셔츠'), ['셔츠'])
  assert.deepEqual(parseTypes('사진 속 옷이랑 비슷하게, 출근룩'), [])
})
