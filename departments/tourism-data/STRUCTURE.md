# 한국관광데이터 관리 — 부서 구조서

> 2026-12-16 · `dept/tourism-data/desk` 에서 레포만 보고 썼다(외부 API · 웹 미호출). 확인한 것만 적었다.

## ① 지금 구조 — 이 부서가 보는 영역

**데이터 흐름**: 화면 → `app/api/*/route.ts` → `lib/` 클라이언트 → 공사 OpenAPI 실시간 호출. **장소는 저장하지 않는다**(ADR 0002 맥락). Supabase 에 남는 건 만든 코스뿐.

| 경로 | 무엇 | 비고 |
|---|---|---|
| `lib/tour-api.ts` | KorService2 클라이언트 — 11개 오퍼레이션 export | `fetch` 에 `revalidate: 60`. `PREFERENCE_CAT_MAP` · `PREFERENCE_SUB_CATEGORIES`(취향→cat 코드) |
| `lib/barrier-free-api.ts` | KorWithService2 `detailWithTour2`(무장애) | 상품ID 15101897 |
| `lib/tour-detail-guard.ts` | `detailIntro2` 전용 합치기 · 캐시 · 429 억제 | 루트 `CLAUDE.md` 상세 |
| `lib/festival-data.ts` | 전국 주말 축제 조회 → 좌표 · 기간 대조 | |
| `lib/course-candidates.ts` | 코스 후보 수집(위치 · 지역 기반) | 생성 API · 실측기 공유 |
| `lib/spot-category.ts` | cat2/cat3 → 화면 배지 | 9/21 `A0206` 오매핑 수정 이력 |
| `lib/course-role.ts` | `contentTypeId` → 코스 역할 | |
| `lib/weekend-types.ts` | `CITY_OPTIONS` · `MOOD_OPTIONS` — 지역코드 **하드코딩** | |
| `lib/weekend-ai.ts` | `boostCat3` — 소분류 코드로 점수 | |
| `app/components/nav/SiteFooter.tsx` | 출처 표기 `출처: ⓒ한국관광공사` | 전 페이지 |
| `loops/tourapi-watch/` | `smoke.mjs`(11개 실호출 · 키 마스킹) · `TASK` · `LOOP_INSTRUCTIONS` · `PROGRESS` · `outputs/`(gitignore) | **우리 쓰는 곳.** 마지막 실행 9/21 PASS 11 |
| `loops/submission-check/check.mjs` | 무장애 `barrier-free` 항목 | 매니저 소유 |
| `scripts/probe-barrier-free.mjs` · `scripts/verify-live-festivals.mjs` | 무장애 · 축제 실측 스크립트 | 개발 소유 |
| `tests/tour-api-merge.test.ts` · `tests/tour-preference-codes.test.ts` · `tests/spot-category.test.ts` · `tests/barrier-free-api.test.ts` · `tests/tour-detail-guard.test.ts` | 공식 데이터 관련 테스트 | 개발 소유 |

**레포에서 확인한 사실 두 개 (2026-12-16, grep)**
- `lib/tour-api.ts` 의 `areaCode()` · `categoryCode()` 를 **부르는 곳이 `app/` · `lib/` · `scripts/` · `tests/` 에 없다.** 지역 · 분류 코드는 정적 표(`CITY_OPTIONS` · `PREFERENCE_CAT_MAP` · `boostCat3`)로 쓴다. → 두 **코드조회 기능**이 폐기돼도 런타임은 안 깨진다. 「12개 활용」 신고와 smoke 감시에만 걸린다.
  - 🔴 **정정 2026-12-16**: 운영 호출이 보내는 **요청 파라미터** `areaCode` · `sigunguCode` · `cat1~3` 도 공사 페이지에 「삭제예정」(법정동 · 분류체계 코드로 대체)으로 표시돼 있다 — 이쪽은 런타임 위험이다. `reports/2026-12-16-place-db-v2-공사출처-규칙.md` 맨 위. `TASK.md` 의 「아직 사용 중」 · 「서비스가 곧 깨진다」 표현과 어긋난다(`HARNESS.md` ⑤).
- `loops/tourapi-watch/PROGRESS.md` 「Open Items」 · 「Blockers」 가 9/9 상태(11개 미확인)로 남아 「Last Run 9/21 PASS 11」과 어긋난다.

## ② 앞으로의 방향 — 이 부서가 맡게 될 것

ADR 0002(장소 DB · 생애주기) · PRD `place-db` 기준:
- 장소 DB 의 **공식 출처 몫** — 관광지 · 문화시설 · 레포츠 · 축제 · 숙박 · 음식점(공사 등록분) · 무장애 속성.
- 모든 행의 **출처 · 출처 쪽 ID(`contentId`) · 확인일** 규칙과 필드 정의 → 개발에 넘김.
- `place-freshness` 런북의 공식 데이터 단계 — 사라짐 · 새로 나타남 · 값 바뀜(`modifiedtime`)을 지난 상태와 비교.
- 다른 출처와 묶기의 기준 키 제공(공사 `contentId` · 좌표 · 이름).
- 저장 · 재가공 허용 범위 확인(열린 질문 1 — 담당으로 지정됨).

## ③ 지금과 방향 사이의 빈 곳

- **저장 허용 범위 미확인** — 확인 전엔 적재 설계를 못 한다.
- **비교할 「지난 상태」가 없다** — 장소를 저장하지 않고, smoke 리포트도 `outputs/` gitignore 라 남지 않는다(이 워크트리 `outputs/` 비어 있음). 변화 추적의 기준선이 없다.
- **분류 매핑표가 한 곳에 없다** — 5개 파일에 흩어져 있고 공사 원본 코드표(`categoryCode2` 덤프) 대조 기록이 레포에 없다.
- **채움률 · 신뢰도 지표 없음** — 여행 계획이 물을 「이 속성 몇 % 채워졌나」에 답할 데이터가 없다.
- **smoke 의 환경 실패 / 폐기 신호 분리 미구현** — `PROGRESS.md` 「Needs Human Review」에 남은 과제.

## ④ PRD 열린 질문 중 이 부서 일을 바꾸는 것 (번호만)

- `place-db`: 1 · 2 · 5 · 6 · 7
- `travel-planner`: 3 · 4
