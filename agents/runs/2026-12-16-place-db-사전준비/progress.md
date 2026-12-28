# 장소 DB 사전 준비 (재심사 중) — progress

상태: 🟡 진행 중 (2026-12-16 시작) · 담당: 매니저 · 근거: ADR 0004 + 박재오 「재심사 중에 준비 작업하자」(2026-12-16)

## 3단 조건

- **완료** — 재심사가 끝나는 날 수집을 바로 시작할 수 있다: 스키마 초안이 부서 리뷰를 거쳐 확정 가능한 상태 · NAS 컨테이너 안과 올리는 순서 · 가짜 데이터로 적재 · 크기 실측.
- **금지** — 외부 호출(TourAPI 포함) 0 · 운영 Supabase · `supabase/migrations/` · `app/` · `lib/` 변경 X · NAS 실배포는 박재오 · 브랜치는 재심사 뒤까지 `main` 에 합치지 않는다(ADR 0003).
- **검증** — 브랜치 게이트 GREEN · 스키마 적재 출력 · 크기 실측 vs 추정 · 부서 리뷰 기록.

## 단계

- [x] (manager) run 개설 · engineering dispatch (`brief-engineering.md`)
- [x] (engineering) `dept/engineering/place-db-prep` — `scripts/place-db/` 스키마 · NAS compose 안 · 가짜 데이터 적재 · 리포트 → merge_ready `1c246ac`, **매니저 검증 통과**: diff 10파일(+615), `app/` `lib/` `supabase/` 변경 0 · `package.json` 은 devDependency `@electric-sql/pglite ^0.6.3` 한 줄 · compose 포트 `${PLACE_DB_BIND_IP:?}:15432` (LAN IP 필수 · 0.0.0.0 금지 주석) · 비밀번호는 커밋 안 되는 `.env` · 스크립트에 외부 호출 없음(URL 은 가짜 데이터 문자열) · **매니저가 engineering 자리에서 `load-fake.mjs` 를 직접 돌려 재현**: 스키마 OK · 1만 곳 2.7초 · 행당 place 344B / change 183B / signal 203B · 핵심 조회 `Bitmap Index Scan on place_pick_idx`. 게이트 GREEN 576(engineering 보고). **`main` 합치기는 재심사 뒤**
  - 실측 vs 추정: N=10만 세 테이블 ≈ 480MB(추정 388) · 일곱 테이블 ≈ 674MB · 26만 ≈ 1.75GB · 63% 가 인기 신호 · 한계: PGlite = PG 19 wasm(NAS 는 17)
  - 박재오 → PostGIS 사용(반경 검색 · EPSG:5174 변환 — `postgis/postgis:17`) · NAS 경로 `/volume1/docker/place-db/` · 포트 15432 · 백업 주기 · 합칠 시점(재심사 뒤)
- [x] (tourism-data · food · destination-research · trip-planning) 스키마 리뷰 — 4건 모두 매니저 검증 통과(부서 폴더 밖 변경 0 · 지적한 컬럼 · 부재를 `schema.sql` 원문과 대조해 전부 사실): tourism-data `9c728b1` · food `667f4ab` · destination-research `c37d55f` · trip-planning `e5c6514`. 고칠 것 합계 16(중복 묶어 12) · 질문 17
  - 부수: destination-research 「입장객 → 방문객수」 · food 카카오 20호 표현 — 지난 검증 지적 반영
- [x] (engineering) 스키마 v2 — `brief-schema-v2.md` (A1~A12 반영 · B 질문 답 · C 자리) → merge_ready `f1bfed6`, **매니저 검증 통과**: `1c246ac..f1bfed6` 6파일(+473 −90) 전부 `scripts/place-db/` · `tests/place-db.test.ts` · engineering 리포트 — `app/` `lib/` `supabase/` 0 · `schema.sql` 원문에서 A1~A12 전부 확인(다르게 한 2곳 A2 = 칼럼 대신 뷰 `place_candidate.spot_role`, A10 `tel` = place 칼럼 — 이유 타당) · 뷰의 kind → SpotRole 대응이 `lib/weekend-ai.ts:523` `classifySpotRole` 과 같음(38 쇼핑 → attraction 포함) · `facilities` 키 5개가 `CompanionFacilities`(`lib/weekend-ai.ts:36`)와 같음 · **매니저가 engineering 자리에서 `load-fake.mjs` 재실행**: 스키마 OK · 1만 곳 3.7초 · 행당 place 404B / change 189B / signal 283B · 합계 88,760KB · `Bitmap Index Scan on place_pick_idx`(뷰 경유) · `vitest tests/place-db.test.ts` 24/24 · 게이트 GREEN 594(`green-2026-12-16-2203.md` 파일 확인)
  - **C2 결정(박재오 12/16): 테마 신호 = `place_signal.topic` 칸** → 반영 확인(CHECK `place_signal_subject` = 장소 / 지역 하나 / 지역+테마 / 테마만). design 요청 (1) `source_catalog` FK · (3) `scope` 생성 칼럼 반영, (2) 변화율은 조회 → 리포트 「API 설계 때 할 일」
  - 확장: N=10만 1년 ≈ 909MB(v1 674) · 26만 ≈ 2.36GB · 66% 인기 신호
  - 잔여(막지 않음): 「CHECK 모두 이름」은 일부 아님(`source NOT LIKE 'tourapi.%' …` · `period_end >= period_start` · 칼럼 인라인 CHECK 무명) · `source_scan.source` 는 `source_catalog` FK 없음 · PGlite = PG 19(NAS 17) 그대로
  - C1(PostGIS) · C3(미확인 후보) 미정 — 주석 자리만
- [x] (engineering) 스키마 v3 — **C1 결정(박재오 12/16): PostGIS 사용** → `brief-schema-v3-postgis.md` 발송(`msg_5309abdc3d62`): compose 이미지 · `CREATE EXTENSION postgis` · 공간 칼럼 + GiST · EPSG:5174 변환 경로(정확도 미확인이면 그대로 표기) · v2 잔여 2건 · PGlite PostGIS 가능 여부. PRD place-db 질문 5 에 기록
  - ✅ engineering `6dc3fd6` **매니저 검증 통과**: `f1bfed6..6dc3fd6` 9파일(+254 −43) — `scripts/place-db/` · `tests/place-db.test.ts` · 리포트 · `package.json` devDependency `@electric-sql/pglite-postgis ^0.3.3`(EXPERIMENTAL) 한 줄 — `app/` `lib/` `supabase/` 0 · compose `postgis/postgis:17-3.7` · `CREATE EXTENSION postgis` · `place.geog geography(Point,4326)` = lat/lng 생성 칼럼 · GiST `place_geog_idx` · `place_coord_pair` · `source_point_wgs84()` · `coord_srs` 형식 CHECK · 출처 FK 다섯 칸(`place_source` + 네 칸) · 이름 없는 CHECK 0(grep) · **매니저가 engineering 자리에서 `load-fake.mjs 10000 1` 재실행**: 스키마 OK · 4.2초 · 반경 조회 20km 3곳 `Bitmap Index Scan on place_geog_idx` · 지역 조회 `place_pick_idx` 그대로 · `vitest tests/place-db.test.ts` 34/34 · 게이트 리포트 `green-2026-12-16-2217.md` GREEN(604, engineering 보고)
    - 🔴 5174 변환 정확도 미확인 — PROJ 기본 vs `+towgs84=0` 308.3m 차이. 재심사 뒤 공사 ∩ 인허가 음식점 좌표 대조 전까지 인허가 좌표로 묶기 · 반경 후보 X
    - NAS CPU: 이미지 공개 문서상 amd64 만 → 워크스페이스 루트 `CLAUDE.md` 「NAS Celeron J4025」(x86-64) 기록상 맞음. 박재오 확인(기록이 현재 NAS 인지)
    - 크기: place 404 → 504B · 10만 곳 1년 ≈ 919MB · 26만 ≈ 2.39GB · `spatial_ref_sys` ≈ 7MB 고정 · PGlite PostGIS PROJ 9.7.0, NAS 이미지 PROJ 미확인
    - 데이터랩 월 합계 찬성(조건: 「일별 순방문자 합」 ≠ 그달 순방문자 → 화면 표현 design 에 · 합친 날 수 `source_ref.days` · 주말 합계 signal 필요 여부 trip-planning · destination-research) — 다음 배정에 모음
- [ ] (tourism-data · food · destination-research · trip-planning) v2 후속 — `brief-followup.md` 발송(tourism-data `msg_9842c6e6504a` · food `msg_ea2d541502c4` · destination-research `msg_9e780c03f613` · trip-planning `msg_ed52fb7ef163`): 카페 · 업종 판정 규칙 · `source_catalog` 출처 행 · 테마 이름 · 신호 종류·단위 · `last_checked_on` 갱신 규칙(「공사 목록 재등장 = 영업 중 확인?」 포함) · 가격대 · 대표 메뉴 · 동반 적합성 사용 여부
  - ✅ trip-planning `90e5adf` **매니저 검증 통과** — `departments/trip-planning/specs/2026-12-16-place-db-v2-엔진-속성.md`: 가격 `price_per_person_won`(표시·합계만, 점수 X) · 대표 메뉴는 지금 안 씀(테마 코스면 `menu_topic`) · `kids_allowed="false"` 만(family 면 제외) · `last_checked_on` N일 초과는 빼지 말고 「확인 필요」(의견). diff 부서 폴더뿐(지난 리뷰 `e5c6514` 포함) · 인용 코드 `weekend-ai.ts:273·280·289-291` · `course-quality.ts:33·93·103·122` · 부서 지침 36·37행 원문 확인
    - 박재오 → 위저드 예산 입력을 둘지 · 테마 코스(「칼국수 · 단풍」)를 위저드에 넣을지
    - 요청 → tourism-data(이용요금 · 대표 메뉴 필드) · food(1인 가격 · 메뉴 원문 · 아동 출입 불가 출처, 테마 목록 = `menu_topic`) 즉시 전달 · engineering(`place_attribute` attr 값 · 재심사 뒤 `estimatedCostWon` 교체 run)은 v3 뒤 모아서
  - ✅ destination-research `9ab6e3a` **매니저 검증 통과** — `departments/destination-research/reports/2026-12-16-place-db-v2-값-규칙.md` + 부서 `AGENTS.md` 두 줄(새 곳은 근거 1개여도 `후보` · 근거 수 칸 · 폐쇄 근거 1개 = `미확인`, 2개 = `폐업`): `source_catalog` 4행(`research.destination` · `kcti.tourstats` · `knto.datalab.visitors` · `korea.kr.press` 근거 전용, 표기 문구는 제안 — 정해진 문구 없음) · 여행 테마 25개(경계 「먹으러 = food」, 지명 · 기분 · 축제 X) · 방문 신호 2종(absolute, 데이터랩은 추세용) · 후보 `last_checked_on` 규칙(링크 재열람 ≠ 확인). 커밋은 2파일(+74 −2) · 부서 폴더뿐 · 인용 경로 6개와 코드 줄(`weekend-types.ts:77·150` · `tour-api.ts:417`) 확인 · 웹 새로 안 엶
    - 박재오 → 「시장」 테마를 food 에 둘지(제안 food) · 오래 확인 못 한 `후보` 를 언제 내리나(PRD 질문 6)
    - 요청 → engineering(`place_signal` · `place_change` · `place_attribute` 의 `source` FK 여부 · 데이터랩 일→월 합계) 즉시 전달(v3 잔여 FK 와 같은 일) · tourism-data(데이터랩 표기 문구) · food(테마 경계 · 시장 · 검색 추세 unit)는 결과 뒤 모아서
  - ✅ tourism-data `2b15abe` **매니저 검증 통과** — `departments/tourism-data/reports/2026-12-16-place-db-v2-공사출처-규칙.md` + `STRUCTURE.md` 정정 1줄. 커밋 2파일(+106 −1) 부서 폴더뿐. 정한 것: 공사 두 행 표시 이름 · URL OK(표기 문구 근거 = 레포 기록뿐) · 「공사 목록 재등장」은 영업 중 확인 X(`last_seen_on` 만) · 첫 적재 `last_checked_on` = 공사 수정일, 없으면 `미확인` · `showflag=0` · 사라짐 → `미확인`(바로 폐업 X) · 요금 `usefee`(14·28) · `usetimefestival`(15) · 메뉴 `firstmenu` · `treatmenu`(39) — `app/api/spot/route.ts:28·40·57·67·68` 확인, 형식 자유 문장(표본 미확인) → 「무료 → 0」만 숫자로
    - 🔴 **운영 위험(지시 밖 발견)**: data.go.kr 15101578(수정일 2026-12-14)에서 요청 파라미터 `areaCode` · `sigunguCode` · `cat1~3` 가 「미사용항목(삭제예정-법정동 시도코드 대체)」 등으로 표시 — 위치기반 · 키워드 · 행사 · 숙박 · 동기화 · 지역기반. 대체 `lDongRegnCd` · `lDongSignguCd` · `lclsSystm1~3`. **숙박정보조회는 `lDongRegnCd` 필수**, `areaCode` 옵션. 삭제 날짜 없음. **매니저가 web-fetch 로 원문 재확인**(문구는 파라미터별 변형). 운영 코드 사용처 확인: `lib/course-candidates.ts:128·130·138~140·146·148`(도시 · 기분 코스의 주 수집 경로 `areaBasedList`) · `:255` `searchStay({ areaCode })`(실패 시 try/catch → 숙박 후보 `[]`) · `app/api/search/route.ts:18`. 마지막 smoke = 9/21(`searchStay2` PASS 233건, smoke 도 `areaCode` 만 보냄) — 12/14 수정 뒤 미확인
    - 별견(매니저): `lib/tour-api.ts:469-470` 운영시간 추출이 `usetimefestival`(행사 **이용요금**)을 `playtime` 보다 먼저 읽는다 — 축제 운영시간 칸에 요금 문구가 들어갈 수 있음(`course-candidates.ts:196` 주석은 이 필드를 시간으로 안 쓴다고 함). 재심사 뒤 engineering 확인 후보
    - 박재오 → smoke 1회 실행 허가 · 삭제예정 파라미터를 재심사 중 어떻게 다룰지 · 첫 확인일 = 공사 수정일(보수) vs 적재일(낙관) · 콘텐츠랩 공지 no=207 을 사람이 열어 삭제 일정 확인할지
    - 요청 → engineering(`source_status` 값 · 갱신 규칙 표 · 법정동 · 신분류 코드 칼럼 여부) · food · destination-research(폐업 확인 표본 ↔ 공사 목록 대조) · trip-planning · engineering(요금 원문 표본으로 숫자 변환 패턴) — 모아서
  - ✅ food `45cca75` **매니저 검증 통과** — `departments/food/specs/2026-12-16-place-db-v2-음식-규칙.md` + `sources/localdata-food-license.md` 1줄. 커밋 2파일(+163 −1) 부서 폴더뿐. 정한 것: 카페 판정(공사 = 엔진 규칙 그대로 · 인허가/상가 = 업태·소분류 이름 · 키워드는 마지막 수단) · 적재 범위(일반·휴게음식점 · 상가 음식 대분류, 편의점형 X) · 출처 우선순위 공사 > 상가 > 인허가 > 키워드 · `source_catalog` 5행(뒤 2행은 `place_attribute` 용) · 테마 업종형 8 + 메뉴형 12 · 신호 `search_trend`(relative) · `new_openings` · `closures`(개소/월) · 상태(폐업 신고 = 하나로 확정, 사라짐 = 두 근거) · `last_checked_on` = 인허가 영업 + 상가 있음 둘 다일 때만 · 1인 가격 출처 없음(착한가격 메뉴 가격 범위 제안) · 아동 출입 불가 출처 없음 · `menu_topic` = 메뉴형 테마만
    - **매니저 web-fetch 재확인**: 76365 「※ 해당데이터는 지방행정인허가개방시스템 폐쇄로 더 이상 갱신이 되지 않습니다.」(경기도 휴게음식점(다방) 연계데이터 페이지, 수정일 2026-04-28 · **후속 서비스 이름 없음**) · `BSN_STATE_NM` · `CLSBIZ_DE` · `SANITTN_BIZCOND_NM` 있음 · 15067631 「상권업종분류 … 개편(837개 -> 247개)」 · 「상가업소번호를 새롭게 생성하여 과거 데이터와 연계 불가」(수정일 2025-08-26) → food 정정 `825319f`(2파일 2줄, 부서 폴더뿐 — 근거 범위 = 경기 다방 한 페이지 · 후속 서비스 미확인) 확인
    - 🟡 **부서 간 어긋남**: 「시장」 — destination-research 는 food 로, food 는 장소 유형(전통시장 · 먹자골목)을 destination-research 로 제안. 매니저/박재오 정리 필요
    - 박재오 → 주점 계열 적재 여부(food 제안: 1차 제외) · 「명시적 폐업 신고 = 하나로 확정」(조사 1 은 두 출처 일치)
    - 요청 → engineering(인허가 출력 명세 · 상가 업종코드표 확인 — 활용신청 뒤 · 대량 삭제+생성 멈춤 조건 · `place_attribute.source` FK — v3 에 이미 전달) · tourism-data(공사 39 가격 필드 — 이미 ④에 답) · design(출처 표기 화면 형식) · destination-research(테마 경계)
- [ ] (tourism-data) 다음 조사 후보: `areaCode2` · `categoryCode2` 폐기 뒤 `cat1~3` · `areacode` 응답 유지 여부(외부 확인) — 박재오 배정 시
- [x] (design) `dept/design/place-db-ui` — 장소 상태 · 확인일 · 신규 · 인기(근거) · 폐업 흐름 · 배치 · 출처 표기 변경안 + 로컬 미리보기 `/preview/place-db`(운영 빌드 404) → merge_ready `40e3efc`, **매니저 검증 통과**: 17파일 +817 · 기존 파일 수정·삭제 0 · 범위(`app/(pages)/preview/place-db/` · `app/components/proposals/place-db/` · `departments/design/specs/`) 밖 0 · `page.tsx:15` `if (isProd) notFound()` · 스크린샷 3장 실재, 390px 장을 매니저가 열어 1~5 섹션 확인. design 보고: 게이트 GREEN 570 · 3폭 가로 넘침 0 · 콘솔 오류 0 · `next start` 에서 404 + 본문 누출 0. **로컬: `C:\Users\jaeoh\orca\workspaces\emochu\design` (브랜치 `dept/design/place-db-ui` 체크아웃 상태) → `npm run dev` → `http://localhost:3000/preview/place-db`**. `main` 합치기는 재심사 뒤
  - 남은 위험: 운영 빌드에도 미리보기 JS 청크는 생긴다(링크 없음 · 응답 404) — 합칠 때 빌드 제외 판단
  - 박재오 → 「새로 생긴 곳」 기간(자리표시 60일) · 「요즘 뜨는 곳」 배지 조건 · 지역 신호를 장소 카드에 붙일지 · 배치 A(코스 결과 · 장소 상세 안에서만) 채택 · 카드 사진 `object-cover` 자르기가 공공누리 3유형 「변형」인지(→ tourism-data 가 공사 확인 후보)
  - 요청 → (engineering, v2 이후 API 설계 메모로 전달) 출처 코드별 표시 이름 · 표기 문구 · URL 목록 · 인기 신호의 비교 기준(변화율 · 기준 기간 값) · 지역 신호는 장소 신호와 구분 표시
- [ ] (manager) 검증 — engineering · design
- [ ] (tourism-data · food · destination-research · trip-planning) 스키마 리뷰 — 각자 요청이 반영됐나, 부서 폴더에 리뷰 노트 → engineering 이 반영
- [ ] (박재오) NAS 에 컨테이너 올리기(README 순서) · 브랜치 합칠 시점

## 지금 / 다음

- **지금** — **2026-12-28 재심사 미등록 → 동결 해제**(ADR 0003 rejected). v2 후속 4건 · 스키마 v3 모두 검증 통과. 첫 기능 = 맛집 DB, 첫 지역 = 동작구(박재오) → `agents/runs/2026-12-28-동작구-맛집-DB/` 로 이어진다. 🔴 공사 파라미터 삭제예정 위험은 재심사와 무관하게 남아 있다(smoke 허가 대기).
- **다음** — 첫 기능 결정 → 부서 브랜치 병합(승인 후) → 박재오 결정 반영 → engineering v4 배정(`source_catalog` 11행 시드 · `source_status` 값 · 갱신 규칙 표 · 법정동/신분류 칼럼 · 대량 변화 멈춤 조건 · attr 값) · design(출처 표기 형식) · 「시장」 경계 정리.
