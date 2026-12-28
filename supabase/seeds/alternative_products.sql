-- =====================================================================
-- AI 대안 추천용 상의·하의 65개 (가상 상품, 이미지 없음) — 로컬 시드와 클라우드에서 함께 쓰는 파일
-- =====================================================================
-- 이유: 기존 상의·하의는 26개뿐이고 10만 원 이하 하의가 0개라 '10만 원 이하' 조건의 결과가 비었다.
--       여성 상의·남성 상의·여성 하의·남성 하의를 각각 22~23개로 맞추고, 각 12~13개는 10만 원 이하로 둔다.
-- 로컬: supabase db reset 때 자동 실행 (config.toml [db.seed] sql_paths)
-- 클라우드: npx supabase db query --remote -f supabase/seeds/alternative_products.sql
-- 같은 이름의 상품이 이미 있으면 건너뛰므로 여러 번 실행해도 안전하다.
--
-- 재고: SKU(색상 2 × 사이즈 3)마다 같은 수량. 0이면 전체 품절(4개), soldout_color가 있으면 그 색만 품절(5개)
--       → 품절 상품·품절 색이 추천되지 않는지 검증하기 위해 일부러 넣었다.
-- 판매량 0, 등록일은 기존 상품보다 앞: 이미지 없는 상품이 홈 인기 상품과 최신순 목록 앞에 나오지 않게 한다.
do $$
declare
  r        record;
  v_id     bigint;
  v_color  text;
  v_size   text;
  v_k      integer;
  v_n      integer := 0;
begin
  for r in
    select * from (values
    -- 브랜드, 카테고리, 상품명, 가격, 색상, SKU당 재고, 품절 색, 설명
    ('SABLE & CO.', 122, 'SABLE & CO. 스트레이트 코튼 셔츠 블라우스', 89000, '{화이트,라이트블루}', 8, null, '곧게 떨어지는 코튼 셔츠형 블라우스.'),
    ('SABLE & CO.', 122, 'SABLE & CO. 루즈핏 텐셀 블라우스', 79000, '{아이보리,네이비}', 9, null, '몸에 붙지 않고 부드럽게 떨어지는 텐셀 혼방 블라우스.'),
    ('SABLE & CO.', 122, 'SABLE & CO. 브이넥 드레이프 블라우스', 95000, '{블랙,베이지}', 0, null, '앞판에 자연스러운 주름이 잡히는 여유 있는 브이넥 블라우스.'),
    ('SABLE & CO.', 122, 'SABLE & CO. 시폰 타이넥 블라우스', 98000, '{핑크,아이보리}', 7, null, '목선에 리본을 묶는 가벼운 시폰 블라우스.'),
    ('LUNELLE', 121, 'LUNELLE 파인 립 하이넥 니트', 69000, '{블랙,크림}', 10, null, '몸에 밀착되는 얇은 골지 하이넥 니트.'),
    ('LUNELLE', 121, 'LUNELLE 소프트 크루넥 니트', 89000, '{그레이,네이비}', 8, '네이비', '품이 여유로운 부드러운 크루넥 니트.'),
    ('LUNELLE', 121, 'LUNELLE 오버핏 브이넥 니트', 99000, '{카멜,차콜}', 8, null, '어깨선이 내려오는 넉넉한 브이넥 니트.'),
    ('SABLE & CO.', 123, 'SABLE & CO. 오버핏 코튼 티셔츠', 45000, '{화이트,블랙}', 15, null, '넉넉한 품의 도톰한 코튼 티셔츠.'),
    ('SABLE & CO.', 121, 'SABLE & CO. 크롭 리브드 카디건', 119000, '{핑크,그레이}', 7, null, '허리선에서 끝나는 짧은 골지 카디건.'),
    ('SABLE & CO.', 122, 'SABLE & CO. 린넨 밴드칼라 셔츠', 109000, '{베이지,카키}', 8, null, '깃을 낮춘 통기성 좋은 린넨 셔츠.'),
    ('LUNELLE', 121, 'LUNELLE 메리노 폴로 니트', 139000, '{네이비,아이보리}', 7, null, '깃이 있는 가는 메리노 울 니트.'),
    ('LUNELLE', 122, 'LUNELLE 새틴 카울넥 탑', 129000, '{블랙,버건디}', 6, null, '목선이 부드럽게 늘어지는 새틴 탑.'),
    ('GREYMONT', 221, 'GREYMONT 이지케어 드레스 셔츠', 79000, '{화이트,라이트블루}', 12, null, '구김이 적은 기본 드레스 셔츠.'),
    ('GREYMONT', 221, 'GREYMONT 릴랙스 코튼 셔츠', 89000, '{화이트,네이비}', 9, '네이비', '가슴과 어깨에 여유를 준 코튼 셔츠.'),
    ('GREYMONT', 221, 'GREYMONT 슬림 스트레치 셔츠', 85000, '{블랙,화이트}', 10, null, '몸선을 따라 붙는 신축성 있는 셔츠.'),
    ('OFFBEAT STUDIO', 221, 'OFFBEAT STUDIO 오버핏 데님 셔츠', 98000, '{인디고,블랙}', 8, null, '겉옷처럼 걸치기 좋은 넉넉한 데님 셔츠.'),
    ('OFFBEAT STUDIO', 222, 'OFFBEAT STUDIO 파인게이지 크루넥 니트', 79000, '{차콜,베이지}', 10, null, '셔츠 위에 입기 좋은 얇은 크루넥 니트.'),
    ('OFFBEAT STUDIO', 222, 'OFFBEAT STUDIO 루즈핏 와플 니트', 89000, '{크림,카키}', 8, null, '와플 조직의 여유 있는 니트.'),
    ('OFFBEAT STUDIO', 223, 'OFFBEAT STUDIO 머슬핏 립 티셔츠', 39000, '{블랙,화이트}', 15, null, '몸에 밀착되는 골지 티셔츠.'),
    ('GREYMONT', 223, 'GREYMONT 릴랙스 피케 폴로 티셔츠', 69000, '{네이비,화이트}', 0, null, '깃이 있는 여유 있는 피케 티셔츠.'),
    ('GREYMONT', 221, 'GREYMONT 플란넬 체크 셔츠', 115000, '{브라운,네이비}', 7, null, '기모 처리한 부드러운 체크 셔츠.'),
    ('GREYMONT', 221, 'GREYMONT 밴드칼라 린넨 셔츠', 119000, '{화이트,베이지}', 8, null, '깃을 낮춘 여유 있는 린넨 셔츠.'),
    ('GREYMONT', 222, 'GREYMONT 메리노 폴로 니트', 139000, '{네이비,차콜}', 7, null, '재킷 안에 입기 좋은 메리노 폴로 니트.'),
    ('OFFBEAT STUDIO', 222, 'OFFBEAT STUDIO 오버핏 니트 카디건', 129000, '{그레이,블랙}', 7, null, '넉넉하게 걸치는 니트 카디건.'),
    ('OFFBEAT STUDIO', 223, 'OFFBEAT STUDIO 그래픽 오버핏 스웨트셔츠', 109000, '{블랙,그레이}', 9, null, '등판에 그래픽을 넣은 넉넉한 스웨트셔츠.'),
    ('OFFBEAT STUDIO', 223, 'OFFBEAT STUDIO 하프집업 트레이닝 탑', 119000, '{블랙,네이비}', 8, null, '땀이 빨리 마르는 운동용 하프집업.'),
    ('LUNELLE', 141, 'LUNELLE 이지 와이드 슬랙스', 89000, '{블랙,베이지}', 9, '베이지', '허리 뒤 밴딩으로 편한 와이드 슬랙스.'),
    ('LUNELLE', 141, 'LUNELLE 스트레이트 핀턱 슬랙스', 95000, '{네이비,차콜}', 8, null, '앞주름을 잡은 일자 슬랙스.'),
    ('LUNELLE', 141, 'LUNELLE 슬림 시가렛 팬츠', 79000, '{블랙,네이비}', 9, null, '발목까지 좁게 떨어지는 팬츠.'),
    ('LUNELLE', 141, 'LUNELLE 코튼 치노 팬츠', 75000, '{베이지,카키}', 10, null, '매일 입기 좋은 기본 치노 팬츠.'),
    ('SABLE & CO.', 141, 'SABLE & CO. 하이라이즈 스트레이트 데님', 89000, '{인디고,라이트블루}', 9, '라이트블루', '허리선이 높은 일자 데님.'),
    ('SABLE & CO.', 141, 'SABLE & CO. 루즈 와이드 데님', 98000, '{라이트블루,블랙}', 8, null, '통이 넓은 편한 데님.'),
    ('SABLE & CO.', 142, 'SABLE & CO. A라인 미디 스커트', 85000, '{블랙,카멜}', 8, null, '무릎을 덮는 단정한 A라인 스커트.'),
    ('SABLE & CO.', 142, 'SABLE & CO. 시폰 플레어 스커트', 79000, '{아이보리,핑크}', 8, null, '걸을 때 가볍게 퍼지는 시폰 스커트.'),
    ('SABLE & CO.', 142, 'SABLE & CO. 니트 펜슬 스커트', 69000, '{차콜,브라운}', 9, null, '몸선을 따라 떨어지는 니트 스커트.'),
    ('LUNELLE', 141, 'LUNELLE 밴딩 린넨 팬츠', 92000, '{베이지,화이트}', 0, null, '허리가 편한 여유 있는 린넨 팬츠.'),
    ('LUNELLE', 141, 'LUNELLE 와이드 턱 슬랙스', 129000, '{그레이,블랙}', 7, null, '앞턱을 넣어 여유를 준 울 혼방 슬랙스.'),
    ('SABLE & CO.', 141, 'SABLE & CO. 코듀로이 와이드 팬츠', 119000, '{브라운,카멜}', 7, null, '굵은 골의 따뜻한 와이드 팬츠.'),
    ('GREYMONT', 231, 'GREYMONT 이지 와이드 슬랙스', 89000, '{블랙,차콜}', 10, null, '허벅지에 여유를 준 와이드 슬랙스.'),
    ('GREYMONT', 231, 'GREYMONT 스탠다드 테이퍼드 슬랙스', 85000, '{네이비,차콜}', 10, null, '밑단으로 갈수록 좁아지는 기본 슬랙스.'),
    ('GREYMONT', 231, 'GREYMONT 슬림 스트레치 슬랙스', 79000, '{블랙,네이비}', 10, null, '다리에 붙는 신축성 있는 슬랙스.'),
    ('GREYMONT', 231, 'GREYMONT 코튼 치노 팬츠', 75000, '{베이지,카키}', 10, '카키', '셔츠와 티셔츠에 두루 맞는 치노 팬츠.'),
    ('GREYMONT', 231, 'GREYMONT 밴딩 린넨 슬랙스', 92000, '{베이지,네이비}', 0, null, '허리 밴딩을 넣은 여유 있는 린넨 슬랙스.'),
    ('OFFBEAT STUDIO', 232, 'OFFBEAT STUDIO 레귤러 스트레이트 데님', 79000, '{인디고,블랙}', 11, null, '기본 일자 데님.'),
    ('OFFBEAT STUDIO', 232, 'OFFBEAT STUDIO 루즈핏 카펜터 데님', 98000, '{라이트블루,인디고}', 8, null, '옆 주머니가 달린 통 넓은 데님.'),
    ('OFFBEAT STUDIO', 232, 'OFFBEAT STUDIO 슬림 테이퍼드 데님', 85000, '{블랙,인디고}', 9, null, '다리에 붙고 밑단이 좁은 데님.'),
    ('OFFBEAT STUDIO', 231, 'OFFBEAT STUDIO 와이드 코튼 팬츠', 89000, '{카키,블랙}', 9, null, '통이 아주 넓은 코튼 팬츠.'),
    ('OFFBEAT STUDIO', 231, 'OFFBEAT STUDIO 조거 스웨트 팬츠', 59000, '{그레이,블랙}', 13, null, '밑단을 조인 편한 스웨트 팬츠.'),
    ('GREYMONT', 231, 'GREYMONT 투턱 와이드 울 슬랙스', 149000, '{차콜,베이지}', 6, null, '앞주름 두 개로 품을 넉넉히 준 울 슬랙스.'),
    ('GREYMONT', 231, 'GREYMONT 크롭 테이퍼드 슬랙스', 119000, '{그레이,네이비}', 7, null, '발목이 살짝 보이는 길이의 슬랙스.'),
    ('GREYMONT', 231, 'GREYMONT 코듀로이 스트레이트 팬츠', 129000, '{브라운,베이지}', 7, null, '잔골 코듀로이 일자 팬츠.'),
    ('OFFBEAT STUDIO', 231, 'OFFBEAT STUDIO 카고 와이드 팬츠', 125000, '{카키,블랙}', 8, null, '큰 주머니가 달린 넉넉한 카고 팬츠.'),
    ('OFFBEAT STUDIO', 232, 'OFFBEAT STUDIO 빈티지 스트레이트 데님', 139000, '{라이트블루,인디고}', 7, null, '워싱을 강하게 넣은 일자 데님.'),
    ('OFFBEAT STUDIO', 231, 'OFFBEAT STUDIO 나일론 트랙 팬츠', 109000, '{블랙,네이비}', 8, null, '가볍고 바람이 잘 통하는 트랙 팬츠.'),
    -- 예시 조건(여유 있는 핏·출근·10만 원 이하)의 상품이 묶음마다 1~2개뿐이라 4개로 맞춘 11개
    ('SABLE & CO.', 122, 'SABLE & CO. 릴랙스 스트라이프 셔츠', 85000, '{라이트블루,화이트}', 9, null, '가는 줄무늬를 넣은 여유 있는 셔츠.'),
    ('LUNELLE', 121, 'LUNELLE 루즈핏 하이게이지 니트', 92000, '{베이지,블랙}', 8, null, '표면이 매끈하고 품이 넉넉한 얇은 니트.'),
    ('GREYMONT', 221, 'GREYMONT 릴랙스 텐셀 셔츠', 92000, '{라이트블루,그레이}', 9, null, '부드럽게 떨어지는 여유 있는 텐셀 혼방 셔츠.'),
    ('GREYMONT', 221, 'GREYMONT 와이드칼라 포플린 셔츠', 95000, '{화이트,블랙}', 8, null, '깃이 넓고 품이 여유로운 포플린 셔츠.'),
    ('OFFBEAT STUDIO', 222, 'OFFBEAT STUDIO 릴랙스 하이게이지 니트', 85000, '{네이비,그레이}', 9, null, '셔츠 위에 겹쳐 입기 좋은 여유 있는 얇은 니트.'),
    ('LUNELLE', 141, 'LUNELLE 투턱 와이드 슬랙스', 95000, '{차콜,블랙}', 8, null, '앞주름 두 개로 허벅지에 여유를 준 슬랙스.'),
    ('LUNELLE', 141, 'LUNELLE 플루이드 와이드 팬츠', 85000, '{네이비,브라운}', 9, null, '다리에 붙지 않고 찰랑이는 와이드 팬츠.'),
    ('SABLE & CO.', 142, 'SABLE & CO. 플리츠 롱 스커트', 89000, '{그레이,블랙}', 8, null, '잔주름이 길게 떨어지는 여유 있는 스커트.'),
    ('GREYMONT', 231, 'GREYMONT 릴랙스 테이퍼드 슬랙스', 82000, '{네이비,그레이}', 10, null, '허벅지는 여유 있고 밑단은 좁아지는 슬랙스.'),
    ('GREYMONT', 231, 'GREYMONT 투턱 와이드 슬랙스', 98000, '{차콜,브라운}', 8, null, '앞주름 두 개를 넣은 단정한 와이드 슬랙스.'),
    ('OFFBEAT STUDIO', 231, 'OFFBEAT STUDIO 와이드 치노 팬츠', 79000, '{베이지,네이비}', 10, null, '통에 여유를 준 매일 입기 좋은 치노 팬츠.')
    ) as t(brand, category_id, name, price, colors, sku_stock, soldout_color, description)
  loop
    v_n := v_n + 1;
    continue when exists (select 1 from public.products p where p.name = r.name);

    insert into public.products (brand, brand_id, category_id, name, price, stock, sales, status, description, image_urls, created_at)
    values (r.brand, (select id from public.brand_admins where name = r.brand), r.category_id, r.name, r.price, 0, 0,
            'forsale', r.description, '{}', timestamptz '2026-06-01 10:00:00+09' + v_n * interval '1 day')
    returning id into v_id;

    -- 트리거가 만든 기본 SKU를 색상 × 사이즈 SKU로 바꾼다. 상품 재고·품절 상태는 SKU 트리거가 맞춘다
    delete from public.product_variants where product_id = v_id;
    insert into public.product_options (product_id, position, name) values (v_id, 1, '색상'), (v_id, 2, '사이즈');
    v_k := 0;
    foreach v_color in array r.colors::text[] loop
      foreach v_size in array case when r.category_id < 200 then array['S', 'M', 'L'] else array['M', 'L', 'XL'] end loop
        v_k := v_k + 1;
        insert into public.product_variants (product_id, sku, option1, option2, stock)
        values (v_id, 'P' || lpad(v_id::text, 6, '0') || '-' || lpad(v_k::text, 2, '0'), v_color, v_size,
                case when v_color = r.soldout_color then 0 else r.sku_stock end);
      end loop;
    end loop;
  end loop;
end $$;
