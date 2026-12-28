# 지시서 — 장소 DB 스키마 v2: 4개 부서 리뷰 반영 (engineering)

> 매니저 → engineering. 2026-12-16. 리뷰 4건을 매니저가 검증했다(지적한 컬럼 · 부재를 `schema.sql` 원문과 대조 — 전부 사실). 중복을 묶어 아래로 정리했다. 원문 노트:
> `departments/tourism-data/reports/2026-12-16-place-db-스키마-리뷰.md` (`dept/tourism-data/desk` 9c728b1) · `departments/food/reports/2026-12-16-place-db-스키마-리뷰.md` (`dept/food/desk` 667f4ab) · `departments/destination-research/reports/2026-12-16-place-db-스키마-리뷰.md` (`dept/destination-research/desk` c37d55f) · `departments/trip-planning/specs/2026-12-16-place-db-스키마-리뷰.md` (`dept/trip-planning/desk` e5c6514) — `git show <브랜치>:<경로>` 로 읽는다.

## 브랜치
`dept/engineering/place-db-prep` 에 이어서 커밋. 재심사 뒤까지 `main` 에 합치지 않는다(그대로).

## A. 반영할 것 (판단은 engineering — 다르게 하려면 이유를 리포트에)

| # | 무엇 | 낸 부서 |
|---|---|---|
| A1 | **첫 대량 적재 = 「신규」 폭증 막기** — `place_change` 첫 등록을 `created` 가 아니라 `baseline` 으로 구분 + `place_source` 에 출처가 말한 `source_opened_on` · `source_closed_on` | destination-research #2 · food F2 |
| A2 | **role 정본** — 지금 `role` 은 화면 표시값(`lib/course-role.ts`). 엔진은 `SpotRole`(`lib/weekend-types.ts:89` attraction/restaurant/cafe/activity/culture). `kind` 에서 유도하고 칼럼은 빼거나 엔진 값으로. 엔진 코드는 바꾸지 않는다(재심사 동결) | trip-planning #1 · food Q5 |
| A3 | **status 기본값 `후보`** — 공사 데이터로 넣은 곳과 리서치 후보가 구별 안 된다. 기본값 제거 또는 적재 경로별 명시 | destination-research Q1 |
| A4 | **훑은 기록 테이블** — 출처 · 지역 · 날짜 · 받은 건수 · 성공 여부. 「출처에서 사라짐」과 「안 훑음 / 장애」를 가르고 런북 「응답이 비면 멈춤」을 받친다 | food F1 |
| A5 | **`place_signal` 다시 짜기** — 지역 단위에 `region_sido`(또는 `region_level`), 상대값 신호의 묶음(batch)과 절대/상대 구분, 다시 받아 볼 요청 조건 · 단위(`source_ref` 등), 테마는 `topic` 칸(🟡 C2 결정 전이면 칸만 두고 주석) | destination-research #3 · Q2 · food F3 · Q3 |
| A6 | **보도자료는 출처가 아니라 근거** — `source_item_id` 주석에 「보도자료 newsId 를 ID 로 쓰지 않는다 — `raw` · `place_change.evidence` 로」 | destination-research #1 |
| A7 | **묶기 안전장치** — `merged_into <> id` CHECK + 「최종 대상만 가리킨다」 주석 · `place_barrier_free` PK 를 `place_source_id` 로(`place_text` · `place_image` 와 같게) | tourism-data 1-a · 1-b |
| A8 | **이미지 유형 지키기** — `CHECK (kogl_type_known OR kogl_type = 3)` | tourism-data 5-a |
| A9 | **kind 매핑 고정** — 공사 `contenttypeid` 12 · 14 · 15 · 28 · 32 · 38 · 39 → kind, 25(여행코스)는 적재 X(근거 `docs/weekend-app-design.md:81`). 39 의 카페 판정 규칙은 food 가 초안(아래 B) — 그 전엔 주석으로 | tourism-data 10-a |
| A10 | **엔진이 읽는 필드 채우기** — 축제 `event_start` · `event_end` · `playtime_raw` · 동행 편의시설(유모차 · 반려동물 · 키즈 · 주차 · 화장실) · `tel` | trip-planning #2 · #3 |
| A11 | **대표 출처 규칙** — 엔진은 `cat1~3` · `overview` · `tel` · 이미지도 읽는다(place 만 읽는다는 주석은 틀림). 출처가 여럿일 때 어느 값을 쓰나 — 규칙을 정하거나 「미정」 주석 + 주석 정정 | trip-planning #4 |
| A12 | **작은 것** — `status = '영업 중'` 이면 `last_checked_on` NOT NULL CHECK · 후보 조회에 `lat IS NOT NULL` · 무장애 `physical` ↔ 엔진 `mobility` 이름 맞추기(또는 매핑 주석) · 착한가격업소 같은 ID 없는 지정은 `place_source` 가 아니라 속성 · 인허가 출처 이름 `localdata.food.general` / `localdata.food.rest` 분리 · 가격대 · 대표 메뉴 자리는 trip-planning 확인 전까지 주석 | trip-planning #5 · #6 · food Q1 · Q2 · 결정 7 |

## B. engineering 이 답할 질문 (리포트에 답)
tourism-data 3-b `modifiedtime` 형식 · 시간대(가짜 데이터는 UTC — 공사 값이 KST 면 9시간 어긋남, 근거 없으면 「미확인」) · 4-a `overview` 가 `raw` 에도 들어가나(중복) · 5-b 목록 `firstimage` 가 `detailImage2` 의 유형을 물려받나 · trip-planning Q2 `last_checked_on` 은 무엇이 갱신하나 · Q3 운영시간 확인일을 따로 두나.

## C. 박재오 결정 대기 — 스키마엔 자리만 두고 「미정 — 박재오」 주석
- C1 PostGIS(반경 검색 · EPSG:5174 변환 — trip-planning Q5: 엔진은 지역 조회 + 반경 조회 둘 다 필요)
- C2 테마 단위 신호를 DB 에 두나(destination-research Q3 · food Q3 은 `topic` 칸 제안)
- C3 `미확인` 장소를 계획 후보에 넣나(trip-planning Q1 — travel-planner AC-1)

## 3단 조건
- **완료** — A1~A12 반영(안 한 것은 이유) · B 답 · C 자리 · 리포트 갱신(`departments/engineering/reports/` 에 v2 절 또는 새 파일) · 가짜 데이터 적재 다시 돌려 크기 표 갱신 · 커밋(승인 창) + `merge_ready`.
- **금지** — 앞 지시서 그대로(외부 호출 · 운영 Supabase · `supabase/migrations/` · `app/` · `lib/` · NAS · `.env*` · `main` · push X).
- **검증** — 게이트 GREEN(테스트 576 이상, 새 CHECK 마다 테스트 하나씩 권장) · 스키마 적재 출력 · `git diff --stat 1c246ac..HEAD`.

막히면 `--type question` — 매니저 `orca_session_id:fa921c22-b010-4eb1-980d-8b750d851119`.
