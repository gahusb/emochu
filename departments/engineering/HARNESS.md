# 개발 부서 하네스 구조안 (HARNESS)

> 2026-12-16 초안. 부서 밖 항목은 **제안**이다 — 매니저 배정 · 박재오 승인 전엔 만들지 않는다.

## ① 반복할 일 · ② 검증

| 일 | 검증 |
|---|---|
| 코드 변경(버그 · 재심사 대응 · 엔진 명세 구현) | `node loops/release-green/gate.mjs` GREEN · 테스트 수 ≥ 기준선(`loops/release-green/PROGRESS.md`) |
| 마이그레이션 SQL 작성 | 파일만 · 로컬/격리 DB 적용 결과 · `scripts/check-course-access.sql` 로 권한 회귀 없음 |
| 운영 생성 실측(지시가 있을 때만) | `node scripts/verify-live-course.mjs` — AI 호출 수 · `mode:` 기준 폴백 수를 그대로 적는다 |
| 데이터 부서 수집 스크립트 | 표본 몇 건을 출처에서 다시 대조 · 행마다 출처 · 출처 ID · 확인일 |
| 평가셋 실행(여행 계획 부서 요청) | `scripts/course-matrix.ts` 결과 원본 경로를 같이 넘긴다 |
| 부서 자리 따라가기 | 매니저가 합친 뒤 `git merge main` · 충돌 0 |

## ③ 부서 폴더 하위 구조

없음 — 지금은 `AGENTS.md` · `STRUCTURE.md` · `HARNESS.md` 셋이면 된다. 게이트 리포트는 `loops/release-green/outputs/`, 작업 기록은 run 에 쌓는다. 장소 DB 스키마 초안이 생기면 그때 `proposals/` 를 연다.

## ④ 부서 밖 하네스 제안

| 대상 | 제안 | 이유 |
|---|---|---|
| `.claude/agents/engineering.md` | 그대로 둔다 | 지침서를 가리키기만 하는 지금 형태가 맞다 |
| skill | 새로 만들지 않는다 | `release-green` skill 이 게이트를 이미 감싼다 |
| `loops/release-green/PROGRESS.md` | 기준선 테스트 수를 다음 GREEN 에서 갱신(561 → 실측값) | 9/22 커밋이 테스트를 늘렸는데 PROGRESS 는 9/21 그대로 |
| 런북 `docs/runbooks/worktree-setup.md` (새로) | 부서 워크트리 첫 준비: `npm install` · `.env.local` 은 박재오 · 게이트 1회 | `orca-departments.md` 「코드 부서가 실제로 돌릴 때」가 한 단락뿐 |
| `supabase/migrations/` | 001~010 기준 스키마를 운영에서 덤프해 `000_baseline.sql` 로 보존(운영 변경 아님, 읽기만) | 새 DB 에서 `wk_courses` 재현 불가 — 장소 DB 실험의 선행 조건 |

## ⑤ 매니저에게

**박재오가 정할 것**
- 장소 DB 실험을 어디서 하나 — 로컬 Postgres(PGlite 는 9/11 SQL 검사에 쓴 적 있음) vs 별도 Supabase 프로젝트(ADR 0003 이 둘 다 허용). place-db 열린 질문 5 와 묶인다.
- `000_baseline.sql` 을 위해 운영 DB 스키마 읽기(덤프)를 허락하나.
- 다음 GREEN 기준선 확정을 위해 이 자리에서 `npm install` + 게이트 실행을 해도 되나.

**다른 부서에 요청**
- 관광데이터: 공사 데이터 저장·재가공 허용 범위(place-db 1) — 답이 나와야 TourAPI 행을 DB 에 넣는 스키마를 확정한다.
- 맛집 · 여행지 리서치: 소스별 필드 · 갱신 주기 표(place-db 3 · 4) — 스키마 · 수집 스크립트의 입력.
- 여행 계획: 장소 DB 후보를 쓸 때의 제외 규칙(폐업 · 휴업 · 확인일 N일)과 평가셋 형식.
- UI/UX: 없음(이번엔 화면 변경 없음).
