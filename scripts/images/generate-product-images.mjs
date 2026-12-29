// =====================================================================
// 사진 없는 상의·하의의 상품 사진을 Gemini API로 만든다 (유료 등급 필요: 무료 등급은 이미지 한도가 0)
// =====================================================================
// 1) node scripts/images/generate-product-images.mjs                 계획·예상 비용만 출력 (AI 호출 없음)
// 2) node scripts/images/generate-product-images.mjs --run --limit 4  실제 생성 (기본 4장, 이미 만든 사진은 건너뜀)
// 3) scripts/images/generated-src/auto 를 눈으로 확인하고, 마음에 안 드는 사진은 지운 뒤 2)를 다시 실행
// 4) node scripts/images/generate-product-images.mjs --link           남은 사진을 webp로 줄이고 상품에 연결하는 SQL 생성
//
// 옵션: --colors(색상마다 1장, 기본은 상품당 1장)  --name <상품명 일부>  --model <모델>
// Flow에서 직접 뽑은 사진도 계획에 나온 파일 이름으로 generated-src/auto에 넣으면 4)에서 함께 연결된다.
// 상품 목록은 로컬 DB에서 읽는다. 4)의 크기 변환은 Python Pillow를 쓴다.
// =====================================================================
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

process.loadEnvFile('.env.local')
const { values: opt } = parseArgs({ options: {
  run: { type: 'boolean' }, link: { type: 'boolean' }, colors: { type: 'boolean' },
  limit: { type: 'string', default: '4' }, name: { type: 'string' }, model: { type: 'string', default: 'gemini-3.1-flash-lite-image' },
} })
// 1K 1장 가격(USD, 2026-12-28 aistudio.google.com/docs/pricing 요약 기준). 많이 뽑기 전에 다시 확인할 것
const PRICE = { 'gemini-3.1-flash-lite-image': 0.0336, 'gemini-nano-banana-3': 0.0336, 'gemini-3.1-flash-image': 0.067, 'gemini-3-pro-image': 0.134 }
const SRC = 'scripts/images/generated-src/auto' // 원본 (git 제외)
const OUT = 'public/products'
const URL_PREFIX = '/shopping-mall-website/products/gen-'
const SQL = 'supabase/seeds/auto_product_images.sql'

const limit = Number(opt.limit)
if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit은 1 이상의 정수여야 합니다')

const GARMENT = {
  121: "women's knit top", 122: "women's blouse or shirt", 123: "women's t-shirt", 141: "women's trousers", 142: "women's skirt",
  221: "men's shirt", 222: "men's knit sweater", 223: "men's casual jersey top", 231: "men's trousers", 232: "men's denim jeans",
}
const COLOR = {
  화이트: 'white', 아이보리: 'ivory', 크림: 'cream', 베이지: 'beige', 카멜: 'camel', 브라운: 'brown', 그레이: 'medium gray', 차콜: 'charcoal gray',
  블랙: 'black', 네이비: 'navy', 라이트블루: 'light blue', 인디고: 'indigo blue', 카키: 'khaki green', 핑크: 'soft pink', 버건디: 'burgundy',
}
const FIT = { slim: 'slim, close to the body', regular: 'regular', relaxed: 'relaxed and roomy', oversized: 'oversized with dropped proportions' }

const promptOf = (p, color) => [
  `Product photo of a single ${GARMENT[p.category_id]}, ${COLOR[color] ?? color}, ${FIT[p.tag.fit]} fit, made of ${p.tag.materials.join(' and ')}.`,
  `Korean design description to follow exactly (never write it on the image): ${p.name.replace(p.brand ?? '', '').trim()}. ${p.description ?? ''}`,
  'Ghost mannequin front view, full garment visible and centered with even margins. Plain warm light-gray studio background, soft diffused light, subtle shadow, realistic fabric texture.',
  'No person, no hanger, no logo, no text, no other items.',
].join('\n')

const api = process.env.VITE_SUPABASE_URL
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(api ?? '')) throw new Error('로컬 DB에서만 실행합니다 (.env.local 확인)')
const select = 'name,brand,category_id,description,image_urls,product_tags(fit,materials),product_variants(option1,stock,is_active)'
const res = await fetch(`${api}/rest/v1/products?select=${select}&category_id=in.(${Object.keys(GARMENT)})&order=status,category_id,id`, {
  headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY },
})
if (!res.ok) throw new Error(`상품 조회 실패: ${res.status} ${await res.text()}`)

// 파일 이름은 상품명+색으로 만든다: 상품 번호는 로컬과 클라우드가 서로 달라 쓸 수 없다
const plan = (await res.json())
  .map((p) => ({ ...p, tag: Array.isArray(p.product_tags) ? p.product_tags[0] : p.product_tags }))
  .filter((p) => p.tag && !(p.image_urls ?? []).some((u) => !u.startsWith(URL_PREFIX)) && (!opt.name || p.name.includes(opt.name)))
  .flatMap((p) => {
    const active = p.product_variants.filter((v) => v.is_active && v.option1)
    const colors = [...new Set([...active.filter((v) => v.stock > 0), ...active].map((v) => v.option1))] // 살 수 있는 색 먼저
    return colors.map((color, i) => ({
      p, color, first: i === 0, file: `gen-${createHash('sha1').update(`${p.name}|${color}`).digest('hex').slice(0, 10)}`,
    }))
  })
mkdirSync(SRC, { recursive: true })
const made = new Map(readdirSync(SRC).map((f) => [f.replace(/\.[^.]+$/, ''), f]))

function link() {
  if (opt.name) throw new Error('--link는 전체를 다시 쓰므로 --name과 함께 쓸 수 없습니다')
  const ready = plan.filter((x) => made.has(x.file))
  if (!ready.length) throw new Error(`연결할 사진이 없습니다 (${SRC})`)
  const py = "import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGB');im.thumbnail((900,1200));im.save(sys.argv[2],'WEBP',quality=82)"
  for (const x of ready) execFileSync('python', ['-c', py, `${SRC}/${made.get(x.file)}`, `${OUT}/${x.file}.webp`])
  const q = (s) => `'${s.replace(/'/g, "''")}'`
  const url = (x) => q(`/shopping-mall-website/products/${x.file}.webp`)
  const byName = Map.groupBy(ready, (x) => x.p.name)
  writeFileSync(SQL, `-- 자동 생성: node scripts/images/generate-product-images.mjs --link (직접 수정하지 말 것)
-- AI로 만든 가상 상품 사진. 상품 이름으로 갱신하므로 여러 번 실행해도 결과가 같다.
${[...byName].map(([name, xs]) => `update public.products set image_urls = array[${xs.map(url).join(', ')}]::text[], updated_at = now()\n where name = ${q(name)};`).join('\n')}

insert into public.product_option_images (product_id, option_value, image_urls)
select p.id, x.opt, array[x.url]::text[]
  from (values
${ready.map((x) => `    (${q(x.p.name)}, ${q(x.color)}, ${url(x)})`).join(',\n')}
  ) as x(name, opt, url) join public.products p on p.name = x.name
on conflict (product_id, option_value) do update set image_urls = excluded.image_urls;
`)
  console.log(`사진 ${ready.length}장, 상품 ${byName.size}개 → ${SQL}`)
}

const todo = plan.filter((x) => (opt.colors || x.first) && !made.has(x.file))
const batch = todo.slice(0, limit)
const cost = (n) => (PRICE[opt.model] ? `약 $${(n * PRICE[opt.model]).toFixed(2)}` : '가격 모름')
function showPlan() {
  for (const x of batch) console.log(`\n[${x.file}] ${x.p.name} / ${x.color}\n${promptOf(x.p, x.color)}`)
  console.log('\n계획만 출력했습니다. 실제로 만들려면 --run을 붙이세요 (비용 발생).')
}

async function generate() {
  const KEY = process.env.GEMINI_API_KEY
  if (!KEY) throw new Error('.env.local에 GEMINI_API_KEY가 없습니다')
  let ok = 0
  for (const x of batch) { // 호출 제한에 걸리지 않게 한 장씩
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${opt.model}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(90_000), headers: { 'x-goog-api-key': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptOf(x.p, x.color) }] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:4' } },
      }),
    })
    const body = await r.json()
    if (!r.ok) { // 한도·결제 문제는 다음 장도 똑같이 실패한다 → 즉시 중단
      const msg = body.error?.message ?? ''
      console.error(`중단 (HTTP ${r.status}): ${/free_tier/i.test(msg) ? '무료 등급은 이미지를 만들 수 없습니다. AI Studio에서 결제를 켜 주세요.' : msg.slice(0, 300)}`)
      process.exitCode = 1
      break
    }
    const image = body.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData
    if (!image) { console.error(`사진 없음: ${x.p.name} (${body.candidates?.[0]?.finishReason ?? '이유 모름'})`); continue }
    const path = `${SRC}/${x.file}.${image.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`
    writeFileSync(path, Buffer.from(image.data, 'base64')) // 한 장마다 저장 → 중간에 멈춰도 이어서 할 수 있다
    console.log(`${++ok}/${batch.length} ${x.p.name} / ${x.color} → ${path}`)
  }
  console.log(`완료 ${ok}장. ${SRC} 에서 확인하세요.`)
}

if (opt.link) link()
else {
  console.log(`남은 사진 ${todo.length}장 (${cost(todo.length)}) / 이번 실행 ${batch.length}장 (${cost(batch.length)}) / 모델 ${opt.model}`)
  if (opt.run) await generate()
  else showPlan()
}
