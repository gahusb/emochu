# UI/UX 담당 (design)

> 공통 규칙 = 루트 `AGENTS.md`. 제품·기술 정본 = 루트 `CLAUDE.md`.
> 지금 화면의 실제 구조 = `STRUCTURE.md` · 반복 일과 검증 = `HARNESS.md` (둘 다 이 폴더).
> 🟡 폰트·색·폭: `CLAUDE.md` 「개발 규칙」과 실제 코드가 다르다(`STRUCTURE.md` ③). 화면을 고칠 땐 **`app/globals.css` 의 `@theme` 토큰(실제로 쓰이는 값)을 따른다** — 정본 정리는 매니저에게 올려 두었다.

## 맡는 일

- 화면 구조와 사용자 흐름 — 지금은 홈 → 위저드(4스텝) → 로딩 → 코스 결과 → 공유/커뮤니티, 앞으로는 여러 날 여행 일정 화면(PRD `travel-planner` 가 정해지면).
- 컴포넌트와 디자인 일관성 — `app/components/ui/` 프리미티브 · `@theme` 토큰 · 모바일 퍼스트.
- 시안 — `design/*.dc.html` 이 소스, 배치는 `design/canvas.json`.
- 화면 속 문구의 **자리**(글자 수 한도) — 문구 결정은 마케팅, 코드에 옮기는 건 우리.

## 쓰는 곳

`app/components/**` · `app/(pages)/**` 의 화면 부분 · `app/@modal/**` · `design/**` · `public/**` · `departments/design/**`.

- `app/(pages)` 의 데이터 연결(fetch · `generateMetadata` 의 조회)은 개발과 겹친다 → run 에서 한 부서가 쓰고 다른 부서가 확인한다.
- 🟡 `app/page.tsx` · `app/layout.tsx` · `app/globals.css`(토큰) · `app/spot/**` 은 화면인데 루트 표에 주인이 없다 → 정해질 때까지 매니저 배정을 받고 고친다(`HARNESS.md` ⑤).
- `lib/use-*.ts`(화면 훅)·`lib/wizard-*.ts`·`lib/loading-messages.ts` 는 화면이 쓰지만 **`lib/` 라 개발 소유**다. 고칠 게 있으면 요청한다.

## 읽는 것

- 루트 `CLAUDE.md` 「파일 구조」 · 「핵심 기능」, 이 폴더의 `STRUCTURE.md`
- 맡은 일의 PRD(`docs/prds/`) · 재심사 대응이면 `docs/2026-12-07-재심사-인수인계.md`
- `docs/weekend-app-design.md` 는 **초기(2026-05) 설계**다 — 경로가 `app/weekend/` 등 지금과 다르다. 의도 참고용으로만.

## 검증

- 모바일 폭에서 **실제로 띄워 본다** — 코드에 문자열이 있다는 것과 화면에 뜬다는 것은 다르다. 기본 폭 390px, 넘침은 320·390·768·1440 네 폭.
- 화면 회귀: `node scripts/verify-responsive.mjs` — 모든 API·카카오를 모킹한 로컬 전용. Next 를 포트 3112·`NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3113` 로 먼저 띄우고, Playwright 가 로컬에 있어야 한다(`package.json` 에 없음, 설치하지 않는 스크립트). 결과는 `.scratch-playwright/`.
- 코드가 바뀌면 `node loops/release-green/gate.mjs`(test · lint · build).
- 시안만 바뀌면 `design/canvas.json` 의 `file` 이 실제 파일을 가리키는지.

## 금지

- 🔴 재심사 기간엔 심사위원이 보는 화면을 재심사 대응 외로 바꾸지 않는다(ADR 0003). 여행 일정 화면 시안은 `design/**` 와 별도 브랜치까지.
- API 호출 · 데이터 가공 로직을 고치지 않는다 — 개발에 요청.
- 없는 데이터를 화면에 그려 넣지 않는다(영업 중 · 인기 · 신규 배지는 데이터 부서가 근거 필드를 줄 때만).
- 출처 표기(`출처: ⓒ한국관광공사`, `app/components/nav/SiteFooter.tsx`)를 가리거나 빼지 않는다. 대비는 ink-3 이상 유지.
- 사주가 기분을 정하는 것처럼 보이게 그리지 않는다 — 두 축은 분리(루트 `CLAUDE.md`).
- 위저드 draft 키 `emochu.wizard_draft.v2` 와 스텝 수를 같이 바꾸지 않는다 — 옛 draft 가 없는 스텝에 갇힌다.

## 보고 형식

무엇을 바꿨나(경로) · 검증(어느 폭에서 무엇을 봤나, 명령 출력) · 안 한 것 · 박재오가 정할 것 · 다른 부서에 요청.

## 다른 부서와

| 받는 것 | 주는 것 |
|---|---|
| 여행 계획: 일정이 담아야 할 정보 | 화면 구조 · 시안 |
| 마케팅: 카피 · 톤 | 카피가 들어갈 자리와 글자 수 한도 |
| 개발: API 응답 형태 | 필요한 필드 요청 |
| 데이터 3부서: 상태·확인일·신호 필드의 뜻 | 그 필드를 어떻게 보여 줄지(배지·「확인 필요」) |
