# 지시서 — 장소 DB 사전 준비: 스키마 초안 · NAS 컨테이너 안 · 가짜 데이터 시험 적재 (engineering)

> 매니저 → engineering. 2026-12-16. 박재오 결정: ADR 0004(수집 · 원장 = NAS, 수집은 재심사 뒤) + 「재심사 중에 준비 작업하자」. 목표 = 재심사가 끝나는 날 바로 수집을 시작할 수 있는 상태.

## 먼저
1. 자리에서 `git merge main` → 브랜치 `dept/engineering/place-db-prep` 를 판다.
2. 읽을 것: `docs/adr/0004-*` · `0002-*` · `0003-*` · `docs/prds/place-db.md` · 내 리포트 `departments/engineering/reports/2026-12-16-place-db-규모추정.md` · 데이터 부서 조사 결과(`departments/tourism-data/reports/2026-12-16-공사데이터-저장범위.md` · `departments/food/sources/README.md` · `departments/destination-research/sources/README.md`) · `departments/trip-planning/HARNESS.md`.

## 만들 것 — 전부 `scripts/place-db/` 와 내 부서 폴더 안

1. **`scripts/place-db/schema.sql`** — PostgreSQL 17. PRD 모델(장소 · 변화 기록 · 인기 신호)을 테이블로. 반드시 담을 것(부서 요청):
   - 출처가 여러 개인 장소 — 장소 ↔ 출처(출처 · 출처 쪽 ID · 처음 본 날 · 마지막 확인일 · 원본 필드) 분리, 묶기(place-db 질문 7)를 나중에 바꿀 수 있게
   - 상태 = PRD 값 그대로(`영업 중` · `폐업` · `휴업` · `미확인` · `후보`)
   - 공사 필드: `contentid` · `contenttypeid` · `cat1~3` · `modifiedtime` (tourism-data)
   - 이미지별 공공누리 유형(모르면 3유형 취급) · `overview` 원문 / 가공본 분리 (tourism-data)
   - 좌표는 WGS84 로 저장 + 원본 좌표계 기록 — 인허가는 EPSG:5174 (food)
   - 계획 엔진이 쓰는 속성: 상태 · 마지막 확인일 · 운영시간 원문 · 정기 휴무 · 역할 분류 · 무장애 4그룹 (trip-planning)
   - 결정되지 않은 것(묶기 기준 · 확인 필요 기준 일수 N 등)은 SQL 주석에 「미정 — PRD 질문 n」으로.
2. **`scripts/place-db/docker-compose.yml` + `README.md`** — NAS 용 Postgres 컨테이너 **안**. 이미지 `postgres:17` · 데이터 볼륨 · 🔴 포트는 LAN 안에서만(인터넷 노출 X) · 비밀번호는 커밋하지 않는 env 파일. README 에 박재오가 NAS 에 올리는 순서. **NAS 접속 · `web-backend` 레포 · 실제 배포는 하지 않는다** — 박재오 몫.
3. **가짜 데이터 시험 적재** — `scripts/place-db/` 아래 생성 · 적재 스크립트. 외부 호출 없이 가짜 장소 N=1만(+ 변화 기록 · 인기 신호를 리포트 가정 비율로)을 로컬 Postgres 에 넣고 테이블별 `pg_total_relation_size` 를 잰다. 로컬 DB 는 PGlite 를 이 브랜치의 devDependency 로 추가해도 된다(박재오 준비 작업 승인 범위). 스키마가 깨끗이 올라가는지 · 핵심 쿼리(지역 · 종류 · 상태로 후보 고르기) 하나가 인덱스를 타는지도 본다.
4. **리포트** `departments/engineering/reports/2026-12-XX-place-db-사전준비.md` — 스키마 결정과 이유 · 측정 크기 vs 규모추정 리포트의 추정(500B · 220B · 150B) · NAS 올리는 순서 · 남은 결정.

## 3단 조건
- **완료** — 위 4개가 `dept/engineering/place-db-prep` 에 커밋(승인 창) + 매니저에게 `merge_ready`. 🔴 이 브랜치는 **재심사가 끝날 때까지 `main` 에 합치지 않는다**(ADR 0003 — 확장은 별도 브랜치까지). 합칠 시점은 박재오가 정한다.
- **금지** — 외부 API(TourAPI 포함) 호출 X · 운영 Supabase X · `supabase/migrations/` X(운영 Supabase 용 폴더라 섞지 않는다) · `app/` · `lib/` 변경 X · NAS 접속 · `web-backend` X · `.env*` X · `main` 커밋 · push X.
- **검증** — 이 브랜치에서 `node loops/release-green/gate.mjs` GREEN(테스트 570 이상 — 생성기 · 적재에 작은 테스트를 붙이면 그만큼 늘어난다) · 스키마 적재 성공 출력 · 크기 측정 출력 원문 · `git diff --stat main...HEAD`.

## 보고 (merge_ready 메일)
무엇을 바꿨나(경로) · 측정 크기 표(추정 대비) · 게이트 출력 요약 · 안 한 것 · 박재오가 정할 것 · 리뷰가 필요한 스키마 결정(데이터 부서 · trip-planning 이 볼 것).
막히면 `--type question` — 매니저 `orca_session_id:fa921c22-b010-4eb1-980d-8b750d851119`.
