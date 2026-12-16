# 여행 계획 — 하네스 구조안

> 2026-12-16 초안. ④ · ⑤ 는 **제안**이다 — 부서 밖 파일은 고치지 않았다.

## ① 반복할 일

| 일 | 언제 |
|---|---|
| A. 품질 기준 문서 유지 | 엔진 검사가 바뀔 때 · 새 기준을 정할 때 |
| B. 명세 작성(프롬프트 · 점수 · 제약) → 개발에 넘김 | 개발 run 이 열릴 때 |
| C. 평가 결과 해석(24조건 전후 비교) | 개발이 실측을 돌린 뒤 |
| D. 평가셋 보강 제안 | 평가셋 빈 곳(`STRUCTURE.md` ③-3)이 정해질 때 |
| E. 데이터 부서에 필요 속성 요청 | 장소 DB 스키마 논의 때 |

## ② 검증 방법

| 일 | 검증 |
|---|---|
| A · B | 명세의 각 항목이 「데이터에 있는 것만」 금지를 어기지 않는가 · 가리키는 `lib/` · `scripts/` 경로가 있는가(`ls`) · 사용자 조건을 덮는 가중치가 없는가 |
| C | 보고서의 `matrixVersion` · `mode`(new-generation · replay · rules-only) · 날짜가 같은 것끼리만 비교 · 수치는 `matrix-summary.mjs` 출력 그대로 · 표본 크기와 `limitations` 같이 적기 · 폴백은 `generationMode` 로 |
| D | 바뀐 조건 목록이 `tests/course-matrix.test.ts` 기대와 어떻게 달라지는지 적기(테스트 수정은 개발) |
| E | 요청 속성마다 「어느 검사 · 점수에 쓰나」 한 줄 |

## ③ 부서 폴더 하위 구조

```text
departments/trip-planning/
├── AGENTS.md · STRUCTURE.md · HARNESS.md
├── criteria/   품질 기준 (A) — 첫 파일이 생길 때 만든다
├── specs/      개발에 넘길 명세 (B · D · E)
└── evals/      평가 해석 YYYY-MM-DD-<슬러그>.md (C)
```

지금은 빈 폴더를 만들지 않는다.

## ④ 부서 밖 하네스 제안

- `.claude/agents/trip-planning.md` — 지금 그대로 둔다. 「시작할 때 `STRUCTURE.md` 도 읽는다」 한 줄 추가를 제안한다.
- skill — 없음. 평가 진입점이 이미 `verify-live-course.mjs` 하나다.
- `loops/` — 없음(지금은). 24조건 실측은 유료 AI 호출이라 주기 루프로 돌리지 않는다. 오프라인 회귀는 `loops/release-green/` 이 이미 `tests/course-*.test.ts` 를 돈다.
- 런북 — `docs/runbooks/course-eval.md`(가칭) 제안: 「실측 승인 → 개발이 `--matrix 1~8` 실행 → 요약 → 이 부서 해석」 순서와 키 · 비용 · 표본 주의. 두 번째 평가 때 쓴다.
- `scripts/matrix-summary.mjs` 의 `matrixVersion` 이 `'2026-09-09-v2'` 로 고정 — 평가셋을 바꾸면 개발이 같이 바꿔야 한다(D 와 묶음).

## ⑤ 매니저에게

**다른 부서에 요청**
- 개발: (1) `auditCourse` 에 「사용자 조건 반영」 축 추가 검토 — 동행 · 취향 · 기분과 맞지 않는 정류장 수, 오행 보너스로 순위가 바뀐 후보 수. (2) 재심사 대응과 겹치지 않을 때 24조건 v2 재측정(9/9 이후 없음) — 실행 승인은 박재오.
- 데이터 3부서: 장소 DB 에 계획이 쓰는 속성 — 상태 · 마지막 확인일 · 운영시간 원문 · 정기 휴무 · 좌표 · 역할 분류 · 무장애 4그룹. 우선순위는 상태 > 확인일 > 운영시간.

**박재오가 정할 것**
- 지침서의 평가 도구 표기: 원래 지침서가 `course-audit.ts` 를 「돌리는 도구」로 적었지만 실제로는 라이브러리이고 진입점은 `verify-live-course.mjs` 다 → 이번에 정정했다. 실측 실행 주체를 「개발」로 둔 것이 맞는지.
- 합격 기준의 첫 숫자(예: `knownChecksAfter` 몇 / 24, 폴백률 상한)를 언제 정할지 — 재심사 뒤인지 지금인지(PRD travel-planner 열린 질문 4 와 같이).
