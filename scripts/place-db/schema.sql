-- 장소 DB 스키마 v3 — PostgreSQL 17 + PostGIS (NAS 원장, ADR 0004)
-- 모델 = docs/prds/place-db.md · 결정 근거 = departments/engineering/reports/2026-12-16-place-db-사전준비.md (v1 · v2 · v3 절)
-- 🔴 운영 Supabase 용이 아니다(supabase/migrations/ 와 섞지 않는다). PG17 에 없는 기능은 쓰지 않는다.
-- 문자열 상태 · 종류는 enum 대신 text + CHECK — 값이 바뀌면 CHECK 만 갈아 끼운다.
-- 「미정 — 박재오(C3)」 = 결정 대기. C1(PostGIS) · C2(place_signal.topic)는 2026-12-16 결정됐다.
-- 제약은 모두 이름을 붙인다 — 테스트가 이름으로 거부 이유를 확인한다. 「미정 — PRD 질문 n」 = docs/prds/place-db.md.

BEGIN;

-- 반경 검색 · 좌표계 변환 (박재오 결정 C1, 2026-12-16)
CREATE EXTENSION IF NOT EXISTS postgis;

-- ─── 장소 (묶인 뒤의 「한 곳」) ─────────────────────────────────────────────
-- 계획 엔진은 place 와 「대표 출처」(primary_source_id)의 분류 · 소개문 · 이미지를 같이 읽는다 → 뷰 place_candidate.
CREATE TABLE place (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- 공사 contenttypeid → kind: 12 관광지 · 14 문화시설 · 15 축제 · 28 레포츠 · 32 숙박 · 38 쇼핑 · 39 음식점/카페
  --   25(여행코스)는 장소가 아니라 적재하지 않는다(docs/weekend-app-design.md:81).
  --   39 의 카페 판정: 지금 엔진은 cat3 A05020900 + 이름 키워드(lib/weekend-ai.ts classifySpotRole).
  --   출처별 판정 규칙(인허가 · 상가 포함)은 food 초안 대기 — 그전엔 엔진 규칙을 쓴다.
  --   음식 미분류 = 인허가 업태가 「기타」 · 빈 값이라 식사 · 카페를 못 가른 곳. 폐업 · 신규는 좇되 식사 후보로는 내지 않는다
  --     상가 업종이 「구내식당」이고 일반 손님을 받는다는 근거가 없는 곳도 여기 둔다(sync.mjs)
  -- 엔진 역할(SpotRole)은 칼럼으로 두지 않고 kind 에서 유도한다 → 뷰 place_candidate.spot_role
  kind             text NOT NULL CONSTRAINT place_kind_check CHECK (kind IN ('관광지','문화시설','축제','레포츠','숙박','쇼핑','음식점','카페','음식 미분류','기타')),
  name             text NOT NULL,
  address          text,
  tel              text,
  -- 지역 코드: 미정 — 공사 지역코드(areacode/sigungucode)와 법정동 중 무엇으로 통일할지 (PRD 질문 7).
  --   첫 실데이터(상가)는 행정표준코드로 넣었다 — 서울 '11' · 동작구 '11590'.
  --   엔진은 도시 = 공사 areacode(lib/course-candidates.ts), 근처 = 반경으로 고른다(trip-planning Q5).
  region_sido      text,
  region_sigungu   text,
  -- 좌표는 항상 WGS84(EPSG:4326). 원본 좌표계는 place_source.coord_srs — 5174 등은 source_point_wgs84() 로 바꿔 넣는다.
  -- lat/lng 가 정본(엔진 · API 가 숫자로 쓴다), geog 는 그 사본으로 반경 검색 전용이다 — 따로 고칠 일이 없게 생성 칼럼.
  lat              double precision CONSTRAINT place_lat_range CHECK (lat BETWEEN -90 AND 90),
  lng              double precision CONSTRAINT place_lng_range CHECK (lng BETWEEN -180 AND 180),
  geog             geography(Point, 4326) GENERATED ALWAYS AS (
                     CASE WHEN lat IS NOT NULL AND lng IS NOT NULL
                          THEN ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography END) STORED,
  -- 상태 = PRD 값 그대로. 기본값 없음 — 적재 경로가 명시한다: 공식 출처 적재 = '영업 중', 리서치 후보 = '후보'
  -- `미확인` 을 계획 후보에 넣나: 미정 — 박재오(C3). 뷰는 상태로 거르지 않고 호출하는 쪽이 고른다
  status           text NOT NULL CONSTRAINT place_status_check CHECK (status IN ('영업 중','폐업','휴업','미확인','후보')),
  -- 장소 상태를 출처 근거로 마지막으로 확인한 날 — 출처에 다시 보이기만 한 날은 place_source.last_seen_on.
  -- 「확인 필요」 기준 일수 N: 미정 — PRD 질문 6 · travel-planner AC-2
  last_checked_on  date,
  first_seen_on    date NOT NULL DEFAULT CURRENT_DATE,  -- DB 에 처음 넣은 날. 실제 개장일은 place_source.source_opened_on
  -- 운영 정보는 원문 그대로(해석은 lib/opening-hours.ts · lib/operating-window.ts). 운영시간은 따로 확인일을 둔다
  hours_raw        text,
  hours_checked_on date,
  closed_days_raw  text,
  -- 동행 편의시설 — 엔진 CompanionFacilities 와 같은 키(lib/weekend-ai.ts:36). 모르면 키를 두지 않는다
  facilities       jsonb NOT NULL DEFAULT '{}'::jsonb
                   CONSTRAINT place_facilities_check CHECK (jsonb_typeof(facilities) = 'object'
                          AND facilities - ARRAY['babyCarriage','pet','kidsFacility','parking','restroom'] = '{}'::jsonb),
  -- 축제: 이번 회차의 기간 · 행사시간 원문(lib/course-quality.ts 가 기간 밖 축제를 뺀다). 지난 회차는 place_change(field='event_period')
  event_start      date,
  event_end        date,
  playtime_raw     text,
  -- 대표 출처 — 분류(cat1~3) · 소개문 · 이미지를 여기서 읽는다. FK 는 place_source 뒤에 건다.
  -- 고르는 규칙: 미정 — PRD 질문 7. 지금 기본 = tourapi.kor 가 있으면 그것, 없으면 가장 최근 자료(source_as_of, 비면 last_seen_on)에서 보인 출처
  primary_source_id bigint,
  -- 두 장소를 하나로 묶으면 없어지는 쪽이 남는 쪽을 가리킨다 — 예전 id 참조가 깨지지 않게.
  -- 🔴 묶는 코드는 「최종 대상」만 가리킨다(A→B 뒤 B→C 면 A 도 C 로 고친다). 사슬은 CHECK 로 못 막는다
  merged_into      bigint REFERENCES place(id) CONSTRAINT place_not_self_merged CHECK (merged_into <> id),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT place_coord_pair CHECK (num_nulls(lat, lng) IN (0, 2)),
  CONSTRAINT place_open_needs_checked_on CHECK (status <> '영업 중' OR last_checked_on IS NOT NULL),
  CONSTRAINT place_event_order CHECK (event_end >= event_start),
  CONSTRAINT place_event_only_festival CHECK (kind = '축제' OR (event_start IS NULL AND event_end IS NULL AND playtime_raw IS NULL))
);
COMMENT ON TABLE place IS '묶인 장소 한 곳. 출처 원본은 place_source. 묶기 기준 미정 — PRD place-db 질문 7';

-- 핵심 조회: 지역 · 종류 · 상태로 후보 고르기. 묶여서 사라진 행은 빼고 인덱싱한다.
CREATE INDEX place_pick_idx ON place (region_sigungu, kind, status) WHERE merged_into IS NULL;
CREATE INDEX place_merged_into_idx ON place (merged_into) WHERE merged_into IS NOT NULL;
-- 반경 조회(엔진의 「근처」): ST_DWithin(geog, 출발점, 미터) 가 이 인덱스를 탄다
CREATE INDEX place_geog_idx ON place USING gist (geog) WHERE merged_into IS NULL;

-- ─── 출처 목록 — 화면 표시 이름 · 출처 표기 문구 · URL (design 요청) ────────────
-- place_source.source 는 여기 있는 이름만 쓴다. 목록 · 문구는 데이터 부서가 정한다.
CREATE TABLE source_catalog (
  source            text PRIMARY KEY,
  display_name      text NOT NULL,
  attribution       text NOT NULL,              -- 화면에 붙이는 출처 표기 그대로
  url               text,
  license_note      text                        -- 이용허락 요약(근거 문서 경로)
);
-- 공사 두 출처 — 표기 문구는 지금 서비스 푸터와 같다(app/components/nav/SiteFooter.tsx, 근거 = 레포 기록)
INSERT INTO source_catalog VALUES
  ('tourapi.kor',  '한국관광공사 국문 관광정보', '출처: ⓒ한국관광공사', 'https://www.data.go.kr/data/15101578/openapi.do',
   'departments/tourism-data/reports/2026-12-16-공사데이터-저장범위.md'),
  ('tourapi.with', '한국관광공사 무장애 여행 정보', '출처: ⓒ한국관광공사', 'https://www.data.go.kr/data/15101897/openapi.do',
   'departments/tourism-data/reports/2026-12-16-공사데이터-저장범위.md');

-- ─── 출처 (장소 ↔ 출처 N:1) ────────────────────────────────────────────────
-- 출처 한 건 = 한 행. place_id 를 바꾸는 것만으로 묶기를 다시 할 수 있다(바꿀 때는 place_change 에 'merge').
-- 딸린 테이블(place_text · place_image · place_barrier_free)은 모두 place_source 기준이라 묶어도 따라온다.
CREATE TABLE place_source (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id          bigint NOT NULL REFERENCES place(id),
  -- 출처 이름 예: 'tourapi.kor' · 'tourapi.with' · 'localdata.food.general'(일반음식점) · 'localdata.food.rest'(휴게음식점)
  --   · 'sbiz.store' · 'research.destination' — 목록은 데이터 부서가 정한다.
  -- 「이 장소의 이 출처」에 고유 ID 가 없는 지정(착한가격업소 · 식품안심업소)은 출처가 아니라 place_attribute 다.
  source            text NOT NULL REFERENCES source_catalog(source),
  -- 공사 = contentid(국문 · 무장애가 같은 값 — 확실한 묶기 키) · 인허가 = 관리번호 · 상가 = bizesId
  --   · 리서치 = 후보 표 행 id. 🔴 보도자료 newsId 를 ID 로 쓰지 않는다 — 한 건이 여러 장소를 다룬다.
  --   보도자료 · 공지는 근거라서 raw 와 place_change.evidence 에 링크로 남긴다.
  source_item_id    text NOT NULL,
  first_seen_on     date NOT NULL DEFAULT CURRENT_DATE,
  last_seen_on      date NOT NULL DEFAULT CURRENT_DATE,  -- 이 출처를 훑어 다시 본 마지막 날(source_scan 이 성공한 날만) — 우리가 본 날
  source_as_of      date,                       -- 그때 본 자료의 기준일(분기 파일의 6/30 · 9/30). 실시간 출처는 last_seen_on 과 같아 비운다
  -- 출처가 말한 것: 상태(예: 인허가 영업상태명) · 개업일(인허가일자) · 폐업일. 장소 상태는 여러 출처를 보고 정한다
  source_status     text,
  source_opened_on  date,
  source_closed_on  date,
  -- 원본 좌표 · 좌표계 — 인허가 = EPSG:5174(food), 공사 = EPSG:4326(mapx=경도 · mapy=위도)
  coord_x           double precision,
  coord_y           double precision,
  coord_srs         text CONSTRAINT place_source_coord_srs_format CHECK (coord_srs ~ '^EPSG:[0-9]+$'),
  -- 공사 필드(tourism-data). 다른 출처면 NULL
  content_type_id   smallint CONSTRAINT place_source_content_type_known CHECK (content_type_id IN (12, 14, 15, 28, 32, 38, 39)),
  cat1              text,
  cat2              text,
  cat3              text,
  -- modifiedtime. 원본 형식 · 시간대 미확인 — 수집기가 실제 응답으로 확인한 뒤 변환 규칙을 여기 적는다
  modified_at       timestamptz,
  -- 출처가 준 필드 원본(가공 없이). 단 소개문(overview)은 빼고 place_text.original 에만 둔다(중복 방지)
  raw               jsonb NOT NULL,
  CONSTRAINT place_source_item_unique UNIQUE (source, source_item_id),
  CONSTRAINT place_source_tourapi_needs_type CHECK (source NOT LIKE 'tourapi.%' OR content_type_id IS NOT NULL),
  CONSTRAINT place_source_no_overview_in_raw CHECK (NOT raw ? 'overview')
);
CREATE INDEX place_source_place_idx ON place_source (place_id);
-- 「최근 한 달 실제로 개업한 곳」 조회용 (첫 적재일과 섞이지 않게)
CREATE INDEX place_source_opened_idx ON place_source (source_opened_on) WHERE source_opened_on IS NOT NULL;

ALTER TABLE place ADD CONSTRAINT place_primary_source_fk FOREIGN KEY (primary_source_id) REFERENCES place_source(id);

-- 원본 좌표 → WGS84. 예: UPDATE place SET lat = ST_Y(w), lng = ST_X(w) FROM (SELECT source_point_wgs84(coord_x, coord_y, coord_srs) w ...)
-- EPSG:5174(Bessel) 는 PROJ 가 고른 데이텀 이동으로 맞다 — 동작구 인허가 · 상가 2,521쌍 대조에서 중앙값 2.0m · 90% 9.0m · 99% 129m
--   (이동을 빼면 중앙값 309m). 🔴 PGlite 의 PROJ 로 잰 값이다. NAS 로 옮기면 한 번 다시 잰다(2026-12-28 적재 리포트).
CREATE FUNCTION source_point_wgs84(x double precision, y double precision, srs text) RETURNS geometry
  LANGUAGE sql IMMUTABLE STRICT
  AS $$ SELECT ST_Transform(ST_SetSRID(ST_MakePoint(x, y), split_part(srs, ':', 2)::int), 4326) $$;

-- ─── 출처를 훑은 기록 — 「출처에서 사라짐」과 「안 훑음 · 장애」를 가른다 ──────────
-- 런북 place-freshness 「응답이 비었다고 폐업 처리하지 않는다 · 변화가 비정상적으로 크면 멈춘다」의 근거.
-- 예: 지난 성공 대비 item_count 가 크게 줄면 상태를 바꾸지 않고 멈춘다(기준 비율은 수집기에서 정한다).
CREATE TABLE source_scan (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source            text NOT NULL REFERENCES source_catalog(source),
  scope             text NOT NULL,              -- 훑은 범위 — 지역 코드 · 'all' · 오퍼레이션 이름 등
  source_as_of      date,                       -- 자료 기준일. started_at(훑은 때)과 다르다 — 분기 파일은 몇 달 전 것일 수 있다
  started_at        timestamptz NOT NULL,
  finished_at       timestamptz,
  item_count        integer CONSTRAINT source_scan_count_nonnegative CHECK (item_count >= 0),
  ok                boolean NOT NULL,
  error             text,
  CONSTRAINT source_scan_ok_complete CHECK (ok = false OR (finished_at IS NOT NULL AND item_count IS NOT NULL))
);
CREATE INDEX source_scan_lookup_idx ON source_scan (source, scope, started_at);

-- ─── 소개문 — 원문과 가공본을 나눈다 (tourism-data 권고) ─────────────────────
CREATE TABLE place_text (
  place_source_id   bigint PRIMARY KEY REFERENCES place_source(id),
  original          text NOT NULL,              -- overview 원문
  rewritten         text,                       -- 우리 가공본(없으면 NULL). 공사 원문인 것처럼 내보내지 않는다
  rewritten_at      timestamptz
);

-- ─── 이미지 — 장마다 공공누리 유형 ──────────────────────────────────────────
-- 유형을 모르면 3유형(변경 금지). 유형은 detailImage2 가 준다 — 응답 필드 이름 미확인.
-- 목록의 firstimage 는 유형을 모르는 채(known=false)로 넣고, 같은 URL 이 detailImage2 에서 오면 그 유형으로 고친다.
CREATE TABLE place_image (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_source_id   bigint NOT NULL REFERENCES place_source(id),
  url               text NOT NULL,
  kogl_type         smallint NOT NULL DEFAULT 3 CONSTRAINT place_image_kogl_range CHECK (kogl_type BETWEEN 1 AND 4),
  kogl_type_known   boolean NOT NULL DEFAULT false,
  UNIQUE (place_source_id, url),
  CONSTRAINT place_image_unknown_is_type3 CHECK (kogl_type_known OR kogl_type = 3)
);

-- ─── 무장애 4그룹 (detailWithTour2) ────────────────────────────────────────
-- 그룹 이름 = 엔진 AccessibilityNeed(lib/weekend-types.ts:85). 그룹 안 필드는 원본 이름 그대로 jsonb
CREATE TABLE place_barrier_free (
  place_source_id   bigint PRIMARY KEY REFERENCES place_source(id),
  mobility          jsonb,                      -- 지체(휠체어 · 보행)
  visual            jsonb,                      -- 시각
  hearing           jsonb,                      -- 청각
  infant            jsonb,                      -- 영유아 가족
  checked_on        date NOT NULL
);

-- ─── 속성 — 출처 ID 가 없는 지정 · 품질 정보 ──────────────────────────────────
-- 착한가격업소 · 식품안심업소처럼 장소에 붙는 지정. 묶을 때 place_id 를 남는 장소로 옮긴다.
-- 가격대 · 대표 메뉴 · 동반 적합성을 엔진이 쓸지: trip-planning 확인 전 — 쓰게 되면 attr 값으로 여기 둔다
CREATE TABLE place_attribute (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id          bigint NOT NULL REFERENCES place(id),
  attr              text NOT NULL,              -- 예: 'good_price' · 'food_safety_grade'
  value             text,
  source            text NOT NULL REFERENCES source_catalog(source),
  evidence          text NOT NULL,
  valid_from        date,
  valid_to          date,
  checked_on        date NOT NULL
);
CREATE INDEX place_attribute_place_idx ON place_attribute (place_id, attr);

-- ─── 변화 기록 — 지우지 않고 쌓는다 ──────────────────────────────────────────
-- field 'baseline' = 첫 대량 적재로 처음 넣음, 'created' = 그 뒤 새로 나타남.
-- 「최근 한 달 새로 생긴 곳」은 'created' 만 센다 — 첫 적재가 신규로 폭증하지 않게.
CREATE TABLE place_change (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id          bigint NOT NULL REFERENCES place(id),
  changed_at        timestamptz NOT NULL DEFAULT now(),
  field             text NOT NULL CONSTRAINT place_change_field_check CHECK (field IN ('baseline','created','status','source_status','merge',
                                                   'name','address','coord','hours','event_period','kind')),
  from_value        text,
  to_value          text,
  evidence          text NOT NULL,              -- 근거 — 출처 · URL · 점검 run
  source            text REFERENCES source_catalog(source)  -- 비어도 된다: 사람이 리서치로 고친 변화는 evidence 가 근거
);
CREATE INDEX place_change_place_idx ON place_change (place_id, changed_at);
CREATE INDEX place_change_recent_idx ON place_change (changed_at, field);

CREATE FUNCTION place_change_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'place_change 는 추가만 된다 (% 금지)', TG_OP;
END $$;
CREATE TRIGGER place_change_no_update_delete
  BEFORE UPDATE OR DELETE ON place_change
  FOR EACH ROW EXECUTE FUNCTION place_change_append_only();

-- ─── 인기 신호 — 한 숫자로 뭉치지 않고 신호를 따로 둔다 ───────────────────────
-- 신호가 무엇에 대한 것인가 (박재오 결정 C2, 2026-12-16 — 테마 신호도 DB 에 둔다):
--   장소        place_id 만
--   지역        region_sigungu 또는 region_sido 하나 (광역 · 기초는 집계 기준이 달라 한 행에 섞지 않는다)
--   지역 × 테마  지역 하나 + topic
--   전국 테마    topic 만
CREATE TABLE place_signal (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id          bigint REFERENCES place(id),
  region_sigungu    text,
  region_sido       text,
  topic             text,                       -- 테마(예: 칼국수 · 단풍 · 캠핑). 🔴 테마 이름 목록은 데이터 부서(food · destination-research)가 정한다
  -- 이 신호의 단위 — 장소에 지역 신호를 붙여 보일 때 장소 신호와 구분한다(design 요청)
  scope             text GENERATED ALWAYS AS (
                      CASE WHEN place_id IS NOT NULL THEN 'place'
                           WHEN region_sigungu IS NOT NULL THEN 'sigungu'
                           WHEN region_sido IS NOT NULL THEN 'sido'
                           ELSE 'national' END) STORED,
  signal            text NOT NULL,              -- 신호 종류만 — 예: 'visitors' · 'search_trend'. 목록 미정 (PRD 질문 4)
  value             double precision NOT NULL,
  value_kind        text NOT NULL CONSTRAINT place_signal_value_kind CHECK (value_kind IN ('absolute','relative')),
  unit              text NOT NULL,              -- 예: '명/월' · '순방문자/일' · '지수(요청 내 최댓값=100)'
  -- 상대값은 같은 요청에서 나온 값끼리만 비교한다 — 그 묶음 이름
  batch             text,
  period_start      date NOT NULL,
  period_end        date NOT NULL,
  source            text NOT NULL REFERENCES source_catalog(source),  -- 화면 출처 표기가 이 목록을 쓴다
  source_ref        jsonb,                      -- 다시 받아 볼 요청 조건(API · 파라미터)
  collected_on      date NOT NULL DEFAULT CURRENT_DATE,
  CONSTRAINT place_signal_subject CHECK (
    (place_id IS NOT NULL AND num_nulls(region_sigungu, region_sido, topic) = 3)
    OR (place_id IS NULL AND num_nonnulls(region_sigungu, region_sido) <= 1
        AND num_nonnulls(region_sigungu, region_sido, topic) >= 1)
  ),
  CONSTRAINT place_signal_relative_needs_batch CHECK (value_kind = 'absolute' OR batch IS NOT NULL),
  CONSTRAINT place_signal_period_order CHECK (period_end >= period_start)
);
CREATE INDEX place_signal_place_idx ON place_signal (place_id, signal, period_start) WHERE place_id IS NOT NULL;
CREATE INDEX place_signal_region_idx ON place_signal (region_sigungu, signal, period_start) WHERE region_sigungu IS NOT NULL;
CREATE INDEX place_signal_sido_idx ON place_signal (region_sido, signal, period_start) WHERE region_sido IS NOT NULL;
CREATE INDEX place_signal_topic_idx ON place_signal (topic, signal, period_start) WHERE topic IS NOT NULL;

-- ─── 엔진이 읽는 모양 ────────────────────────────────────────────────────────
-- spot_role = 엔진 SpotRole(lib/weekend-types.ts:89) — classifySpotRole 과 같은 대응. 축제 · 숙박은 엔진이 따로 다뤄 NULL, 음식 미분류는 식사 후보가 아니라서 NULL.
-- 좌표 없는 장소는 거리 점수 · 원본 대조를 못 하므로 뺀다. 상태는 호출하는 쪽이 고른다(C3).
CREATE VIEW place_candidate AS
SELECT p.id, p.kind,
       CASE p.kind WHEN '관광지' THEN 'attraction' WHEN '쇼핑' THEN 'attraction' WHEN '기타' THEN 'attraction'
                   WHEN '문화시설' THEN 'culture' WHEN '레포츠' THEN 'activity'
                   WHEN '음식점' THEN 'restaurant' WHEN '카페' THEN 'cafe' END AS spot_role,
       p.name, p.address, p.tel, p.region_sido, p.region_sigungu, p.lat, p.lng, p.geog,
       p.status, p.last_checked_on, p.hours_raw, p.hours_checked_on, p.closed_days_raw, p.facilities,
       p.event_start, p.event_end, p.playtime_raw,
       s.content_type_id, s.cat1, s.cat2, s.cat3,
       t.original AS overview,
       (SELECT i.url FROM place_image i WHERE i.place_source_id = s.id ORDER BY i.id LIMIT 1) AS image_url
FROM place p
LEFT JOIN place_source s ON s.id = p.primary_source_id AND s.place_id = p.id
LEFT JOIN place_text t ON t.place_source_id = s.id
WHERE p.merged_into IS NULL AND p.lat IS NOT NULL;

COMMIT;
