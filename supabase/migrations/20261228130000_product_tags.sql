-- =====================================================================
-- AI 대안 추천 1: 상품 태그
-- =====================================================================
-- 문제: 상품에 핏·소재·스타일·상황 정보가 없어 '덜 붙게', '출근용' 같은 조건으로 고를 수 없다.
-- 해결: 상품 1개에 태그 1줄(product_tags). 정해진 값만 넣을 수 있게 check로 제한한다.
--       추천 API의 AI도 같은 값 목록만 쓰게 해, 문자열 비교만으로 점수를 낼 수 있다.
--
-- products에 열을 추가하지 않은 이유
--   입점사가 products를 수정하면 검수 상태 트리거(guard_products_write)가 함께 동작하고,
--   save_product()와 관리자 화면도 바꿔야 한다. 별도 테이블이면 기존 저장·검수 흐름이 그대로다.
--
-- 가격·재고·종류는 여기에 복사하지 않는다. 항상 products·product_variants·categories가 기준이다.
-- =====================================================================

create table public.product_tags (
  product_id  bigint primary key references public.products (id) on delete cascade,
  fit         text not null check (fit in ('slim', 'regular', 'relaxed', 'oversized')),
  materials   text[] not null check (
                cardinality(materials) > 0 and
                materials <@ array['cotton', 'knit', 'wool', 'denim', 'linen', 'satin', 'chiffon', 'corduroy', 'blend']),
  styles      text[] not null check (
                cardinality(styles) > 0 and
                styles <@ array['minimal', 'classic', 'casual', 'feminine', 'street', 'sporty']),
  occasions   text[] not null check (
                cardinality(occasions) > 0 and
                occasions <@ array['work', 'daily', 'formal', 'date', 'active']),
  formality   smallint not null check (formality between 1 and 5),
  colors      text[] not null default '{}',
  updated_at  timestamptz not null default now()
);

comment on table  public.product_tags           is 'AI 대안 추천용 상품 특징. 태그가 없는 상품도 판매에는 영향이 없다';
comment on column public.product_tags.fit       is '몸에 붙는 정도: slim 슬림 < regular 레귤러 < relaxed 여유 < oversized 오버';
comment on column public.product_tags.formality is '단정한 정도: 1 아주 편함 ~ 5 격식. ''더 단정하게'' 버튼의 기준';
comment on column public.product_tags.colors    is '색상 옵션이 없는 단일 색 상품만 입력. 색상 옵션이 있으면 비워 두고 product_variants의 색을 쓴다';

-- 권한: product_variants와 같은 규칙 (공개 상품은 누구나 조회, 입점사는 자기 브랜드만, 본사는 전체)
alter table public.product_tags enable row level security;
revoke all on public.product_tags from anon, authenticated;
grant select on public.product_tags to anon;
grant select, insert, update, delete on public.product_tags to authenticated;

create policy "product_tags: 공개 상품의 태그 조회" on public.product_tags
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status in ('forsale', 'soldout')));
create policy "product_tags: 입점사는 자기 브랜드" on public.product_tags
  for all to authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.brand_id = (select private.my_brand_id())))
  with check (exists (select 1 from public.products p where p.id = product_id and p.brand_id = (select private.my_brand_id())));
create policy "product_tags: 본사 관리" on public.product_tags
  for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));
