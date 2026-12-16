# 맛집 부서 구조서 (food) — STRUCTURE

> 2026-12-16 레포 실측(`dept/food/desk`, 기준 커밋 `0cc35ed`). 코드를 읽고 확인한 것만 적는다. 실호출·운영 DB 는 보지 않았다.

## ① 지금 — 음식점·카페 데이터가 레포에서 흐르는 길

장소는 **저장하지 않는다.** 요청이 올 때마다 TourAPI 음식점(`contentTypeId 39`)을 실시간으로 부르고, Supabase 에는 코스(`wk_courses`)와 사용량(`wk_usage`)만 있다(`supabase/migrations/`).

| 단계 | 경로 | 하는 일 |
|---|---|---|
| 수집 | `lib/course-candidates.ts` | `locationBasedList2`(반경은 일정 길이에 따라 15~50km, 20건, 거리순) · `areaBasedList2`(30건, `arrange: 'P'`) · 기분별 수집(음식점 15건). 39는 12·14·28과 라운드로빈으로 섞는다 |
| 보강 | `lib/weekend-ai.ts` (enrich) · `lib/tour-detail-guard.ts` | `detailIntro2` 에서 `opentimefood`→`usetime`(120자) · `restdatefood`→`closedWeekdays` · `infocenterfood`→`tel` · `kidsfacility`·`parkingfood`→편의시설. 목록 API 의 `tel` 은 비어서 온다(코드 주석, 2026-08-31 실측) |
| 역할 판정 (엔진) | `lib/weekend-ai.ts` `classifySpotRole` | `cat3 === 'A05020900'`(카페·전통찻집) 이거나 제목에 카페·커피·디저트·베이커리가 있으면 `cafe`, 아니면 `restaurant` → `CourseStop.role` |
| 역할 판정 (화면) | `lib/course-role.ts` `getRole` | `role` 을 보지 않고 제목·설명의 카페·커피·coffee 키워드로 다시 판정한다(`StopCard` · `CourseMapPane` 이 쓴다) |
| 식사 배치·보완 | `lib/course-repair.ts` `repairMeals` · `lib/operating-window.ts` · `lib/course-hours-summary.ts` | 점심·저녁 누락을 수집해 둔 실제 음식점으로 메운다. 운영시간 원문을 보수적으로 해석하고, 해석하지 못하면 `unknown` |
| 상세 표시 | `app/api/spot/route.ts` | 영업시간 · 쉬는날 · 대표메뉴(`firstmenu`) · 취급메뉴(`treatmenu`) · 주차 · 예약 · 키즈시설 라벨 |
| 실측 도구 | `scripts/verify-live-course.mjs` | 명시적으로 요청할 때만 돌린다(AI·외부 호출) |

식사 배치의 맥락은 `docs/2026-09-09-식사-동선-보완-결과.md` 에 있다.

## ② 방향 — ADR 0002 · PRD `place-db` · `travel-planner` 에서 맡게 될 것

- 장소 DB 의 음식점·카페 행: 출처 · 출처 쪽 ID · 상태(`영업 중`·`폐업`·`휴업`·`미확인`·`후보`) · 처음 본 날 · 마지막 확인일
- 변화 기록 — 폐업 · 신규 · 이전
- 인기 신호 — 종류 · 값 · 기간 · 출처(하나의 숫자로 뭉치지 않는다)
- 식사 자리 속성 — 영업시간 · 휴무 · 가격대 · 대표 메뉴 · 동반 적합성
- 계획 엔진이 `폐업` · `휴업` 을 후보에서 빼는 데 쓸 근거(`place-db` AC-3)

## ③ 빈 곳 — 지금과 방향 사이

| 방향에서 필요한 것 | 지금 레포 |
|---|---|
| 폐업 · 신규 판단 | 없음. 매번 실시간 조회라 「지난번과 비교」할 기록이 없다 |
| 처음 본 날 · 마지막 확인일 | 없음 |
| 인기 신호 | `arrange: 'P'`(공사 인기순) 정렬뿐. 그 기준은 🟡 미확인 |
| 가격대 | 코드에서 쓰는 필드 없음 |
| 대표 메뉴 | 상세 화면에만 보이고 점수·배치에는 쓰지 않는다 |
| 동반 적합성 | `kidsfacility` · `parkingfood` 원문이 있는지만 본다 |
| 공식 데이터 밖 음식점 | 없음. 소스가 하나도 확인되지 않았다(`place-db` 열린 질문 3) |
| 카페 판정 | 엔진과 화면이 다른 규칙을 쓴다(① 참조). 화면에서 「맛집」으로 보일 수 있다 — 🟡 실제 사례는 미확인 |
| 장소 DB 쓰기 경로 | 없음(PRD 가 아직 정하지 않았다) |

## ④ 이 부서 일을 바꾸는 PRD 열린 질문 (번호만)

- `docs/prds/place-db.md` — 1 · 3 · 4 · 6 · 7
- `docs/prds/travel-planner.md` — 1 · 3
