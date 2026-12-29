import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ImagePlus, X } from 'lucide-react'
import Icon from '../components/Icon'
import ProductCard, { ProductGridSkeleton } from '../components/product/ProductCard'
import QuickViewModal from '../components/product/QuickViewModal'
import { useUser } from '../context/UserContext'
import {
  AlternativeGender, AlternativeKind, AlternativeRequest, AlternativeResult,
  checkImage, IMAGE_TYPES, MAX_TEXT_LENGTH, recommendAlternatives,
} from '../services/alternativeService'

// AI 대안 추천: 옷 사진과 원하는 조건으로 살 수 있는 다른 상품을 찾는다
// - '더 싸게'·'더 단정하게'·조건 풀기는 사진을 다시 보내지 않고, 서버가 준 state를 돌려보낸다
// - 다시 추천할 때는 지금 입력칸의 값이 아니라 그 결과를 만든 종류·성별을 쓴다 (입력칸만 바꾼 상태에서 섞이지 않게)

const KINDS: AlternativeKind[] = ['상의', '하의']
const GENDERS: AlternativeGender[] = ['전체', '여성', '남성']
const EXAMPLES = ['10만 원 이하, 덜 붙게, 출근용', '8만 원 이하 데이트룩', '검은색 말고 편한 핏']

interface Shown {
  kind: AlternativeKind
  gender: AlternativeGender
  result: AlternativeResult
}

const Choice = <T extends string>({ legend, name, options, value, onChange }: {
  legend: string; name: string; options: T[]; value: T; onChange: (v: T) => void
}) => (
  <fieldset>
    <legend className="mb-2 text-xs text-etage-muted">{legend}</legend>
    <div className="flex border border-etage-line">
      {options.map((o) => (
        <label key={o} className="flex-1 cursor-pointer border-l border-etage-line first:border-l-0">
          <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} className="peer sr-only" />
          <span className="block py-2.5 text-center text-sm text-etage-ink transition-colors peer-checked:bg-etage-ink peer-checked:text-etage-paper peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-etage-ink">
            {o}
          </span>
        </label>
      ))}
    </div>
  </fieldset>
)

const OutlineButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = (props) => (
  <button
    type="button"
    {...props}
    className="border border-etage-ink px-4 py-2.5 text-sm text-etage-ink transition-colors hover:bg-etage-ink hover:text-etage-paper disabled:opacity-40"
  />
)

const AlternativesPage: React.FC = () => {
  const { currentUser, authReady } = useUser()
  const queryClient = useQueryClient()
  // 상품 상세에 다녀와도 결과가 남도록 메모리 캐시에 둔다 (계정별, 새로고침하면 사라짐)
  const cacheKey = ['alternatives', currentUser?.id]
  const [shown, setShown] = useState<Shown | null>(() => queryClient.getQueryData<Shown>(cacheKey) ?? null)
  const [kind, setKind] = useState<AlternativeKind>(shown?.kind ?? '상의')
  const [gender, setGender] = useState<AlternativeGender>(shown?.gender ?? '전체')
  const [text, setText] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [inputError, setInputError] = useState<string | null>(null) // 입력칸 옆에 표시
  const [runError, setRunError] = useState<string | null>(null) // 결과 자리에 표시
  const [quickViewId, setQuickViewId] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const resultRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!image) { setPreviewUrl(null); return }
    const url = URL.createObjectURL(image)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [image])

  // 모바일에서는 결과가 입력칸 아래에 있다 → 찾기 시작하면 결과 자리로 옮긴다. 이미 보이면(데스크톱) 움직이지 않는다
  useEffect(() => {
    const el = resultRef.current
    if (loading && el && el.getBoundingClientRect().top > window.innerHeight * 0.5) el.scrollIntoView({ block: 'start' })
  }, [loading])

  const chooseImage = (file: File | undefined) => {
    if (!file) return
    const problem = checkImage(file)
    setInputError(problem)
    if (!problem) setImage(file)
  }

  const run = async (req: AlternativeRequest) => {
    if (loading) return
    setLoading(true)
    setInputError(null)
    setRunError(null)
    try {
      const next: Shown = { kind: req.kind, gender: req.gender, result: await recommendAlternatives(req) }
      queryClient.setQueryData(cacheKey, next)
      setShown(next)
    } catch (e) {
      setRunError(e instanceof Error ? e.message : '추천을 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!image && !text.trim()) {
      setInputError('옷 사진을 올리거나 원하는 조건을 적어 주세요.')
      return
    }
    void run({ kind, gender, text: text.trim(), image })
  }

  const result = shown?.result
  const again = (action: 'cheaper' | 'neater') => {
    if (shown) void run({ kind: shown.kind, gender: shown.gender, state: shown.result.state, action, shownIds: shown.result.products.map((p) => p.id) })
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 lg:px-10 lg:py-12">
      <h1 className="font-display text-3xl text-etage-ink md:text-4xl">비슷한 옷 찾기</h1>
      <p className="mt-3 max-w-xl break-keep text-sm leading-relaxed text-etage-muted">
        마음에 드는 옷 사진을 올리고 바꾸고 싶은 점을 적어 주세요. 지금 살 수 있는 상품 중에서 골라 드립니다.
      </p>

      <div className="mt-8 grid gap-10 lg:grid-cols-12 lg:gap-12">
        <form onSubmit={submit} className="lg:col-span-4" aria-label="찾을 옷과 조건">
          <fieldset disabled={loading} className="space-y-6">
            <div>
              <p className="mb-2 text-xs text-etage-muted" id="photo-label">옷 사진 (선택)</p>
              <input
                ref={fileRef}
                type="file"
                accept={IMAGE_TYPES.join(',')}
                aria-labelledby="photo-label"
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => { chooseImage(e.target.files?.[0]); e.target.value = '' }}
              />
              {previewUrl ? (
                <div className="relative bg-etage-canvas">
                  <img src={previewUrl} alt="올린 옷 사진 미리보기" className="h-64 w-full object-contain" />
                  <button
                    type="button"
                    onClick={() => setImage(null)}
                    aria-label="사진 지우기"
                    className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center bg-etage-paper/90 text-etage-ink"
                  >
                    <Icon as={X} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); chooseImage(e.dataTransfer.files[0]) }}
                  className="flex h-40 w-full flex-col items-center justify-center gap-2 border border-dashed border-etage-muted/60 bg-etage-canvas/50 text-sm text-etage-ink transition-colors hover:border-etage-ink"
                >
                  <Icon as={ImagePlus} className="h-6 w-6" />
                  사진 고르기
                  <span className="text-xs text-etage-muted">JPG, PNG, WebP · 5MB 이하</span>
                </button>
              )}
              <p className="mt-2 break-keep text-xs leading-relaxed text-etage-muted">
                사진과 문장은 분석을 위해 Google AI로 전송됩니다. ÉTAGE에는 저장하지 않습니다. 얼굴이나 개인정보가 보이면 잘라 내고 올려 주세요.
              </p>
            </div>

            <Choice legend="찾을 옷" name="kind" options={KINDS} value={kind} onChange={setKind} />
            <Choice legend="성별" name="gender" options={GENDERS} value={gender} onChange={setGender} />

            <div>
              <label htmlFor="alt-text" className="mb-2 block text-xs text-etage-muted">원하는 조건</label>
              <textarea
                id="alt-text"
                rows={3}
                maxLength={MAX_TEXT_LENGTH}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={EXAMPLES[0]}
                className="w-full resize-none border border-etage-line bg-etage-paper p-3 text-base text-etage-ink outline-none placeholder:text-etage-muted focus:border-etage-ink sm:text-sm"
              />
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="조건 예시">
                {EXAMPLES.map((x) => (
                  <button key={x} type="button" onClick={() => setText(x)} className="border border-etage-line px-3 py-1.5 text-xs text-etage-ink transition-colors hover:border-etage-ink">
                    {x}
                  </button>
                ))}
              </div>
            </div>

            {inputError && <p role="alert" className="text-sm text-red-600">{inputError}</p>}

            {authReady && !currentUser ? (
              <Link to="/login?redirect=/alternatives" className="block w-full bg-etage-ink py-4 text-center text-sm font-medium text-etage-paper hover:opacity-90">
                로그인하고 찾기
              </Link>
            ) : (
              <button type="submit" disabled={loading || !authReady} className="w-full bg-etage-ink py-4 text-sm font-medium text-etage-paper transition-opacity hover:opacity-90 disabled:opacity-40">
                {loading ? '찾는 중…' : '비슷한 옷 찾기'}
              </button>
            )}
          </fieldset>
        </form>

        <section ref={resultRef} aria-label="추천 결과" aria-busy={loading} className="scroll-mt-32 lg:col-span-8">
          <p role="status" className="sr-only">
            {loading ? '조건에 맞는 상품을 찾는 중입니다' : result ? `추천 상품 ${result.products.length}개` : ''}
          </p>
          {runError && !loading && <p role="alert" className="mb-6 text-sm text-red-600">{runError}</p>}
          {loading ? (
            <ProductGridSkeleton count={4} />
          ) : !result ? (
            <div className="flex min-h-[240px] items-center justify-center bg-etage-canvas/50 p-8 text-center text-sm text-etage-muted lg:min-h-[480px]">
              추천 상품이 여기에 표시됩니다.
            </div>
          ) : (
            <>
              <h2 className="text-lg text-etage-ink">
                {result.mode === 'none' ? '조건에 모두 맞는 상품이 없습니다' : `${result.mode === 'basic' ? '일반 검색 결과' : '추천 상품'} ${result.products.length}개`}
              </h2>
              <dl className="mt-3 space-y-1 text-sm text-etage-muted">
                <div className="flex gap-3">
                  <dt className="shrink-0">찾은 범위</dt>
                  <dd className="text-etage-ink">{shown.gender === '전체' ? '' : `${shown.gender} `}{shown.kind}</dd>
                </div>
                {result.summary.features.length > 0 && (
                  <div className="flex gap-3"><dt className="shrink-0">사진 특징</dt><dd className="text-etage-ink">{result.summary.features.join(', ')}</dd></div>
                )}
                {result.summary.conditions.length > 0 && (
                  <div className="flex gap-3"><dt className="shrink-0">적용 조건</dt><dd className="text-etage-ink">{result.summary.conditions.join(', ')}</dd></div>
                )}
              </dl>
              {result.notices.map((n) => (
                <p key={n} className="mt-4 bg-etage-canvas p-3 text-sm text-etage-ink">{n}</p>
              ))}

              {result.products.length > 0 && (
                <>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <OutlineButton onClick={() => again('cheaper')}>더 싸게</OutlineButton>
                    <OutlineButton onClick={() => again('neater')}>더 단정하게</OutlineButton>
                  </div>
                  <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:gap-x-6">
                    {result.products.map((p) => (
                      <li key={p.id} className="flex flex-col">
                        <ProductCard product={p} eager />
                        {p.reason && <p className="mt-2 break-keep text-sm leading-relaxed text-etage-ink">{p.reason}</p>}
                        {p.colors.length > 0 && <p className="mb-3 mt-1.5 text-xs text-etage-muted">구매 가능한 색: {p.colors.join(', ')}</p>}
                        <button
                          type="button"
                          onClick={() => setQuickViewId(p.id)}
                          aria-label={`${p.name} 옵션 고르고 담기`}
                          className="mt-auto w-full border border-etage-ink py-2.5 text-sm text-etage-ink transition-colors hover:bg-etage-ink hover:text-etage-paper"
                        >
                          옵션 고르고 담기
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {result.suggestions.length > 0 ? (
                <div className="mt-8 border-t border-etage-line pt-6">
                  <h3 className="text-sm text-etage-ink">{result.products.length ? '조건을 풀면 더 볼 수 있습니다' : '이 조건을 풀면 상품이 있습니다'}</h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {result.suggestions.map((s) => (
                      <OutlineButton
                        key={s.key}
                        onClick={() => void run({ kind: shown.kind, gender: shown.gender, state: { features: result.state.features, conditions: s.conditions } })}
                      >
                        {s.label} ({s.count}개)
                      </OutlineButton>
                    ))}
                  </div>
                </div>
              ) : result.mode === 'none' && (
                <p className="mt-6 text-sm text-etage-muted">조건을 줄이거나 다르게 적어서 다시 찾아 보세요.</p>
              )}
            </>
          )}
        </section>
      </div>
      {quickViewId !== null && <QuickViewModal productId={quickViewId} onClose={() => setQuickViewId(null)} />}
    </div>
  )
}

export default AlternativesPage
