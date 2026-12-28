import React, { useState } from 'react'

// 상품 사진. 사진이 없거나 불러오지 못하면 깨진 아이콘 대신 같은 크기의 'ÉTAGE' 자리를 보여 준다.
// 서비스 코드가 사진 없는 상품에 넣는 '/placeholder-image.jpg'는 실제로 없는 파일이라 요청하지 않는다
const MISSING = '/placeholder-image.jpg'

type ProductImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & { src?: string | null; alt: string }

const ProductImage: React.FC<ProductImageProps> = ({ src, alt, className = '', ...rest }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null) // 실패한 주소만 기억 (다른 사진은 다시 시도)
  if (src && src !== MISSING && src !== failedSrc) {
    return <img {...rest} src={src} alt={alt} className={className} onError={() => setFailedSrc(src)} />
  }
  return (
    <div
      {...(alt ? { role: 'img', 'aria-label': `${alt} (사진 준비 중)` } : { 'aria-hidden': true })}
      className={`flex items-center justify-center bg-etage-canvas text-xs tracking-label text-etage-muted ${className}`}
    >
      ÉTAGE
    </div>
  )
}

export default ProductImage
