# docs — 하네스 문서 목차

> 2026-12-16 도입. 이 레포에서 **「어떻게 일하는가」** 의 목차다. 제품·기술 상세는 루트 `CLAUDE.md`.
> 날짜가 붙은 예전 문서(`docs/2026-*.md`)는 그 시점의 인수인계·검증 기록이다 — 옮기지 않고 그대로 둔다.

## 처음 읽는 순서

1. 루트 `AGENTS.md` — 조직 · 흐름 · 기록 규칙 · 공통 금지 (지금 유효한 제약 포함)
2. 자기 부서 지침서 — `departments/<부서>/AGENTS.md`
3. 맡은 일의 PRD · 관련 ADR — 아래 표에서 **관련된 것만**
4. 이어받는 작업이면 `agents/runs/<작업>/progress.md`

## 부서 — `departments/`

| 부서 | 지침서 | 서브에이전트 |
|---|---|---|
| 중간 관리 매니저 | `departments/manager/AGENTS.md` | — (메인 세션) |
| 개발 | `departments/engineering/AGENTS.md` | `engineering` |
| UI/UX | `departments/design/AGENTS.md` | `design` |
| 한국관광데이터 관리 | `departments/tourism-data/AGENTS.md` | `tourism-data` |
| 맛집 | `departments/food/AGENTS.md` | `food` |
| 여행지 리서치 | `departments/destination-research/AGENTS.md` | `destination-research` |
| 여행 계획 | `departments/trip-planning/AGENTS.md` | `trip-planning` |
| 마케팅 | `departments/marketing/AGENTS.md` | `marketing` |

지침서가 원본이다. `.claude/agents/<부서>.md` 는 지침서를 읽으라고 가리키는 한 단락짜리 — 내용을 거기 복사하지 않는다. (`verifier` 는 Loop 검증용으로 예전부터 있던 것.)

## 결정 — `docs/adr/`

> ①관련된 것만 고른다 ②`superseded` 는 따르지 않는다 ③결정과 다르게 하려면 먼저 묻는다. `proposed` = 에이전트 제안, 박재오 미확정.

| ADR | status | 한 줄 |
|---|---|---|
| `0001-회사형-부서-구조` | accepted | 8개 부서 · 부서 = 지침서 + 경로 소유 · 기록은 ADR/PRD/런북/run |
| `0002-장소는-DB에-쌓고-생애주기를-추적` | accepted | 맛집·여행지를 DB 로 관리 · 폐업/신규/인기를 계속 갱신 · 계획은 이 DB 기반 |
| `0003-재심사-기간-운영-동결` | rejected | 재심사 미등록(12/28)으로 동결 해제 — 따르지 않는다 |
| `0004-장소DB-수집은-NAS-재심사-뒤-시작` | accepted | 장소 DB 수집·원장 = NAS · 수집 시작 조건 풀림(12/28) · 서비스가 읽는 곳 = Supabase 읽기용 표(동작구, 12/28) |

## 요구 — `docs/prds/`

> 만드는 것 하나 = 파일 하나. status = draft · active · done.

| PRD | status | 무엇 |
|---|---|---|
| `travel-planner` | draft | 주말 코스 → 여행 계획 서비스로 확장 |
| `place-db` | draft | 전국 맛집·여행지 장소 DB 와 생애주기 관리 |
| `food-recommend` | active | 맛집 DB 를 관리하고 그 데이터로 식사 자리 추천 · 첫 지역 동작구 |
| `food-map` | active | 장소 DB 의 음식점 · 카페를 지도와 목록으로 보는 탭 `/food` |

## 절차 — `docs/runbooks/` · `loops/`

| 이름 | 담당 | 쓸 때 |
|---|---|---|
| `docs/runbooks/work-intake.md` | 매니저 | 요청을 받아 배정 · run 개설 · 검증 · 보고 · 닫기 |
| `docs/runbooks/orca-departments.md` | 매니저 | Orca 에서 부서 워크트리·에이전트 띄우기 · 일 넘기기 · 결과 합치기 |
| `docs/runbooks/food-places-publish.md` | 개발 · 박재오 | 맛집 표를 운영에 올리기 · 되돌리기 · 배포 전 AI 확인 |
| `docs/runbooks/place-freshness.md` (draft) | 데이터 3부서 | 장소가 없어졌는지 · 새로 생겼는지 · 뜨는지 점검 |
| `loops/tourapi-watch/` | 한국관광데이터 관리 | TourAPI 실호출 감시 · 폐기 예정 경보 |
| `loops/release-green/` | 개발 | test · lint · build 배포 가능 상태 |
| `loops/submission-check/` | 매니저 | 공모전 제출 항목 점검 |

런북 = 사람이 읽고 따르는 절차. Loop = 검사 스크립트가 딸린 반복 감시(각 `PROGRESS.md` 부터 읽는다).

## 실행 기록 — `agents/runs/`

작업 하나 = `agents/runs/YYYY-MM-DD-<슬러그>/`. 형식 `agents/runs/README.md`. 닫은 작업은 `agents/runs/_done/`.
