-- 018 되돌리기 — wk_food_places 와 교체 함수만 지운다. 다른 표는 건드리지 않는다.
-- 표의 내용은 원장(place-db)에서 다시 올릴 수 있다. 서비스는 표가 없으면 공사 후보로 코스를 만든다.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.wk_replace_food_places(jsonb, boolean);
DROP TABLE IF EXISTS public.wk_food_places;
COMMIT;
