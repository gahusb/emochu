-- 018 — 식사 · 카페 추천이 읽는 표 wk_food_places. 장소 DB 원장(place-db)에서 내보낸 사본이다.
-- 이 표를 손으로 고치지 않는다 — scripts/place-db/export-service.mjs 가 통째로 맞춘다. 실행 순서 = docs/runbooks/food-places-publish.md
-- 기존 표 · 뷰 · 함수 · 권한은 건드리지 않는다. 되돌리기 = supabase/rollback/018_food_places.sql
-- SQL Editor 에서 전체를 한 번에 실행한다.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role' AND (rolbypassrls OR rolsuper)) THEN
    RAISE EXCEPTION '018 prerequisite: expected client roles and RLS-bypassing service_role are required';
  END IF;
END $$;

CREATE TABLE public.wk_food_places (
  id                  bigint PRIMARY KEY,        -- 원장 place.id. 코스에는 'db:<id>' 로 남는다
  name                text NOT NULL,
  address             text,
  lat                 double precision,          -- WGS84. 없으면 추천 후보가 아니다
  lng                 double precision,
  region_sigungu      text NOT NULL,             -- 시군구 코드(동작구 11590)
  kind                text NOT NULL,             -- 음식점 · 카페 · 음식 미분류
  spot_role           text CONSTRAINT wk_food_places_role CHECK (spot_role IN ('restaurant', 'cafe')), -- NULL = 업종을 못 가름 · 손님을 받는지 모르는 구내식당, 추천에 쓰지 않는다
  status              text NOT NULL CONSTRAINT wk_food_places_status CHECK (status IN ('영업 중', '폐업', '휴업', '미확인', '후보')),
  last_checked_on     date,                      -- 상태를 마지막으로 확인한 날. 모르면 NULL
  category            text,                      -- 업종 이름(상가 소분류명, 없으면 인허가 업태)
  source_name         text NOT NULL,
  source_attribution  text NOT NULL,             -- 출처 표기 문구
  source_as_of        date NOT NULL,             -- 자료 기준일. 우리가 올린 날이 아니다
  tour_content_id     text,                      -- 공사 contentid. 공사 자료와 묶기 전에는 NULL
  licensed_on         date,                      -- 인허가일. 실제 개업일과 다를 수 있다
  attributes          jsonb NOT NULL DEFAULT '{}'::jsonb
                      CONSTRAINT wk_food_places_attributes CHECK (jsonb_typeof(attributes) = 'object'), -- {"main_dish": {"value", "source", "validFrom", "validTo"}}
  CONSTRAINT wk_food_places_coord_pair CHECK (num_nulls(lat, lng) IN (0, 2)),
  CONSTRAINT wk_food_places_open_checked CHECK (status <> '영업 중' OR last_checked_on IS NOT NULL)
);
COMMENT ON TABLE public.wk_food_places IS '장소 DB 원장에서 내보낸 음식점 · 카페 사본. 서비스롤 전용. 폐업 행도 있다';

-- 넘긴 목록과 똑같아지도록 표 전체를 맞춘다. 한 호출 = 한 트랜잭션이라 읽는 쪽은 옛 내용 아니면 새 내용만 본다.
-- p_apply = false 면 세기만 하고 쓰지 않는다. 막는 이유가 있으면 미리보기는 blocked 로 알리고, 쓰기는 거부한다.
CREATE FUNCTION public.wk_replace_food_places(p_rows jsonb, p_apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  n_before integer; n_after integer; n_added integer; n_removed integer; n_changed integer; n_reused integer;
  reason text; status_changes jsonb; samples jsonb;
BEGIN
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'wk_replace_food_places: 배열이 아니다'; END IF;
  -- 두 사람이 동시에 올리면 뒤에 온 쪽이 기다린다. 읽기는 막지 않는다
  IF p_apply THEN LOCK TABLE public.wk_food_places IN SHARE ROW EXCLUSIVE MODE; END IF;

  SELECT count(*) INTO n_before FROM public.wk_food_places;
  n_after := jsonb_array_length(p_rows);
  SELECT count(*) FILTER (WHERE o.id IS NULL),
         count(*) FILTER (WHERE r.id IS NULL),
         count(*) FILTER (WHERE o.id IS NOT NULL AND r.id IS NOT NULL AND o IS DISTINCT FROM r),
         count(*) FILTER (WHERE o.name <> r.name AND o.address IS DISTINCT FROM r.address)
    INTO n_added, n_removed, n_changed, n_reused
    FROM public.wk_food_places o FULL JOIN jsonb_populate_recordset(NULL::public.wk_food_places, p_rows) r ON r.id = o.id;

  -- 원장은 폐업해도 행을 지우지 않는다. 줄거나 같은 번호가 다른 가게가 되면 원장이 잘못된 것이다
  reason := CASE
    WHEN n_after = 0 THEN '올릴 목록이 비었다'
    WHEN n_before - n_after > n_before * 0.05 THEN format('행 수가 %s → %s 로 줄었다(기준 5%%)', n_before, n_after)
    WHEN n_removed > n_before * 0.05 THEN format('사라지는 행이 %s건이다(기준 5%%)', n_removed)
    WHEN n_reused > n_before * 0.05 THEN format('같은 번호인데 이름과 주소가 모두 다른 행이 %s건이다(기준 5%%) — 원장을 새로 만들었는지 본다', n_reused)
  END;
  IF p_apply AND reason IS NOT NULL THEN RAISE EXCEPTION 'wk_replace_food_places: %', reason; END IF;

  SELECT COALESCE(jsonb_object_agg(k, n), '{}'::jsonb) INTO status_changes FROM (
    SELECT o.status || '→' || r.status AS k, count(*) AS n
    FROM public.wk_food_places o JOIN jsonb_populate_recordset(NULL::public.wk_food_places, p_rows) r ON r.id = o.id
    WHERE o.status <> r.status GROUP BY 1) c;
  SELECT COALESCE(jsonb_agg(s ORDER BY (s->>'id')::bigint), '[]'::jsonb) INTO samples FROM (
    SELECT jsonb_build_object('id', COALESCE(r.id, o.id), 'name', COALESCE(r.name, o.name),
             'before', to_jsonb(o) - 'id' - 'name', 'after', to_jsonb(r) - 'id' - 'name') AS s
    FROM public.wk_food_places o FULL JOIN jsonb_populate_recordset(NULL::public.wk_food_places, p_rows) r ON r.id = o.id
    WHERE o IS DISTINCT FROM r ORDER BY COALESCE(r.id, o.id) LIMIT 20) t;

  IF p_apply THEN
    DELETE FROM public.wk_food_places o
      WHERE NOT EXISTS (SELECT 1 FROM jsonb_populate_recordset(NULL::public.wk_food_places, p_rows) r WHERE r.id = o.id);
    INSERT INTO public.wk_food_places AS t SELECT r.* FROM jsonb_populate_recordset(NULL::public.wk_food_places, p_rows) r
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name, address = EXCLUDED.address, lat = EXCLUDED.lat, lng = EXCLUDED.lng, region_sigungu = EXCLUDED.region_sigungu,
        kind = EXCLUDED.kind, spot_role = EXCLUDED.spot_role, status = EXCLUDED.status, last_checked_on = EXCLUDED.last_checked_on,
        category = EXCLUDED.category, source_name = EXCLUDED.source_name, source_attribution = EXCLUDED.source_attribution,
        source_as_of = EXCLUDED.source_as_of, tour_content_id = EXCLUDED.tour_content_id, licensed_on = EXCLUDED.licensed_on, attributes = EXCLUDED.attributes
      WHERE t.* IS DISTINCT FROM EXCLUDED.*;
  END IF;
  RETURN jsonb_build_object('applied', p_apply, 'before', n_before, 'after', n_after, 'added', n_added, 'removed', n_removed,
    'changed', n_changed, 'blocked', reason, 'statusChanges', status_changes, 'samples', samples);
END $$;

-- 017 과 같은 수준: 익명 · 로그인 사용자는 읽지도 쓰지도 못하고 Next 서버의 service_role 만 쓴다.
ALTER TABLE public.wk_food_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.wk_food_places FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.wk_replace_food_places(jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wk_food_places TO service_role;
GRANT EXECUTE ON FUNCTION public.wk_replace_food_places(jsonb, boolean) TO service_role;

-- 상속받은 권한이 남으면 성공으로 처리하지 않고 전체 롤백한다.
DO $$
DECLARE
  client_role text;
  privilege_name text;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      IF has_table_privilege(client_role, 'public.wk_food_places', privilege_name) THEN
        RAISE EXCEPTION '018 blocked: % retains % on wk_food_places', client_role, privilege_name;
      END IF;
    END LOOP;
    FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] LOOP
      IF has_any_column_privilege(client_role, 'public.wk_food_places', privilege_name) THEN
        RAISE EXCEPTION '018 blocked: % retains column % on wk_food_places', client_role, privilege_name;
      END IF;
    END LOOP;
    IF has_function_privilege(client_role, 'public.wk_replace_food_places(jsonb,boolean)', 'EXECUTE') THEN
      RAISE EXCEPTION '018 blocked: % retains replace function execution', client_role;
    END IF;
  END LOOP;
END $$;
COMMIT;
