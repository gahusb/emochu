# 지시서 — 장소 DB 기능용 UI/UX 변경안 · 로컬 미리보기 (design)

> 매니저 → design. 2026-12-16. 박재오 지시: 「uiux 도 기능에 맞게 변경안 만들어서 로컬에서 확인 가능하도록」. 기능 = ADR 0002 · 0004 · `docs/prds/place-db.md` 의 장소 생애주기(상태 · 확인일 · 신규 · 인기 · 출처). engineering 이 같은 run 에서 스키마를 만들고 있다(`dept/engineering/place-db-prep`).

## 먼저
1. 자리에서 `git merge main` → 브랜치 `dept/design/place-db-ui` 를 판다.
2. 읽을 것: `docs/prds/place-db.md` · `docs/adr/0002-*` · `0004-*` · 내 `departments/design/STRUCTURE.md` 「앞으로 맡을 것」 · 루트 `CLAUDE.md` 의 2026-09-04 단순화(홈은 히어로 랜딩 · 「선택지가 너무 많다」 피드백) · `departments/tourism-data/reports/2026-12-16-공사데이터-저장범위.md`(출처 · 이미지 유형) · `departments/destination-research/sources/README.md` · `departments/food/sources/README.md`(인기 신호의 광고성).

## 다룰 화면 · 상태 (이것만)
1. **코스 결과 정류장 카드** — 상태 표시(`영업 중` + 마지막 확인일 · `미확인` · `휴업`), 「새로 생긴 곳」 · 「요즘 뜨는 곳」 배지. 🔴 「뜬다」는 **근거가 보이게**(무슨 신호 · 기간 · 출처) — PRD 「한 숫자로 뭉치지 않는다」.
2. **장소 상세** — 상태 · 확인일 · 출처(여러 출처면 목록) 블록, 최근 변화 기록 요약, 인기 신호 근거.
3. **저장된 코스 속 장소가 `폐업` · `휴업` 으로 바뀐 경우** — 알림과 장소 교체로 이어지는 흐름.
4. **「새로 생긴 곳 · 요즘 뜨는 곳」을 어디서 보여주나** — 배치 제안. 홈 히어로에 카드를 더 얹지 않는다(9/4 단순화). 후보 2개 이상을 비교하고 추천 하나.
5. **출처 표기** — 공사 외 출처가 섞일 때 표기 방식(공공누리 출처표시 의무 · `출처: ⓒ한국관광공사` 유지).

범위 밖: 여러 날 일정 화면(travel-planner 질문 1 미정) · 로그인 · 실제 API 연결.

## 만드는 방식
- **미리보기 라우트 하나**: `app/(pages)/preview/place-db/page.tsx` — 가짜 데이터로 위 1~5를 한 페이지에서(또는 탭으로) 전 → 후 비교. 🔴 `process.env.NODE_ENV === 'production'` 이면 `notFound()` — 운영 빌드에서 열리지 않게.
- 제안 컴포넌트는 **새 폴더** `app/components/proposals/place-db/` 에. 기존 컴포넌트(`StopCard` · `SpotDetail` 등)는 **고치지 않는다** — 「전」은 기존 컴포넌트를 그대로 렌더해 보여준다.
- 가짜 데이터 타입은 미리보기 폴더 안에 둔다(`lib/weekend-types.ts` 는 engineering 몫이라 X). 필드 이름은 PRD 모델 이름을 쓰고, engineering 스키마 초안과 다르면 메일로 맞추거나 리포트에 차이를 적는다(engineering 주소는 `orca agent list --json`).
- 디자인 토큰 · 프리미티브(`app/globals.css` 토큰 · `app/components/ui/`)를 재사용한다. 새 색 · 폰트를 만들지 않는다.
- `.env` 없이 `npm run dev` 로 열려야 한다(카카오 지도 등 키가 필요한 것은 자리표시 박스로).

## 3단 조건
- **완료** — 미리보기 페이지가 로컬에서 열리고, 1~5가 모바일(390px) · 데스크톱(1280px)에서 깨지지 않으며, 변경안 문서 `departments/design/specs/2026-12-XX-place-db-ui.md`(화면별 결정 · 이유 · 대안 · 남은 질문)가 있고, `dept/design/place-db-ui` 에 커밋(승인 창) + 매니저에게 `merge_ready`. 🔴 이 브랜치는 **재심사가 끝날 때까지 `main` 에 합치지 않는다**.
- **금지** — 기존 컴포넌트 · 페이지 · `app/layout.tsx` · `app/globals.css` · `lib/` · `app/api/` 변경 X · 실제 API · 외부 호출 X · `.env*` X · `main` 커밋 · push X.
- **검증** — 브랜치에서 `node loops/release-green/gate.mjs` GREEN(테스트 570 이상) · 미리보기 페이지 스크린샷 390 · 768 · 1280px(Playwright 가 되면 자동, 아니면 「미확인」) — `departments/design/specs/` 아래에 · 운영 빌드에서 미리보기가 404 인지 확인(`next build && next start` 후 GET) · `git diff --stat main...HEAD`.

## 보고 (merge_ready 메일)
무엇을 바꿨나(경로) · **박재오가 로컬에서 여는 방법**(자리 경로 · 명령 · URL 한 줄씩) · 화면별 핵심 결정 · 스크린샷 경로 · 게이트 출력 요약 · 운영 404 확인 · 안 한 것 · 박재오가 정할 것 · engineering 스키마와 다른 점.
막히면 `--type question` — 매니저 `orca_session_id:fa921c22-b010-4eb1-980d-8b750d851119`.
