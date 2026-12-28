# scripts/place-db — 장소 DB 원장 (NAS · Postgres 17)

> ADR 0004: 수집 · 원장은 NAS. NAS 에 올리기 전까지 실데이터는 이 PC 의 PGlite 파일(`.place-db/`, 커밋 안 함)에 넣는다.
> 운영 Supabase 와 무관하다 — `supabase/migrations/` 에 넣지 않는다.

| 파일 | 무엇 |
|---|---|
| `schema.sql` | v3 — PostGIS · 테이블 10 · 뷰 `place_candidate`(엔진이 읽는 모양, `geog` 포함) · 변화 기록 추가 전용 트리거 · 좌표 변환 함수 `source_point_wgs84`. 설계 이유 = `departments/engineering/reports/2026-12-16-place-db-사전준비.md` (v1 · v2 · v3 절) |
| `docker-compose.yml` · `env.example` | NAS 컨테이너 안 — `postgis/postgis:17-3.7`, 포트 15432(LAN IP 에만) |
| `db.mjs` | 접속 — NAS Postgres 로 옮길 때 여기만 바꾼다 |
| `food-sources.mjs` · `sync.mjs` · `load-food.mjs` | 동작구 실데이터 — 출처 파일 읽기와 업종 규칙 · 맞추기와 상태 규칙과 멈춤 기준 · 실행 |
| `export-service.mjs` | 원장 → 서비스가 읽는 표 `wk_food_places`(마이그레이션 `018`). 기본은 미리보기. 실행 순서 = `docs/runbooks/food-places-publish.md` |
| `fake-data.mjs` · `load-fake.mjs` | 외부 호출 없는 가짜 데이터 생성 · PGlite 적재 · 크기 측정 |

## 로컬에서 시험 적재

```bash
node scripts/place-db/load-fake.mjs 10000     # 장소 1만 · 크기 표 · 핵심 조회 · 반경 조회 계획 출력
```

PGlite(devDependency)는 PostgreSQL 19 wasm 이다 — NAS 의 17 과 버전이 다르다. 스키마는 17 기능만 쓴다.
PostGIS 는 `@electric-sql/pglite-postgis`(devDependency, **실험판**)로 올린다 — PostGIS 3.7.0 · PROJ 9.7.0. NAS 이미지의 PROJ 버전은 미확인이라 좌표 변환 결과가 조금 다를 수 있다.

## 동작구 실데이터

```bash
node scripts/place-db/load-food.mjs .place-db/raw/seoul_202609.csv 2026-09-30 .place-db/raw .place-db/main --sample
```

첫 적재와 재점검이 같은 명령이다. 멈추면 종료 코드가 2이고 장소는 그대로다. 결과와 기준 = `departments/engineering/reports/2026-12-28-동작구-적재.md`.
원본은 로그인 없이 받아 `.place-db/raw/` 에 둔다. 한 번에 하나씩 받는다(동시에 부르면 오류 페이지가 온다).

| 파일 이름 | 받는 곳 |
|---|---|
| `seoul_YYYYMM.csv` | [상가정보 15083033](https://www.data.go.kr/data/15083033/fileData.do) → 압축 안의 서울 파일. 기준일은 파일 이름의 달 말일 |
| `license_general.csv` · `license_rest.csv` · `license_bakery.csv` | 서울 열린데이터광장 `OA-18671` · `OA-18696` · `OA-18421` 의 CSV |
| `license_instant.csv`(대조만) · `license_model.csv`(주된음식) | `OA-18446` · `OA-10602` 의 CSV |

🔴 원본과 DB 파일은 커밋하지 않는다 — 공개 레포다.

## NAS 에 올리는 순서 (박재오)

0. 🔴 NAS 의 CPU 종류를 확인한다 — `postgis/postgis` 이미지는 **amd64 만** 지원한다고 적혀 있다(arm64 미기재, 2026-12-16 확인). 제어판 → 정보 센터 → CPU. arm 이면 이 이미지를 쓰지 않고 개발에 알린다.
1. NAS 에 폴더를 만든다 — 예: `/volume1/docker/place-db/` (웹 스택 `/volume1/docker/webpage/` 와 분리).
2. 이 폴더의 `docker-compose.yml` · `schema.sql` · `env.example` 세 파일을 거기에 복사한다.
3. `env.example` 을 `.env` 로 복사해 `POSTGRES_PASSWORD`(긴 무작위 값) · `PLACE_DB_BIND_IP`(NAS 의 LAN IP)를 채운다.
4. 포트 15432 가 다른 컨테이너와 겹치지 않는지 본다(루트 워크스페이스 `CLAUDE.md` 「NAS 인프라」 표에는 없다).
5. 🔴 공유기 포트포워딩에 15432 를 **추가하지 않는다**. Synology 방화벽을 쓰면 15432 는 LAN 대역만 허용한다.
6. `docker compose up -d` (또는 Container Manager → 프로젝트 → 이 폴더). 첫 기동 때 `schema.sql` 이 한 번 실행된다.
7. 확인: `docker exec place-db psql -U place -d place -c '\dt'` → 테이블 10개(`source_catalog` · `place` · `place_source` · `source_scan` · `place_text` · `place_image` · `place_barrier_free` · `place_attribute` · `place_change` · `place_signal`, 여기에 PostGIS 의 `spatial_ref_sys`) · `\dv` → 뷰 `place_candidate` · `SELECT postgis_full_version();` → PostGIS 3.7.
8. 백업: `docker exec place-db pg_dump -U place -Fc place > place-$(date +%F).dump` — 주기는 수집을 시작할 때 정한다.

스키마를 고친 뒤에는 `./data` 가 이미 있으면 `schema.sql` 이 다시 돌지 않는다. 수집 전이면 `./data` 를 지우고 다시 올린다. 수집 뒤에는 변경용 SQL 을 따로 만든다(그때 마이그레이션 방식을 정한다).

## 크기 재기 (NAS 에서)

```sql
SELECT relname, n_live_tup, pg_size_pretty(pg_total_relation_size(relid)) FROM pg_stat_user_tables ORDER BY 3 DESC;
```

## 하지 않는 것

- 인허가 API 로 자동 수집하지 않는다 — 지금은 받은 CSV 만 넣는다.
- Vercel(운영 서비스)이 이 DB 를 직접 읽게 열지 않는다. 서비스는 Supabase 의 사본 `wk_food_places` 를 읽는다.
