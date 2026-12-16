# 회사형 부서 구조 도입 — progress

상태: 🟡 진행 중 (2026-12-16 시작) · 담당: 매니저

## 3단 조건

- **완료** — 부서 8개 지침서 · 공통 규칙 · ADR/PRD/런북/run 구조가 레포에 있고, 박재오가 열린 질문을 정해 PRD 가 `active` 가 된다.
- **금지** — 코드(`app/` · `lib/` · `supabase/`) 이동·수정 X · 예전 문서 이동·삭제 X · commit/push 는 박재오 승인 후 · 운영 DB 변경 X.
- **검증** — 문서가 가리키는 경로가 전부 실제로 있다 · `git status` 에 코드 변경이 없다.

## 단계

- [x] (manager) 레포 실측 — `main` = Vercel 배포 · 재심사 12/21 등록 · DB 는 `wk_courses` · `wk_usage` 뿐(장소 테이블 없음)
- [x] (manager) 루트 `AGENTS.md` — 조직 · 흐름 · 기록 · 공통 금지 · 재심사 제약
- [x] (manager) `departments/<8개>/AGENTS.md`
- [x] (manager) `docs/INDEX.md` · ADR 0001~0003 · PRD 2개(draft) · 런북 2개
- [x] (manager) `.claude/agents/<7개>.md` — 지침서를 가리키는 서브에이전트
- [x] (manager) `CLAUDE.md` 맨 위에 `@AGENTS.md`
- [x] (manager) Orca 에 레포 등록 · `docs/runbooks/orca-departments.md` — 부서별 하위 워크트리(자리) 규칙
- [ ] (박재오) 훑어보고 commit 여부 결정 — 문서만 바뀌었다. 🔴 부서 워크트리는 로컬 `main` 커밋이 있어야 지침서를 본다
- [ ] (박재오) ADR 0003(재심사 동결) 확정 또는 기각
- [ ] (박재오) `docs/prds/travel-planner.md` 열린 질문 1~5
- [ ] (food · destination-research) 첫 run — 폐업 · 신규 · 인기 신호 소스 후보 조사(약관 · 주기 · 비용) → `place-db` 열린 질문 3 · 4
- [ ] (tourism-data) 공사 데이터 저장·재가공 허용 범위 확인 → `place-db` 열린 질문 1
- [ ] (engineering) 전국 규모 행 수 · 저장 비용 추정 → `place-db` 열린 질문 5

## 이번에 일부러 안 한 것

- 코드 폴더를 부서별로 옮기기 — 재심사 중 운영 서비스가 깨질 수 있다(ADR 0001 「구현 방식」).
- 장소 DB 스키마 · 마이그레이션 — 소스와 약관이 안 정해졌다.
- 부서별 worktree 미리 만들기 — 맡길 일이 생길 때 만든다.
- 루트 `CLAUDE.md` 본문 정리 — 30KB 지만 제품 상세의 정본이라 그대로 뒀다. 부서별로 쪼개는 건 재심사 뒤 별도 run.

## 지금 / 다음

- **지금** — 구조 파일 작성 끝. 전부 미커밋(작업 트리).
- **다음** — 박재오 확인 → 위 박재오 3건 → 데이터 부서 첫 조사 run 개설.
