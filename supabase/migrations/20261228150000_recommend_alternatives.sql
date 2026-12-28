-- =====================================================================
-- AI 대안 추천 2: 후보 조회와 사용 횟수 제한
-- =====================================================================
-- 1. find_alternative_candidates: 종류·성별·가격·판매 상태·재고를 AI가 아니라 DB가 거른다
--    - 가격: 지금 살 수 있는 SKU 중 가장 싼 값 (상품가 + 옵션 추가금)
--    - 색: 재고가 남은 색만 (품절 색을 추천 이유로 쓰지 않게)
--    - p_ids: AI가 고른 상품을 응답 직전에 같은 조건으로 다시 확인할 때 쓴다
--    추천 Edge Function(service_role)만 실행한다. service_role은 RLS를 건너뛰므로 판매중(forsale) 조건을 함수 안에 둔다
-- 2. consume_ai_quota: 계정별·전체 하루 호출 한도 (테스트 계정이 README에 공개되어 있어 둘 다 필요)
-- =====================================================================

create or replace function public.find_alternative_candidates(
  p_kind       text,                    -- '상의' | '하의'
  p_gender     text     default null,   -- '여성' | '남성' | null(전체)
  p_min_price  integer  default null,
  p_max_price  integer  default null,
  p_ids        bigint[] default null
)
returns table (
  id bigint, name text, brand text, category text, gender text, price integer, stock integer, sales integer,
  image text, colors text[], fit text, materials text[], styles text[], occasions text[], formality smallint
)
language sql stable security invoker set search_path = ''
as $$
  select p.id, p.name, p.brand, leaf.name::text, root.name::text, s.price, s.stock, p.sales, p.image_urls[1],
         case when o.product_id is not null then s.option1s else coalesce(t.colors, '{}') end,
         t.fit, coalesce(t.materials, '{}'), coalesce(t.styles, '{}'), coalesce(t.occasions, '{}'), t.formality
    from public.products p
    join public.categories leaf on leaf.id = p.category_id
    join public.categories mid  on mid.id  = leaf.parent_id
    join public.categories root on root.id = mid.parent_id
    join lateral (
      select min(p.price + v.price_delta)::integer as price,
             sum(v.stock)::integer as stock,
             array_agg(distinct v.option1) filter (where v.option1 is not null) as option1s
        from public.product_variants v
       where v.product_id = p.id and v.is_active and v.stock > 0
      having count(*) > 0
    ) s on true
    left join public.product_tags t on t.product_id = p.id
    left join public.product_options o on o.product_id = p.id and o.position = 1 and o.name = '색상'
   where p.status = 'forsale'
     and mid.name = p_kind and p_kind in ('상의', '하의')
     and (p_gender is null or root.name = p_gender)
     and (p_min_price is null or s.price >= p_min_price)
     and (p_max_price is null or s.price <= p_max_price)
     and (p_ids is null or p.id = any (p_ids))
   order by p.sales desc, p.id
   limit 200;
$$;

revoke execute on function public.find_alternative_candidates(text, text, integer, integer, bigint[]) from public, anon, authenticated;
grant  execute on function public.find_alternative_candidates(text, text, integer, integer, bigint[]) to service_role;


create table public.ai_usage_daily (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null,
  count    integer not null default 0,
  primary key (user_id, day)
);
comment on table public.ai_usage_daily is 'AI 추천 하루 사용 횟수. 질문 내용이나 이미지는 저장하지 않는다';
-- RLS만 켜고 정책을 두지 않는다 = 화면에서는 읽기·쓰기 모두 불가
alter table public.ai_usage_daily enable row level security;
revoke all on public.ai_usage_daily from anon, authenticated;

create or replace function public.consume_ai_quota(p_user_id uuid, p_user_limit integer, p_total_limit integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Seoul')::date;
begin
  -- 동시에 여러 요청이 와도 한도를 넘지 않도록 한 번에 하나씩 센다
  perform pg_advisory_xact_lock(hashtext('ai_usage_daily'));
  if coalesce((select u.count from public.ai_usage_daily u where u.user_id = p_user_id and u.day = v_day), 0) >= p_user_limit
     or coalesce((select sum(u.count) from public.ai_usage_daily u where u.day = v_day), 0) >= p_total_limit then
    return false;
  end if;
  insert into public.ai_usage_daily (user_id, day, count) values (p_user_id, v_day, 1)
  on conflict (user_id, day) do update set count = public.ai_usage_daily.count + 1;
  return true;
end;
$$;
revoke execute on function public.consume_ai_quota(uuid, integer, integer) from public, anon, authenticated;
grant  execute on function public.consume_ai_quota(uuid, integer, integer) to service_role;
