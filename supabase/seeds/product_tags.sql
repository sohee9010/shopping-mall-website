-- =====================================================================
-- 상의·하의 91개 태그 (기존 26 + 추가 65) — 로컬 시드와 클라우드에서 함께 쓰는 파일
-- =====================================================================
-- 기준: 상품명·옵션·설명. 일부 기존 상품은 사진이 상품명과 달라(예: 린넨 셔츠에 재킷 사진) 사진보다 상품명을 우선했다.
-- 값의 뜻은 마이그레이션 20261228130000_product_tags.sql 참고
-- 클라우드: alternative_products.sql 다음에  npx supabase db query --remote -f supabase/seeds/product_tags.sql
-- 상품 이름으로 연결하고 덮어쓰므로 여러 번 실행해도 결과가 같다. 하나라도 연결되지 않으면 전부 취소한다.
do $$
declare
  v_expected integer;
  v_saved    integer;
begin
  create temporary table _tags on commit drop as
  select * from (values
  -- 상품명, 핏, 소재, 스타일, 상황, 단정함(1~5), 색(색상 옵션이 없는 상품만)
  ('LUNELLE 캐시미어 라운드넥 니트', 'regular', '{wool,knit}', '{minimal,classic}', '{work,daily}', 3, '{}'),
  ('LUNELLE 케이블 니트 카디건', 'regular', '{wool,knit}', '{classic,casual}', '{work,daily}', 3, '{}'),
  ('SABLE & CO. 실크 리본 블라우스', 'regular', '{satin}', '{feminine,classic}', '{work,formal,date}', 5, '{}'),
  ('SABLE & CO. 코튼 핀턱 블라우스', 'relaxed', '{cotton}', '{feminine,classic}', '{work,daily}', 4, '{}'),
  ('SABLE & CO. 슬림핏 베이직 티셔츠', 'slim', '{cotton}', '{minimal,casual}', '{daily}', 2, '{}'),
  ('SABLE & CO. 보트넥 스트라이프 티셔츠', 'regular', '{cotton}', '{casual,classic}', '{daily}', 2, '{}'),
  ('SABLE & CO. 벌룬 슬리브 새틴 블라우스', 'relaxed', '{satin}', '{feminine}', '{date,formal}', 4, '{핑크}'),
  ('SABLE & CO. 스컬프티드 러플 탑', 'slim', '{chiffon}', '{feminine}', '{date,formal}', 5, '{아이보리}'),
  ('GREYMONT 옥스퍼드 버튼다운 셔츠', 'regular', '{cotton}', '{classic}', '{work,daily}', 4, '{}'),
  ('GREYMONT 린넨 레귤러 셔츠', 'regular', '{linen}', '{minimal,casual}', '{work,daily}', 3, '{}'),
  ('OFFBEAT STUDIO 램스울 크루넥 니트', 'regular', '{wool,knit}', '{classic,minimal}', '{work,daily}', 3, '{}'),
  ('OFFBEAT STUDIO 하프집업 니트', 'regular', '{knit}', '{casual}', '{daily}', 2, '{}'),
  ('OFFBEAT STUDIO 헤비웨이트 티셔츠', 'regular', '{cotton}', '{casual,street}', '{daily}', 1, '{}'),
  ('OFFBEAT STUDIO 오버핏 롱슬리브', 'oversized', '{cotton}', '{street,casual}', '{daily}', 1, '{}'),
  ('LUNELLE 울 와이드 팬츠', 'relaxed', '{wool}', '{minimal,classic}', '{work,formal}', 5, '{}'),
  ('LUNELLE 세미 부츠컷 슬랙스', 'regular', '{blend}', '{classic}', '{work,formal}', 4, '{}'),
  ('SABLE & CO. 울 플리츠 스커트', 'regular', '{wool}', '{classic,feminine}', '{work,date}', 4, '{}'),
  ('SABLE & CO. 새틴 미디 스커트', 'regular', '{satin}', '{feminine}', '{date,formal}', 4, '{}'),
  ('LUNELLE 새틴 와이드 레그 팬츠', 'relaxed', '{satin}', '{feminine}', '{date,formal}', 5, '{핑크}'),
  ('LUNELLE 타이 웨이스트 와이드 팬츠', 'relaxed', '{blend}', '{feminine}', '{work,date}', 4, '{핑크}'),
  ('LUNELLE 아이보리 스트레이트 팬츠', 'regular', '{blend}', '{minimal,classic}', '{work,formal,daily}', 5, '{아이보리}'),
  ('SABLE & CO. 아이보리 플리츠 맥시 스커트', 'relaxed', '{chiffon}', '{feminine}', '{date,formal}', 4, '{아이보리}'),
  ('GREYMONT 울 테이퍼드 슬랙스', 'regular', '{wool}', '{classic}', '{work,formal}', 5, '{}'),
  ('GREYMONT 원턱 와이드 슬랙스', 'relaxed', '{blend}', '{minimal,classic}', '{work,formal}', 4, '{}'),
  ('OFFBEAT STUDIO 셀비지 스트레이트 데님', 'regular', '{denim}', '{casual,classic}', '{daily}', 2, '{}'),
  ('OFFBEAT STUDIO 와이드 워시드 데님', 'relaxed', '{denim}', '{street,casual}', '{daily}', 1, '{}'),
  ('SABLE & CO. 스트레이트 코튼 셔츠 블라우스', 'regular', '{cotton}', '{classic,minimal}', '{work,formal}', 4, '{}'),
  ('SABLE & CO. 루즈핏 텐셀 블라우스', 'relaxed', '{blend}', '{minimal}', '{work,daily}', 4, '{}'),
  ('SABLE & CO. 브이넥 드레이프 블라우스', 'relaxed', '{blend}', '{minimal,feminine}', '{work,date}', 4, '{}'),
  ('SABLE & CO. 시폰 타이넥 블라우스', 'regular', '{chiffon}', '{feminine,classic}', '{work,formal,date}', 5, '{}'),
  ('LUNELLE 파인 립 하이넥 니트', 'slim', '{knit}', '{minimal}', '{work,daily}', 3, '{}'),
  ('LUNELLE 소프트 크루넥 니트', 'relaxed', '{knit}', '{minimal,classic}', '{work,daily}', 3, '{}'),
  ('LUNELLE 오버핏 브이넥 니트', 'oversized', '{knit}', '{casual}', '{daily}', 2, '{}'),
  ('SABLE & CO. 오버핏 코튼 티셔츠', 'oversized', '{cotton}', '{casual,street}', '{daily}', 1, '{}'),
  ('SABLE & CO. 크롭 리브드 카디건', 'slim', '{knit}', '{feminine,casual}', '{daily,date}', 2, '{}'),
  ('SABLE & CO. 린넨 밴드칼라 셔츠', 'relaxed', '{linen}', '{minimal,casual}', '{daily,work}', 3, '{}'),
  ('LUNELLE 메리노 폴로 니트', 'regular', '{wool,knit}', '{classic}', '{work,daily}', 4, '{}'),
  ('LUNELLE 새틴 카울넥 탑', 'slim', '{satin}', '{feminine}', '{date,formal}', 4, '{}'),
  ('GREYMONT 이지케어 드레스 셔츠', 'regular', '{cotton,blend}', '{classic}', '{work,formal}', 5, '{}'),
  ('GREYMONT 릴랙스 코튼 셔츠', 'relaxed', '{cotton}', '{minimal,classic}', '{work,daily}', 4, '{}'),
  ('GREYMONT 슬림 스트레치 셔츠', 'slim', '{cotton,blend}', '{minimal}', '{work,formal}', 5, '{}'),
  ('OFFBEAT STUDIO 오버핏 데님 셔츠', 'oversized', '{denim}', '{street,casual}', '{daily}', 2, '{}'),
  ('OFFBEAT STUDIO 파인게이지 크루넥 니트', 'regular', '{knit}', '{minimal}', '{work,daily}', 3, '{}'),
  ('OFFBEAT STUDIO 루즈핏 와플 니트', 'relaxed', '{knit}', '{casual}', '{daily,date}', 2, '{}'),
  ('OFFBEAT STUDIO 머슬핏 립 티셔츠', 'slim', '{cotton}', '{minimal,sporty}', '{daily,active}', 1, '{}'),
  ('GREYMONT 릴랙스 피케 폴로 티셔츠', 'relaxed', '{cotton}', '{classic,casual}', '{work,daily}', 3, '{}'),
  ('GREYMONT 플란넬 체크 셔츠', 'relaxed', '{cotton}', '{casual,classic}', '{daily}', 2, '{}'),
  ('GREYMONT 밴드칼라 린넨 셔츠', 'relaxed', '{linen}', '{minimal}', '{daily,work}', 3, '{}'),
  ('GREYMONT 메리노 폴로 니트', 'regular', '{wool,knit}', '{classic}', '{work,formal}', 4, '{}'),
  ('OFFBEAT STUDIO 오버핏 니트 카디건', 'oversized', '{knit}', '{casual,minimal}', '{daily}', 2, '{}'),
  ('OFFBEAT STUDIO 그래픽 오버핏 스웨트셔츠', 'oversized', '{cotton}', '{street}', '{daily}', 1, '{}'),
  ('OFFBEAT STUDIO 하프집업 트레이닝 탑', 'regular', '{blend}', '{sporty}', '{active,daily}', 1, '{}'),
  ('LUNELLE 이지 와이드 슬랙스', 'relaxed', '{blend}', '{minimal}', '{work,daily}', 4, '{}'),
  ('LUNELLE 스트레이트 핀턱 슬랙스', 'regular', '{blend}', '{classic,minimal}', '{work,formal}', 5, '{}'),
  ('LUNELLE 슬림 시가렛 팬츠', 'slim', '{cotton,blend}', '{classic}', '{work}', 4, '{}'),
  ('LUNELLE 코튼 치노 팬츠', 'regular', '{cotton}', '{casual,classic}', '{daily,work}', 3, '{}'),
  ('SABLE & CO. 하이라이즈 스트레이트 데님', 'regular', '{denim}', '{casual}', '{daily}', 2, '{}'),
  ('SABLE & CO. 루즈 와이드 데님', 'relaxed', '{denim}', '{casual,street}', '{daily}', 1, '{}'),
  ('SABLE & CO. A라인 미디 스커트', 'regular', '{blend}', '{classic,feminine}', '{work,date}', 4, '{}'),
  ('SABLE & CO. 시폰 플레어 스커트', 'relaxed', '{chiffon}', '{feminine}', '{date,daily}', 3, '{}'),
  ('SABLE & CO. 니트 펜슬 스커트', 'slim', '{knit}', '{minimal,feminine}', '{work,date}', 3, '{}'),
  ('LUNELLE 밴딩 린넨 팬츠', 'relaxed', '{linen}', '{casual,minimal}', '{work,daily}', 3, '{}'),
  ('LUNELLE 와이드 턱 슬랙스', 'relaxed', '{wool,blend}', '{minimal,classic}', '{work,formal}', 5, '{}'),
  ('SABLE & CO. 코듀로이 와이드 팬츠', 'relaxed', '{corduroy}', '{casual}', '{daily}', 2, '{}'),
  ('GREYMONT 이지 와이드 슬랙스', 'relaxed', '{blend}', '{minimal}', '{work,daily}', 4, '{}'),
  ('GREYMONT 스탠다드 테이퍼드 슬랙스', 'regular', '{blend}', '{classic}', '{work,formal}', 5, '{}'),
  ('GREYMONT 슬림 스트레치 슬랙스', 'slim', '{blend}', '{minimal}', '{work,formal}', 5, '{}'),
  ('GREYMONT 코튼 치노 팬츠', 'regular', '{cotton}', '{classic,casual}', '{work,daily}', 3, '{}'),
  ('GREYMONT 밴딩 린넨 슬랙스', 'relaxed', '{linen}', '{minimal,casual}', '{work,daily}', 3, '{}'),
  ('OFFBEAT STUDIO 레귤러 스트레이트 데님', 'regular', '{denim}', '{casual}', '{daily}', 2, '{}'),
  ('OFFBEAT STUDIO 루즈핏 카펜터 데님', 'oversized', '{denim}', '{street}', '{daily}', 1, '{}'),
  ('OFFBEAT STUDIO 슬림 테이퍼드 데님', 'slim', '{denim}', '{casual,minimal}', '{daily,date}', 2, '{}'),
  ('OFFBEAT STUDIO 와이드 코튼 팬츠', 'oversized', '{cotton}', '{street,casual}', '{daily}', 2, '{}'),
  ('OFFBEAT STUDIO 조거 스웨트 팬츠', 'relaxed', '{cotton}', '{sporty,casual}', '{active,daily}', 1, '{}'),
  ('GREYMONT 투턱 와이드 울 슬랙스', 'relaxed', '{wool}', '{classic}', '{work,formal}', 5, '{}'),
  ('GREYMONT 크롭 테이퍼드 슬랙스', 'regular', '{blend}', '{minimal}', '{work,daily}', 4, '{}'),
  ('GREYMONT 코듀로이 스트레이트 팬츠', 'regular', '{corduroy}', '{classic,casual}', '{daily}', 2, '{}'),
  ('OFFBEAT STUDIO 카고 와이드 팬츠', 'oversized', '{cotton}', '{street}', '{daily}', 1, '{}'),
  ('OFFBEAT STUDIO 빈티지 스트레이트 데님', 'regular', '{denim}', '{casual,street}', '{daily}', 1, '{}'),
  ('OFFBEAT STUDIO 나일론 트랙 팬츠', 'relaxed', '{blend}', '{sporty}', '{active}', 1, '{}'),
  ('SABLE & CO. 릴랙스 스트라이프 셔츠', 'relaxed', '{cotton}', '{classic,minimal}', '{work,daily}', 4, '{}'),
  ('LUNELLE 루즈핏 하이게이지 니트', 'relaxed', '{knit}', '{minimal}', '{work,daily}', 4, '{}'),
  ('GREYMONT 릴랙스 텐셀 셔츠', 'relaxed', '{blend}', '{minimal}', '{work,daily}', 4, '{}'),
  ('GREYMONT 와이드칼라 포플린 셔츠', 'relaxed', '{cotton}', '{classic}', '{work,formal}', 5, '{}'),
  ('OFFBEAT STUDIO 릴랙스 하이게이지 니트', 'relaxed', '{knit}', '{minimal}', '{work,daily}', 3, '{}'),
  ('LUNELLE 투턱 와이드 슬랙스', 'relaxed', '{blend}', '{classic,minimal}', '{work,formal}', 5, '{}'),
  ('LUNELLE 플루이드 와이드 팬츠', 'relaxed', '{blend}', '{minimal,feminine}', '{work,daily}', 4, '{}'),
  ('SABLE & CO. 플리츠 롱 스커트', 'relaxed', '{blend}', '{classic,feminine}', '{work,date}', 4, '{}'),
  ('GREYMONT 릴랙스 테이퍼드 슬랙스', 'relaxed', '{blend}', '{minimal}', '{work,daily}', 4, '{}'),
  ('GREYMONT 투턱 와이드 슬랙스', 'relaxed', '{blend}', '{classic}', '{work,formal}', 5, '{}'),
  ('OFFBEAT STUDIO 와이드 치노 팬츠', 'relaxed', '{cotton}', '{casual,minimal}', '{work,daily}', 3, '{}')
  ) as t(name, fit, materials, styles, occasions, formality, colors);
  select count(*) into v_expected from _tags;

  insert into public.product_tags (product_id, fit, materials, styles, occasions, formality, colors)
  select p.id, t.fit, t.materials::text[], t.styles::text[], t.occasions::text[], t.formality, t.colors::text[]
    from _tags t join public.products p on p.name = t.name
  on conflict (product_id) do update
     set fit = excluded.fit, materials = excluded.materials, styles = excluded.styles,
         occasions = excluded.occasions, formality = excluded.formality, colors = excluded.colors, updated_at = now();
  get diagnostics v_saved = row_count;

  if v_saved <> v_expected then
    raise exception '태그 %개 중 %개만 상품과 연결되었습니다. 상품명을 확인하세요', v_expected, v_saved;
  end if;
end $$;
