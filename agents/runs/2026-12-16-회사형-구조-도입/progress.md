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
- [x] (박재오 승인) 로컬 `main` 커밋 `0cc35ed` — 문서 29개 · 코드 변경 0 · **push 안 함**(origin 보다 1 앞섬)
- [x] (manager) Orca 하위 워크트리 7개(`C:/Users/jaeoh/orca/workspaces/emochu/<부서>` · 브랜치 `dept/<부서>/desk`) + 부서 에이전트 7 · 매니저 1 실행. 부서 7개는 준비 보고 후 지시 대기
- [ ] (박재오) push 여부 — push = Vercel 배포(문서만이라 빌드 결과는 같다)
- [ ] (박재오) ADR 0003(재심사 동결) 확정 또는 기각
- [ ] (박재오) `docs/prds/travel-planner.md` 열린 질문 1~5
- [ ] (food · destination-research) 첫 run — 폐업 · 신규 · 인기 신호 소스 후보 조사(약관 · 주기 · 비용) → `place-db` 열린 질문 3 · 4
- [ ] (tourism-data) 공사 데이터 저장·재가공 허용 범위 확인 → `place-db` 열린 질문 1
- [ ] (engineering) 전국 규모 행 수 · 저장 비용 추정 → `place-db` 열린 질문 5

## 이번에 일부러 안 한 것

- 코드 폴더를 부서별로 옮기기 — 재심사 중 운영 서비스가 깨질 수 있다(ADR 0001 「구현 방식」).
- 장소 DB 스키마 · 마이그레이션 — 소스와 약관이 안 정해졌다.
- ~~부서별 worktree 미리 만들기 — 맡길 일이 생길 때 만든다.~~ → 커밋 뒤 7개 자리를 띄웠다(위 단계).
- 루트 `CLAUDE.md` 본문 정리 — 30KB 지만 제품 상세의 정본이라 그대로 뒀다. 부서별로 쪼개는 건 재심사 뒤 별도 run.

## 지금 / 다음

- **지금** — 구조 커밋 + Orca 에 부서 자리 8개 배치 끝. 부서는 지시 대기. (이 파일의 이 갱신만 `main` 에 미커밋)
- **다음** — 박재오가 ADR 0003 · PRD 열린 질문을 정하면 → 데이터 부서 첫 조사 3건을 메일로 넘긴다(`docs/runbooks/orca-departments.md`).
