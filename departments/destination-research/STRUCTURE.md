# 여행지 리서치 — 부서 구조서 (STRUCTURE)

> 2026-12-16 작성. 레포를 읽어 확인한 것만 적는다. 지침 = `AGENTS.md` · 하네스 = `HARNESS.md`.

## ① 지금 — 이 부서가 보는 레포 영역

**장소는 저장되지 않는다.** 요청마다 TourAPI 를 부르고, Supabase 에는 코스(`wk_courses`)와 사용량만 있다(`supabase/migrations/011~017`, 장소 테이블 없음). 그래서 「공식 데이터 밖의 여행지」가 들어갈 자리가 **코드에도 DB 에도 아직 없다.**

여행지가 계획에 들어오는 길 (읽기만):

| 단계 | 경로 | 이 부서에 걸리는 점 |
|---|---|---|
| 목적지 고르기 | `lib/weekend-types.ts` `CITY_OPTIONS`(12개 도시 · 대표 좌표 · areaCode) · `MOOD_OPTIONS`(산·바다·계곡·도심·시골 → 손으로 고른 areaCode) | 도시 목록과 「분위기 → 지역」 매핑이 근거 없이 하드코딩. 강릉·속초는 areaCode 32 를 같이 쓴다 |
| 후보 수집 | `lib/course-candidates.ts` `collectCandidates` — `locationBasedList2`(반경 15~50km) · `areaBasedList2`(인기순 `arrange: 'P'`) · 타입 12·14·28·39 | 후보는 **공사 데이터뿐**. 「뜨는 곳」 = 공사 인기순 외에 신호 없음 |
| 축제 | `lib/festival-data.ts` · `lib/course-candidates.ts` `collectFestivals` | 시즌 신호는 공사 축제 데이터가 유일 |
| 이동 시간 | `lib/course-timing.ts:11` `travelMinutes` = 직선거리(km) × 3분, 최소 10분 | 지역 간 이동 지식이 없다 — 직선거리 근사 |
| 분류 표시 | `lib/spot-category.ts` · `lib/course-role.ts` | 공사 `cat2·cat3` 기준 |
| 공사 API 클라이언트 | `lib/tour-api.ts` | 관광데이터 부서 · 개발 몫. 여기서는 읽기만 |

부서 폴더: `departments/destination-research/` — `AGENTS.md` · `STRUCTURE.md` · `HARNESS.md` 뿐. 쌓인 후보 · 리포트 없음.

## ② 방향 — 이 부서가 맡게 될 것 (ADR 0001 · 0002 · PRD)

- `docs/prds/place-db.md` 상태 `후보` 를 채우는 공급원 — 새로 생긴 곳 · 없어진 곳 · 뜨는 곳(음식점 제외).
- 「인기 신호」 중 여행지 쪽 신호 정의와 수집 근거(PRD 모델 「인기 신호」).
- 여행 단위 지식: 지역 묶음 · 지역 간 이동 · 계절 적기 → `trip-planning` 에 넘긴다.
- `docs/runbooks/place-freshness.md` 2단계의 「그 밖 = 여행지 리서치」 출처.

## ③ 빈 곳 — 지금과 방향 사이

1. **소스가 하나도 정해지지 않았다** — 약관 · 주기 · 비용 · 정확도 조사 0건(PRD 열린 질문 3 · 4).
2. **후보를 둘 자리가 없다** — 장소 DB 미정(ADR 0003 로 운영 DB 적용 X). 당분간 부서 폴더 문서가 유일한 저장소.
3. **공식 데이터 대조 방법이 없다** — 후보가 공사 데이터에 이미 있는지 확인하는 절차가 관광데이터 부서와 정해지지 않았다.
4. **비공식 출처의 「출처 쪽 ID」** — PRD 는 모든 행에 출처 쪽 ID 를 요구하지만, 기사 · 지자체 공지에는 ID 가 없다.
5. **이동 · 묶음 지식의 받는 쪽이 없다** — 엔진은 직선거리 × 3분만 쓴다. 지식을 넘겨도 쓸 자리는 개발이 만들어야 한다(재심사 뒤).
6. **도시 · 분위기 목록의 근거** — `CITY_OPTIONS` · `MOOD_OPTIONS` 을 왜 그렇게 골랐는지 기록이 없다.

## ④ PRD 열린 질문 중 이 부서 일을 바꾸는 것 (번호만)

- `docs/prds/place-db.md` — 1 · 3 · 4 · 6 · 7
- `docs/prds/travel-planner.md` — 1 · 3 · 4
