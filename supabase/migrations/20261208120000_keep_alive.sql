-- =====================================================================
-- keep-alive 쓰기 기록 (무료 플랜 일시정지 방지)
-- =====================================================================
-- 문제
--   3일마다 공개 테이블을 '읽기'만 하는 keep-alive가 11-28에도 성공했지만 12-01 전에 프로젝트가 일시정지됐다.
--   읽기 요청만으로는 Supabase가 활동으로 인정하지 않는 것으로 보인다.
--
-- 해결
--   keep_alive 테이블 한 행에 마지막 호출 시각을 '쓰는' 함수를 두고, GitHub Actions가 매일 RPC로 호출한다.
--   - 테이블은 RLS를 켜고 정책을 두지 않아 직접 읽기·쓰기 불가
--   - 함수는 security definer로 id = 1 행의 시각만 갱신하고, 갱신된 시각만 돌려준다 (다른 데이터 접근 없음)
-- =====================================================================

create table if not exists public.keep_alive (
  id smallint primary key check (id = 1),
  pinged_at timestamptz not null default now(),
  ping_count bigint not null default 0
);

alter table public.keep_alive enable row level security;

insert into public.keep_alive (id) values (1) on conflict (id) do nothing;

create or replace function public.keep_alive_ping()
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  update public.keep_alive
     set pinged_at = now(), ping_count = ping_count + 1
   where id = 1
  returning pinged_at;
$$;

revoke all on function public.keep_alive_ping() from public;
grant execute on function public.keep_alive_ping() to anon, authenticated;
