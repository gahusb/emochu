# 런북 — Orca 에서 부서 에이전트 띄우기 (orca-departments)

> 담당: 매니저. 2026-12-16 초기 설정. Orca 는 이 PC(윈도우) 기준 — 🟡 맥 미확인.
> `ORCA` = Orca CLI 실행 파일(`$ORCA_CLI_COMMAND`, 없으면 `orca`).

## 배치

```text
emochu (main 체크아웃)            ← 매니저 에이전트 · 배포 브랜치
├── engineering            브랜치 dept/engineering/desk
├── design                 브랜치 dept/design/desk
├── tourism-data           브랜치 dept/tourism-data/desk
├── food                   브랜치 dept/food/desk
├── destination-research   브랜치 dept/destination-research/desk
├── trip-planning          브랜치 dept/trip-planning/desk
└── marketing              브랜치 dept/marketing/desk
```

- 부서 하나 = `main` 체크아웃의 **하위 워크트리 하나 + 에이전트 하나**. 부서의 「자리」(desk)다.
- 워크트리는 **로컬 `main`** 에서 갈라 만든다(지침서가 `main` 에 커밋돼 있어야 부서가 읽는다).
- 큰 작업은 자리에서 따로 브랜치를 판다 — `dept/<부서>/<슬러그>`.

## 일 넘기기 (매니저 → 부서)

1. `docs/runbooks/work-intake.md` 대로 3단 조건을 정리한다. 긴 지시는 파일로 쓴다.
2. 메일로 보낸다 — 부서 터미널에 직접 타이핑하지 않는다.
   ```text
   ORCA agent list --json                       # 부서 에이전트와 주소 확인
   ORCA orchestration send --to <주소> --type dispatch --subject "<작업 이름>" --body-file <지시 파일> --json
   ```
3. 진행은 `ORCA agent read <id> --json` 으로 읽는다. 답이 필요한 질문은 `--type question`.

## 결과 받기 (부서 → main)

1. 부서는 자기 「쓰는 곳」 안에서 일하고 **자기 브랜치에** 커밋한다(커밋은 승인 창을 거친다).
2. 부서가 매니저에게 `--type merge_ready` 로 알린다.
3. 매니저가 검증 출력을 확인하고 `main` 체크아웃에서 `git merge dept/<부서>/desk` — 박재오 승인 후.
4. 🔴 **push 는 박재오만.** `main` push = Vercel 배포다.
5. 부서 자리는 합친 뒤 `git merge main` 으로 따라온다(다른 부서 결과를 받는다).

## 에이전트를 다시 띄울 때

자리는 남아 있고 에이전트만 없으면:

```text
ORCA agent launch --agent claude --worktree branch:dept/<부서>/desk --prompt "<아래 첫 지시>" --json
```

첫 지시(부서 이름만 바꾼다):

> 너는 이모추 <부서 이름> 담당이다. 루트 `AGENTS.md` 와 `departments/<부서>/AGENTS.md` 를 읽고 그대로 따른다. 읽은 뒤 ①맡는 일 ②쓰는 곳 ③지금 유효한 제약을 세 줄로 보고하고, 매니저의 지시(Orca 메일)를 기다린다. 지시 없이 파일을 고치지 않는다.

매니저는 `main` 체크아웃에서 `departments/manager/AGENTS.md` 로 같은 식으로 띄운다.

## 코드 부서가 실제로 돌릴 때 (engineering · design)

워크트리에는 `node_modules` 와 `.env.local` 이 없다(git 추적 밖). 테스트·빌드·화면 확인이 필요해지면 그 자리에서 `npm install`, 환경변수는 박재오가 넣는다 — 에이전트가 `.env*` 를 복사하거나 읽지 않는다.

## 금지

- 부서 자리에서 `main` 을 체크아웃하거나 `main` 에 직접 커밋하지 않는다.
- 다른 부서 자리의 파일을 고치지 않는다.
- 워크트리 삭제(`worktree rm`)는 박재오가 말할 때만 — 커밋 안 된 작업이 같이 사라진다.
