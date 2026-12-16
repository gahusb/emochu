# 여행 계획 — 부서 구조서

> 2026-12-16, `dept/trip-planning/desk`(= `0cc35ed`) 레포를 읽고 쓴 것. 실행·외부 호출 없이 코드만 봤다.

## ① 지금 구조 — 코스 한 개가 만들어지는 길

`app/api/course/route.ts`(POST) 가 단계마다 `lib/course-stage-timer.ts` 로 시간을 잰다.

| 단계 | 파일 · 함수 | 이 부서가 보는 점 |
|---|---|---|
| collect | `lib/course-candidates.ts` `collectCandidates` · `collectFestivals` · `collectStays` | 후보 풀 = TourAPI 실시간. 장소를 저장하지 않는다 |
| enrich | `lib/weekend-ai.ts` `enrichWithFacilities` · `lib/tour-detail-guard.ts` | 운영시간 · 휴무 · 편의시설 원문(detailIntro2). 429 면 미확인으로 남음 |
| score | `lib/weekend-ai.ts` `scoreAndRankCandidates` → `diversifyByRole` | 아래 「점수」 |
| ai | `lib/weekend-ai.ts` `buildUserMessage` · `generateCourse` · `lib/course-schema.ts` | 모델 3단 폴백, 실패 시 `generateFallbackCourse`(규칙) |
| finalize | `lib/course-quality.ts` `finalizeCourse` | AI · 규칙 코스가 모두 지나는 마지막 검증 경계 |

**점수**(`scoreAndRankCandidates`): 취향 ×35 · 동행 ×20 · 날씨 ×15 · 거리 ×20 · 계절 ×10 + 편의시설 · 기분 · 사주 오행 보너스 + 휴무 감점 −200. 역할 슬롯 `ROLE_SLOTS`(기간별), 레포츠는 기분이 adventurous · excited 일 때만. 정류장 수 `STOPS_RANGE`: 반나절 3–4 · 하루 5–7 · 여유 4–5 · 1박 7–10.

**finalize 가 하는 일**: contentId 원본 대조 → 중복 제거 → 방문일에 안 열리는 축제 · 정기 휴무 제외/교체 → `course-repair.ts`(긴 구간 · 식사) → `course-festival.ts`(회차) → `course-timing.ts`(겹침) → `course-budget.ts`(시간 예산) → `operating-window.ts` · `course-hours.ts`(운영시간 within/outside/unknown) → `course-composition.ts`(구성) → `weather-coverage.ts`(예보 범위) → 경고 문구. 이동시간은 **직선거리 추정**이다.

**평가 도구**: `scripts/course-matrix.ts`(24조건 = 서울 · 강릉 · 울릉도 × 4기간 × 일반/가족, `MATRIX_VERSION 2026-09-09-v2`) → `scripts/live-course.probe.ts` 가 생성 + `scripts/course-audit.ts` `auditCourse` 로 품질 축 기록 → `.scratch-live-course/report-*.json`(git 밖) → `scripts/summarize-course-matrix.mjs` + `matrix-summary.mjs` 집계. 진입점 `node scripts/verify-live-course.mjs --matrix 1~8 [--rules | --replay <보고서>]`. 오프라인 단위 테스트: `tests/course-matrix.test.ts` · `tests/course-quality.test.ts` 등.

**지난 기준 수치**: 9/9 24조건 — AI 첫 시도 15(성공 3) · 규칙 전용 9 · 운영시간 미확인 95/127(`docs/2026-09-09-24조건-검증-개발결과.md`). 9/22 운영 8회 — 폴백 1/8 · 평균 28.7초(루트 `CLAUDE.md`).

## ② 방향 (ADR 0001 · 0002 · PRD) 에서 맡게 될 것

- 장소 DB(`place-db`) 를 후보 풀로 쓸 때의 **후보 자격 규칙** — 상태 `영업 중` 만, `미확인` · 오래된 확인일은 어떻게 보이나(PRD travel-planner AC-1 · AC-2 초안).
- 「새로 생긴 곳 · 뜨는 곳」을 점수에 얼마나, 사용자 조건을 덮지 않게 넣나 — 명세.
- 1박 이상 일정이면: 날짜별 배분 · 숙박 위치 · 하루 이동 상한 규칙.
- 평가셋을 DB 기반 엔진에도 그대로 돌릴 수 있게 유지(전후 비교의 기준선).

## ③ 빈 곳 (지금 ↔ 방향)

1. **품질 기준이 문서로 없다.** 기준이 코드(`finalizeCourse` · 검사들)와 9월 검증 문서에 흩어져 있고, 「합격 = 몇 / 24」 같은 숫자 기준이 없다.
2. **점수 덮어쓰기 검사가 없다.** 「부가 점수가 사용자 조건을 덮지 않는다」를 확인하는 평가 항목이 `auditCourse` 에 없다(오행 상한 5점은 `CLAUDE.md` 기록, 실측 비교는 없음).
3. **평가셋이 당일 위주 · 3지역.** 1박은 2조건 묶음뿐, 수도권 외곽 · 남부 지역 · 비 오는 날 조건이 없다. 9/9 이후 24조건 전체 재측정이 없다.
4. **장소 상태 축이 없다.** 지금 `openStatus` · `hoursStatus` 는 요일 · 시간 판정이지 폐업 여부가 아니다 — DB 의 상태 · 확인일을 받을 자리가 엔진 · 평가 모두 없다.
5. **이동 수단.** 직선거리 × 3분 추정뿐 — 대중교통 · 자가용 구분 기준이 없다.

## ④ 이 부서 일을 바꾸는 PRD 열린 질문 (번호만)

- `travel-planner`: 1(기간) · 3(첫 지역) · 4(공모전과의 관계)
- `place-db`: 2(공모전 호출 건수) · 3(폐업 · 신규를 무엇으로 아나) · 4(「뜬다」의 신호) · 6(갱신 주기)
