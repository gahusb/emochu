# 지시서 — 장소 DB 스키마 v3: PostGIS (engineering)

> 매니저 → engineering. 2026-12-16. **C1 결정(박재오): NAS 원장은 PostGIS 를 쓴다** — 반경 검색 · 인허가 좌표(EPSG:5174) → WGS84 변환. v2(`f1bfed6`) 검증 통과에 이어서.

## 브랜치
`dept/engineering/place-db-prep` 에 이어서 커밋. 재심사 뒤까지 `main` 에 합치지 않는다(그대로).

## 할 것 (방식은 engineering 판단 — 다르게 하면 이유를 리포트에)
1. **컨테이너** — `docker-compose.yml` 이미지를 PostGIS 포함 PG17 이미지로. 태그는 공개 문서로 확인한 값만 쓰고, 확인 못 하면 「미확인」 주석(이미지 pull · 실기동은 하지 않는다 — NAS 실배포는 박재오).
2. **스키마** — `CREATE EXTENSION postgis` · 장소 좌표를 반경 검색에 쓸 공간 칼럼(geometry/geography · 생성 칼럼이냐 저장이냐는 판단) + GiST 인덱스 · `lat`/`lng` 를 남길지 정리 · 「미정 — 박재오(C1)」 주석 걷어내기.
3. **좌표 변환** — `place_source.coord_srs = 'EPSG:5174'` 원본을 WGS84 로 바꾸는 경로(SQL `ST_Transform` 또는 수집기). 🔴 EPSG:5174 는 변환 파라미터(towgs84)에 따라 수백 m 어긋날 수 있다고 알려져 있다 — 정확도를 확인할 근거가 레포에 없으면 「미확인 — 실데이터로 공사 좌표와 대조」로 남긴다.
4. **뷰 `place_candidate`** — 반경 조회에서 공간 인덱스를 타는지. 엔진은 지역 조회 + 반경 조회 둘 다 쓴다(trip-planning Q5).
5. **v2 잔여 2건** — 이름 없는 CHECK 에 이름(`place_source` tourapi content_type_id · `place_signal` 기간 순서 · 필요하면 인라인) · `source_scan.source` → `source_catalog` FK.
6. **시험** — PGlite 가 PostGIS 를 돌릴 수 있는지 먼저 확인한다. 안 되면 무엇으로 시험했는지(또는 못 했는지)를 리포트에 그대로 쓴다 — PostGIS 없는 환경에서 공간 부분을 건너뛴 채 「통과」라고 쓰지 않는다.

## 3단 조건
- **완료** — 1~6 반영(안 한 것은 이유) · 리포트에 v3 절(결정 · 시험 방법 · 반경 조회 계획 · 크기 변화) · 커밋(승인 창) + `merge_ready`.
- **금지** — 외부 API 호출 · 운영 Supabase · `supabase/migrations/` · `app/` · `lib/` · NAS · `.env*` · `main` · push X. (패키지 설치가 필요하면 devDependency 로만, 메일에 이름 · 버전.)
- **검증** — 게이트 GREEN(테스트 594 이상) · 스키마 적재 출력 · 반경 조회 `EXPLAIN` 에 공간 인덱스 · `git diff --stat f1bfed6..HEAD`.

막히면 `--type question` — 매니저 `orca_session_id:fa921c22-b010-4eb1-980d-8b750d851119`.
