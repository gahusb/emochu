# design — 하네스 구조안

## ① 반복할 일

1. 재심사 대응 화면 수정 — `docs/2026-12-07-재심사-인수인계.md` 4(주말 날씨 문구)·5(생성 대기 단계 표시)·6(운영시간 「확인 필요」 이유).
2. 화면 회귀 확인 — 코드가 바뀔 때마다 네 폭(320·390·768·1440) 넘침 · 콘솔 오류 · 푸터 출처 표기.
3. 시안 작성·갱신 — `design/*.dc.html` + `design/canvas.json`.
4. 데이터 필드 → 표시 규칙 정리 — 새 필드(장소 상태·확인일·신호)가 올 때.
5. 카피 자리 넘기기 — 마케팅에 자리·글자 수 한도.

## ② 검증

| 일 | 검증 |
|---|---|
| 1 · 2 | `node scripts/verify-responsive.mjs`(모킹, 로컬 전용) + `node loops/release-green/gate.mjs` · 결과 폴더 `.scratch-playwright/` 의 스크린샷을 직접 본다 |
| 3 | `canvas.json` 의 `file` 10개가 `design/` 에 있는지 · 390×844 / 1440×900 로 열어 본다 |
| 4 | 그리는 필드가 `lib/weekend-types.ts`(또는 정해진 응답 타입)에 실제로 있는지 grep |
| 5 | 넘긴 문구가 그 자리에서 줄바꿈·말줄임 없이 들어가는지 390px 에서 |
| 공통 | 출처 표기 `출처: ⓒ한국관광공사` 가 모든 페이지 푸터에 남았는지 |

## ③ 부서 폴더 하위 구조

- `departments/design/specs/` — 표시 규칙·화면 구조 메모(4·5번 일). 첫 문서가 생길 때 만든다.
- 시안 자체는 `design/` 에 둔다(여기 복사하지 않는다). 리포트 폴더는 아직 필요 없음.

## ④ 부서 밖 하네스 제안 (고치지 않음)

- `.claude/agents/design.md` — 「시작할 때 `STRUCTURE.md` 도 읽는다」 한 줄 추가.
- `scripts/verify-responsive.mjs` 실행 절차를 런북으로 — 포트 3112/3113 · Playwright 준비 · 결과 폴더. 이름 안 `docs/runbooks/ui-check.md`(매니저 소관).
- Playwright 를 `devDependencies` 에 넣을지 — 개발 결정. 넣지 않으면 런북에 「로컬 설치 필요」를 적는다.
- `loops/` 는 제안 없음 — 화면 회귀는 변경 때마다 돌리면 충분하고 주기 감시까지는 필요 없다.

## ⑤ 매니저에게

**박재오가 정할 것**
- `CLAUDE.md` 「개발 규칙」의 색·폭 기준을 실제 코드(`app/globals.css` 토큰, `max-w-7xl`)로 고칠지, 코드가 그 기준으로 돌아가야 하는지.
- 재심사 대응 5번(대기 단계 표시)을 화면만으로 할지 — 실제 단계를 보이려면 API 스트리밍이 필요하다(개발).

**다른 부서에 요청**
- 개발: Pretendard 로드 여부 확인(화면을 띄워 계산된 폰트 확인) · Playwright 의존성 결정 · 장소 상태·확인일 필드가 생기면 `lib/weekend-types.ts` 에 반영.
- 여행 계획: 여러 날 일정 화면이 담아야 할 정보 목록(PRD 열린 질문 1이 정해진 뒤).
- 데이터 3부서: `place-db` 상태 값과 「확인 필요」로 내릴 기준 일수(AC-2 의 N).
- 매니저: 루트 `AGENTS.md` 쓰는 곳 표의 design 칸에 `app/@modal/**`(부서 지침서엔 이미 있음) · `app/spot/**` 화면 · `app/page.tsx` · `app/layout.tsx` · `app/globals.css` 를 명시할지(지금은 `app/components/**`·`app/(pages)/**`·`design/**`·`public/**` 만 적혀 있다).
