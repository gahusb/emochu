# 개발 부서 구조서 (STRUCTURE)

> 2026-12-16 · `dept/engineering/desk` 기준 레포 실측. 확인한 것만 적는다.

## ① 지금 구조

| 영역 | 경로 | 무엇 |
|---|---|---|
| API | `app/api/` | route 13개 — 코스 생성 `course/route.ts`, 저장 코스 `course/[slug]/` (조회·편집·`alternatives`·`claim`·`keep`·`public`), `course/community/`, `festival/`, `home/`, `my/courses/`, `search/`, `spot/`, `spot/images/` |
| 엔진 | `lib/weekend-ai.ts` (1.5k줄) | 스코어링 · Gemini 호출 · 폴백 코스 · 카카오 링크 · slug |
| 코스 후처리 | `lib/course-*.ts` | 후보 수집(`course-candidates`) · 품질 검사(`course-quality`) · 보완(`course-repair` · `course-budget` · `course-festival`) · 운영시간(`course-hours`, `operating-window`) · 편집(`course-edit`) · 보관(`course-lifecycle`) · 커뮤니티(`course-community`) · 계측(`course-stage-timer`) |
| 외부 API | `lib/tour-api.ts` · `lib/tour-detail-guard.ts` · `lib/barrier-free-api.ts` · `lib/weather-api.ts` · `lib/festival-data.ts` | TourAPI 11 + 무장애 1 · 상세조회 합치기/캐시/429 억제 · 기상청 단기예보 |
| DB 접근 | `lib/supabase/` (`admin` · `server` · `client`) · `lib/usage-limit.ts` · `lib/auth.ts` | 서버는 service_role(`admin`)만. 로그인은 `NEXT_PUBLIC_AUTH_ENABLED` 로 기본 꺼짐 |
| DB 스키마 | `supabase/migrations/` 011~017 | 테이블 `wk_courses` · `wk_usage` · RPC `wk_bump_usage` 뿐. 017 이 anon/authenticated 직접 접근을 막았다 |
| 미들웨어 | `middleware.ts` | 로그인 켜졌을 때만 세션 갱신 |
| 스크립트 | `scripts/` | 운영 실측(`verify-live-course.mjs` · `verify-live-festivals.mjs`) · 매트릭스(`course-matrix.ts`) · 권한 점검(`check-course-access.sql` · `verify-course-access.mjs`) · 화면 폭 검사(`verify-responsive.mjs`) |
| 테스트 | `tests/` (48파일) · `vitest.config.ts` | 기준선 561(9/21, `loops/release-green/PROGRESS.md`). 9/22 커밋 뒤 570 으로 기록됨 — 다음 게이트에서 확정 |
| 게이트 | `loops/release-green/gate.mjs` | `node_modules` 의 vitest · eslint · next 를 직접 실행 |

**코스 생성 흐름** (`app/api/course/route.ts`, 단계 이름 = `lib/course-stage-timer.ts`)

```text
요청 → 사용량 상한(wk_bump_usage) → collect(TourAPI 후보·축제·숙박·날씨·무장애)
     → enrich(detailIntro 운영시간·편의시설) → score(scoreAndRankCandidates)
     → ai(Gemini 3.6 → 3.5 → 2.5, 실패 시 generateFallbackCourse)
     → finalize(finalizeCourse: 원본 대조·보완·시간 예산) → persist(wk_courses)
     → 응답 헤더 x-emochu-timings (mode: 로 실제 생성 방식)
```

장소는 저장하지 않는다 — 요청마다 TourAPI 를 실시간으로 부른다.

## ② 앞으로의 방향 (ADR 0002 · PRD `place-db` · `travel-planner`)

- 장소 DB 스키마 설계 — 장소 · 출처/출처 ID · 상태 · 처음 본 날 · 마지막 확인일 · 변화 기록 · 인기 신호(PRD 「모델 초안」).
- 데이터 부서용 수집 · 점검 스크립트 — `docs/runbooks/place-freshness.md` 를 코드로.
- 엔진의 후보 공급원을 `course-candidates`(TourAPI 실시간)에서 장소 DB 로 바꿀 수 있게 — 폐업·휴업 제외(place-db AC-3).
- 저장 위치 · 행 수 · 비용 추정(place-db 열린 질문 5 — 개발 담당).

## ③ 지금과 방향 사이의 빈 곳

- 장소 테이블 · 변화 기록 · 인기 신호 테이블이 없다.
- `wk_courses` 를 만든 마이그레이션(001~010)이 레포에 없다 — 011 부터 있다. 새 DB(로컬·별도 프로젝트)에서 스키마를 재현할 수 없다.
- 로컬 · 별도 Supabase 실험 환경이 없다(장소 DB 실험은 이 PC 의 PGlite 로 한다 — `scripts/place-db/`).
- 후보 수집이 TourAPI 응답 모양(`SpotItem`)에 묶여 있다 — 다른 출처를 끼울 자리가 없다.
- 수집 · 주기 점검을 돌릴 스케줄 실행처(Vercel Cron 등)가 없다.
- 이 워크트리에 `node_modules` 가 없다 — 게이트 전 `npm install` 필요.

## ④ 이 부서 일을 바꾸는 PRD 열린 질문 (번호만)

- `place-db`: 1 · 2 · 5 · 6 · 7
- `travel-planner`: 1 · 3 · 4 · 5
