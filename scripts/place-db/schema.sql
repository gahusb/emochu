-- 장소 DB 스키마 초안 — PostgreSQL 17 (NAS 원장, ADR 0004)
-- 모델 = docs/prds/place-db.md · 결정 근거 = departments/engineering/reports/2026-12-16-place-db-사전준비.md
-- 🔴 운영 Supabase 용이 아니다(supabase/migrations/ 와 섞지 않는다). PG17 에 없는 기능은 쓰지 않는다.
-- 문자열 상태 · 종류는 enum 대신 text + CHECK — 값이 바뀌면 CHECK 만 갈아 끼운다.

BEGIN;

-- ─── 장소 (묶인 뒤의 「한 곳」) ─────────────────────────────────────────────
-- 계획 엔진은 이 테이블만 읽는다. 출처별 원본은 place_source 에 따로 있다.
CREATE TABLE place (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind             text NOT NULL CHECK (kind IN ('관광지','문화시설','축제','레포츠','숙박','음식점','카페','쇼핑','기타')),
  -- 계획 엔진의 역할 분류 — lib/course-role.ts 의 값과 같게 둔다(trip-planning 요청)
  role             text CHECK (role IN ('spot','food','cafe','festival','stay')),
  name             text NOT NULL,
  address          text,
  -- 지역 코드: 미정 — 공사 지역코드(areacode/sigungucode)와 법정동 코드 중 무엇으로 통일할지 (PRD 질문 7 과 함께)
  region_sido      text,
  region_sigungu   text,
  -- 좌표는 항상 WGS84(EPSG:4326). 원본 좌표계는 place_source.coord_srs 에 남는다.
  lat              double precision CHECK (lat BETWEEN -90 AND 90),
  lng              double precision CHECK (lng BETWEEN -180 AND 180),
  -- 상태 = PRD 값 그대로
  status           text NOT NULL DEFAULT '후보' CHECK (status IN ('영업 중','폐업','휴업','미확인','후보')),
  -- 「확인 필요」 기준 일수 N: 미정 — PRD place-db 질문 6 · travel-planner AC-2. 이 날짜만 저장하고 판정은 쿼리에서 한다
  last_checked_on  date,
  first_seen_on    date NOT NULL DEFAULT CURRENT_DATE,
  -- 운영 정보는 원문 그대로(해석은 lib/opening-hours.ts 쪽). 어느 출처 값을 대표로 쓸지: 미정 — PRD 질문 7
  hours_raw        text,
  closed_days_raw  text,
  -- 두 장소를 하나로 묶으면 없어지는 쪽이 남는 쪽을 가리킨다 — 예전 id 로 들어온 참조가 깨지지 않게
  merged_into      bigint REFERENCES place(id),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE place IS '묶인 장소 한 곳. 출처 원본은 place_source. 묶기 기준 미정 — PRD place-db 질문 7';

-- 핵심 조회: 지역 · 종류 · 상태로 후보 고르기. 묶여서 사라진 행은 빼고 인덱싱한다.
CREATE INDEX place_pick_idx ON place (region_sigungu, kind, status) WHERE merged_into IS NULL;
CREATE INDEX place_merged_into_idx ON place (merged_into) WHERE merged_into IS NOT NULL;

-- ─── 출처 (장소 ↔ 출처 N:1) ────────────────────────────────────────────────
-- 출처 한 건 = 한 행. place_id 를 바꾸는 것만으로 묶기를 다시 할 수 있다(바꿀 때는 place_change 에 'merge' 를 남긴다).
CREATE TABLE place_source (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id          bigint NOT NULL REFERENCES place(id),
  -- 출처 이름 예: 'tourapi.kor' · 'tourapi.with' · 'localdata.food' · 'sbiz.store' — 목록은 데이터 부서가 정한다
  source            text NOT NULL,
  source_item_id    text NOT NULL,              -- 공사 = contentid · 인허가 = 관리번호 · 상가 = bizesId
  first_seen_on     date NOT NULL DEFAULT CURRENT_DATE,
  last_seen_on      date NOT NULL DEFAULT CURRENT_DATE,  -- 출처에서 마지막으로 확인한 날
  -- 출처가 말한 상태(예: 인허가 영업상태명). 장소 상태는 여러 출처를 보고 정한다
  source_status     text,
  -- 원본 좌표 · 좌표계 — 인허가 = EPSG:5174(food), 공사 = EPSG:4326(mapx=경도 · mapy=위도)
  coord_x           double precision,
  coord_y           double precision,
  coord_srs         text,
  -- 공사 필드(tourism-data 요청). 다른 출처면 NULL
  content_type_id   smallint,                   -- contenttypeid
  cat1              text,
  cat2              text,
  cat3              text,
  modified_at       timestamptz,                -- modifiedtime — 동기화 목록으로 변경분을 고를 때 쓴다
  raw               jsonb NOT NULL,             -- 출처가 준 필드 원본(가공 없이)
  UNIQUE (source, source_item_id),
  CHECK (source NOT LIKE 'tourapi.%' OR content_type_id IS NOT NULL)
);
CREATE INDEX place_source_place_idx ON place_source (place_id);

-- ─── 소개문 — 원문과 가공본을 나눈다 (tourism-data 권고) ─────────────────────
-- 고쳐 쓴 문장을 공사 원문인 것처럼 두지 않는다.
CREATE TABLE place_text (
  place_source_id   bigint PRIMARY KEY REFERENCES place_source(id),
  original          text NOT NULL,              -- overview 원문
  rewritten         text,                       -- 우리 가공본(없으면 NULL)
  rewritten_at      timestamptz
);

-- ─── 이미지 — 장마다 공공누리 유형 ──────────────────────────────────────────
-- 유형을 모르면 3유형(변경 금지)으로 취급한다. 응답 필드 이름은 미확인(tourism-data 보고서).
CREATE TABLE place_image (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_source_id   bigint NOT NULL REFERENCES place_source(id),
  url               text NOT NULL,
  kogl_type         smallint NOT NULL DEFAULT 3 CHECK (kogl_type BETWEEN 1 AND 4),
  kogl_type_known   boolean NOT NULL DEFAULT false,
  UNIQUE (place_source_id, url)
);

-- ─── 무장애 4그룹 (detailWithTour2) ────────────────────────────────────────
-- 그룹 안 필드 29개는 원본 이름 그대로 jsonb — 엔진이 쓰는 필드가 정해지면 컬럼으로 뺀다
CREATE TABLE place_barrier_free (
  place_id          bigint PRIMARY KEY REFERENCES place(id),
  place_source_id   bigint NOT NULL REFERENCES place_source(id),
  physical          jsonb,                      -- 지체(휠체어)
  visual            jsonb,                      -- 시각
  hearing           jsonb,                      -- 청각
  infant            jsonb,                      -- 영유아 가족
  checked_on        date NOT NULL
);

-- ─── 변화 기록 — 지우지 않고 쌓는다 ──────────────────────────────────────────
CREATE TABLE place_change (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id          bigint NOT NULL REFERENCES place(id),
  changed_at        timestamptz NOT NULL DEFAULT now(),
  -- 'status' · 'merge'(출처를 다른 장소로 옮김) · 'name' · 'coord' · 'created' 등
  field             text NOT NULL,
  from_value        text,
  to_value          text,
  evidence          text NOT NULL,              -- 근거 — 출처 · URL · 점검 run
  source            text
);
CREATE INDEX place_change_place_idx ON place_change (place_id, changed_at);
-- 「최근 한 달 새로 생긴 곳 · 없어진 곳」 조회용
CREATE INDEX place_change_recent_idx ON place_change (changed_at, field);

CREATE FUNCTION place_change_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'place_change 는 추가만 된다 (% 금지)', TG_OP;
END $$;
CREATE TRIGGER place_change_no_update_delete
  BEFORE UPDATE OR DELETE ON place_change
  FOR EACH ROW EXECUTE FUNCTION place_change_append_only();

-- ─── 인기 신호 — 한 숫자로 뭉치지 않고 신호를 따로 둔다 ───────────────────────
-- 장소 단위(입장객 수 등) 또는 지역 단위(방문자수 · 검색 추세) — 둘 중 하나
CREATE TABLE place_signal (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  place_id          bigint REFERENCES place(id),
  region_sigungu    text,
  signal            text NOT NULL,              -- 신호 종류 — 미정 (PRD 질문 4)
  value             double precision NOT NULL,
  period_start      date NOT NULL,
  period_end        date NOT NULL,
  source            text NOT NULL,
  collected_on      date NOT NULL DEFAULT CURRENT_DATE,
  CHECK ((place_id IS NULL) <> (region_sigungu IS NULL)),
  CHECK (period_end >= period_start)
);
CREATE INDEX place_signal_place_idx ON place_signal (place_id, signal, period_start) WHERE place_id IS NOT NULL;
CREATE INDEX place_signal_region_idx ON place_signal (region_sigungu, signal, period_start) WHERE region_sigungu IS NOT NULL;

COMMIT;
