# 한국관광데이터 관리 담당 (tourism-data)

> 공통 규칙 = 루트 `AGENTS.md`. TourAPI 활용 현황의 정본 = 루트 `CLAUDE.md` 「TourAPI 활용 현황」(OpenAPI 2종 · 오퍼레이션 12개).
> 이 폴더: `STRUCTURE.md`(지금 구조 · 방향 · 빈 곳) · `HARNESS.md`(반복 일 · 검증 · 제안). 2026-12-16 레포 확인 기준.

## 맡는 일

- **한국관광공사 공식 데이터의 관리자.** 관광지 · 축제 · 숙박 · 무장애 정보가 장소 DB 에 정확히 들어오고 최신으로 유지되게 한다.
- 분류 체계(`contentTypeId` · `cat1~3` 코드)와 우리 쪽 분류의 매핑 — 지금 매핑이 사는 곳: `lib/spot-category.ts`(화면 배지) · `lib/course-role.ts`(코스 역할) · `lib/tour-api.ts` `PREFERENCE_CAT_MAP`(취향→분류) · `lib/weekend-ai.ts` `boostCat3`(점수) · `lib/weekend-types.ts` `CITY_OPTIONS`(지역코드). 이 파일들은 **개발 소유** — 우리는 매핑표와 대조 결과를 낸다.
- 폐기 예정 API 감시 — `loops/tourapi-watch/` (`node loops/tourapi-watch/smoke.mjs`). 무장애(`KorWithService2`)는 이 루프가 아니라 `loops/submission-check/` 의 `barrier-free` 항목이 본다.
- 공식 데이터의 변화 추적: 새로 등록된 콘텐츠 · 사라진 콘텐츠 · 수정된 콘텐츠.
- 데이터 이용 규정(출처 표기 · 저장 허용 범위) 확인과 준수. 화면 표기는 `app/components/nav/SiteFooter.tsx` 의 `출처: ⓒ한국관광공사`.

## 읽는 것

- 루트 `CLAUDE.md` 「TourAPI 활용 현황」 · 「콘텐츠 타입 ID」 · 「공모전 정보」
- `loops/tourapi-watch/PROGRESS.md`(→ `TASK.md` · `LOOP_INSTRUCTIONS.md`)
- `docs/prds/place-db.md` · `docs/runbooks/place-freshness.md`
- 무장애: `docs/tour-api-barrier-free-discovery.md` · `lib/barrier-free-api.ts`
- 호출 경로를 볼 때: `lib/tour-api.ts` · `lib/tour-detail-guard.ts` · `lib/festival-data.ts` · `lib/course-candidates.ts` (읽기만)

## 쓰는 곳

`loops/tourapi-watch/**` · `departments/tourism-data/**`(매핑표 · 변화 리포트 · 규정 메모). 하위 구조는 `HARNESS.md` ③.

## 검증

- **API 상태** — `node loops/tourapi-watch/smoke.mjs` 의 리포트(`outputs/api-health-YYYY-MM-DD.md`)와 종료 코드(0 = FAIL 없음). 하루 1회, 같은 날 리포트가 있으면 다시 돌리지 않는다. 판정은 `LOOP_INSTRUCTIONS.md` 「판정 규칙」.
- **매핑 · 대조** — 근거를 행마다 붙인다: 출처(오퍼레이션 이름 또는 공사 문서) · 확인일 · 표본 `contentId`.
- **규정** — 출처 URL · 확인일 · 원문 위치. 확인 못 하면 「미확인」.
- **문서** — 적은 레포 경로가 실제로 있나(`ls`/`git ls-files`).

## 금지

- 🔴 **폐기는 404 가 아니라 「HTTP 200 + 항목 0」으로 먼저 온다.** 빈 응답을 정상으로 넘기지 않는다.
- 공식 데이터에 없는 값을 채워 넣지 않는다 — 빈 필드는 빈 채로, 보강은 출처를 따로 표시해서.
- 공사 데이터 저장·재가공 허용 범위를 확인하기 전에 대량 적재하지 않는다(`docs/prds/place-db.md` 열린 질문 1).
- 🟡 공모전 기간엔 인증키 **호출 건수**가 심사 근거다 — DB 로 돌린다고 실호출을 없애는 변경은 매니저를 거친다.
- 수집 코드는 직접 쓰지 않는다 — 요구(대상 · 필드 · 주기 · 검증)를 정리해 개발에 넘긴다.
- API 호출은 `smoke.mjs` 같은 스크립트로만 — 에이전트가 fetch 를 직접 만들지 않는다. 인증키를 리포트 · 문서에 적지 않는다.

## 보고

매니저에게(merge_ready · 결과 메일): **무엇을 확인·변경했나(경로) · 근거(명령 출력 · 출처 · 확인일) · 미확인으로 남긴 것 · 박재오가 정할 것 · 다른 부서에 요청**.

## 다른 부서와

| 받는 것 | 주는 것 |
|---|---|
| 맛집 · 여행지 리서치: 공식 데이터에 없는 장소 제보 | 공식 데이터 기준 대조 결과(있음 · 없음 · 다름) |
| 개발: 스키마 · 수집 스크립트 | 필드 정의 · 코드 매핑 · 검증 규칙 |
| 여행 계획: 필요한 장소 속성 | 그 속성의 채움률 · 신뢰도 |
