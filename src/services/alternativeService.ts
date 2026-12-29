import { supabase } from './supabase'

// AI 대안 추천: Edge Function recommend-alternatives 호출.
// 가격·재고·상품 확인은 모두 서버가 한다. 화면은 받은 값을 그대로 보여 주기만 한다

export type AlternativeKind = '상의' | '하의'
export type AlternativeGender = '전체' | '여성' | '남성'

export interface AlternativeProduct {
  id: number
  name: string
  brand: string | null
  price: number
  stock: number
  image: string | null
  colors: string[]
  reason: string | null
}

export interface AlternativeSuggestion {
  key: string
  label: string
  count: number
  conditions: unknown // 화면은 내용을 해석하지 않고 서버에 그대로 돌려준다
}

export interface AlternativeResult {
  /** ai: AI가 고름, tags: 비슷한 순서, basic: 일반 검색 결과, none: 맞는 상품 없음 */
  mode: 'ai' | 'tags' | 'basic' | 'none'
  notices: string[]
  suggestions: AlternativeSuggestion[]
  products: AlternativeProduct[]
  summary: { features: string[]; conditions: string[] }
  state: { features: unknown; conditions: unknown }
}

export type AlternativeRequest = { kind: AlternativeKind; gender: AlternativeGender } & (
  | { text: string; image: File | null }
  | { state: AlternativeResult['state']; action?: 'cheaper' | 'neater'; shownIds?: number[] }
)

export const MAX_TEXT_LENGTH = 200
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

/** 보내기 전에 알려 주기 위한 검사. 실제 차단은 서버가 파일 내용으로 다시 한다 */
export const checkImage = (file: File): string | null => {
  if (!IMAGE_TYPES.includes(file.type)) return 'JPG, PNG, WebP 이미지만 올릴 수 있습니다.'
  if (file.size > MAX_IMAGE_BYTES) return '이미지는 5MB 이하만 올릴 수 있습니다.'
  return null
}

export const recommendAlternatives = async (req: AlternativeRequest): Promise<AlternativeResult> => {
  const form = new FormData()
  form.append('kind', req.kind)
  form.append('gender', req.gender)
  if ('state' in req) {
    form.append('state', JSON.stringify(req.state))
    if (req.action) form.append('action', req.action)
    if (req.shownIds) form.append('shownIds', JSON.stringify(req.shownIds))
  } else {
    form.append('text', req.text)
    if (req.image) form.append('image', req.image)
  }

  const { data, error } = await supabase.functions.invoke('recommend-alternatives', { body: form })
  if (error) {
    let message: string | undefined
    try {
      const body = await (error as { context?: Response }).context?.json()
      if (body?.code) message = body.message // code가 없으면 우리 함수가 아니라 게이트웨이의 영어 오류다
    } catch {
      // 네트워크 오류처럼 응답 본문이 없으면 기본 메시지 사용
    }
    throw new Error(message ?? '추천을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요')
  }
  return data as AlternativeResult
}
