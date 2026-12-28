# 지시서 — 장소 DB 스키마 초안 리뷰 (tourism-data · food · destination-research · trip-planning)

> 매니저 → 4개 부서. 2026-12-16. engineering 이 `dept/engineering/place-db-prep`(커밋 `1c246ac`)에 스키마 초안을 냈고 매니저가 검증했다(가짜 장소 1만 곳 적재 재현 · 핵심 조회 인덱스 사용). 이제 **각 부서가 요청한 것이 스키마에 제대로 들어갔는지** 본다.

## 읽는 법 (브랜치를 체크아웃하지 않는다)
같은 레포라 자리에서 바로 읽힌다:
```text
git show dept/engineering/place-db-prep:scripts/place-db/schema.sql
git show dept/engineering/place-db-prep:departments/engineering/reports/2026-12-16-place-db-사전준비.md
```
리포트의 「스키마 결정」 표 번호로 본다.

## 부서별로 볼 것
| 부서 | 결정 번호 | 특히 |
|---|---|---|
| tourism-data | 1 · 3 · 4 · 5 · 10 | 공사 필드 컬럼화 + raw jsonb · `overview` 원문/가공본 · 이미지 공공누리 기본 3 + `kogl_type_known` · `place` ↔ `place_source` 분리와 묶기(`merged_into`) |
| food | 1 · 2 · 6 · 9 · 10 | 인허가 관리번호 · `bizesId` 를 담을 자리 · 장소 상태와 출처 상태 분리 · 원본 좌표계(EPSG:5174) 기록 · 카페 종류 |
| destination-research | 1 · 2 · 9 | 비공식 출처(보도자료 · 지자체 공지)의 출처 쪽 ID 자리 · `후보` 상태 흐름 · 지역 단위 인기 신호 |
| trip-planning | 7 (+ 2) | 엔진용 속성(`status` · `last_checked_on` · `hours_raw` · `closed_days_raw` · `role` · 무장애 4그룹) — 계획 엔진이 후보를 고를 때 빠진 것이 없나 |

## 만들 것
`departments/<부서>/` 안에 리뷰 노트 하나 — 결정 번호마다 `그대로 OK` · `고칠 것(무엇을 왜)` · `질문`. 근거는 내 부서 조사 결과 경로나 PRD 로. 스키마 SQL 을 직접 고치지 않는다(engineering 몫).

## 3단 조건
- **완료** — 리뷰 노트를 `dept/<부서>/desk` 에 커밋(승인 창, 먼저 `git merge main`) + 매니저에게 `merge_ready`.
- **금지** — `scripts/` · 다른 부서 폴더 · `app/` · `lib/` 변경 X · 외부 호출 X · `.env*` X · push X.
- **검증** — 노트가 가리키는 결정 번호 · 컬럼 이름이 schema.sql 에 실제로 있다(`git show … | grep` 결과를 메일에) · `git diff --stat main...HEAD` 가 내 폴더뿐.

## 보고 (merge_ready 메일)
고칠 것 개수와 한 줄씩 · 질문 · 박재오가 정할 것. 막히면 `--type question` — 매니저 `orca_session_id:fa921c22-b010-4eb1-980d-8b750d851119`.
