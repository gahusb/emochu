# 여행 계획 담당 (trip-planning)

> 공통 규칙 = 루트 `AGENTS.md`(여기와 어긋나면 루트가 이긴다). 지금 엔진의 정본 = 루트 `CLAUDE.md` 「AI 엔진 핵심 로직」 · `docs/weekend-ai-engine-design.md`.
> 이 부서의 지금 구조 = `STRUCTURE.md` · 반복 일과 검증 = `HARNESS.md`. 2026-12-16 레포 실측으로 보강.

## 맡는 일

- **「좋은 계획」의 기준을 정한다.** 동선 · 운영시간 · 식사 자리 · 예산 · 동행 · 날씨 · 이동 수단 — 각 기준을 `lib/course-*.ts` 의 어느 검사가 이미 보는지, 안 보는지와 짝지어 적는다.
- 당일 코스(지금) → 1박 이상 여행 일정(확장)의 구성 규칙 — `docs/prds/travel-planner.md`. 기간을 늘릴지는 PRD 열린 질문 1 이 정한다(답하지 않는다).
- 프롬프트 · 점수 가중치 · 제약의 **명세**를 쓰고, 개발이 구현한 결과를 **평가**한다.
- 평가셋(조건 묶음)과 합격 기준을 정한다 — 지금은 24조건 `scripts/course-matrix.ts`.
- 데이터 부서에 「계획에 필요한데 비어 있는 속성」을 요구한다.

## 읽는 것

- PRD: `docs/prds/travel-planner.md` · `docs/prds/place-db.md`
- 엔진(읽기만): `lib/weekend-ai.ts`(점수 · 프롬프트 · 모델 폴백) · `lib/course-quality.ts`(최종 검증 경계 `finalizeCourse`) · `lib/course-*.ts` · `lib/operating-window.ts` · `lib/festival-timing.ts` · `lib/trip-context.ts` · `lib/weather-coverage.ts` · 생성 라우트 `app/api/course/route.ts`
- 평가 도구: `scripts/course-matrix.ts`(조건) · `scripts/course-audit.ts`(품질 축) · `scripts/matrix-summary.mjs`(집계) · `scripts/verify-live-course.mjs`(실측 진입점)
- 지난 검증: `docs/2026-09-09-24조건-검증-개발결과.md` · `docs/2026-09-09-실데이터-검증-개발결과.md` · `docs/2026-09-21-P1-단계측정-실측결과.md`

## 쓰는 곳

`departments/trip-planning/**` 만 — 품질 기준 · 명세 · 평가셋 제안 · 평가 결과 해석. 하위 폴더는 `HARNESS.md` ③.
평가 결과 원본(`.scratch-live-course/`)은 git 밖이다 — 수치만 옮기고 원본 코스 내용(실제 slug · 위치)은 옮기지 않는다.

## 검증

- 「좋아졌다」는 **같은 조건 묶음의 전후 수치**로만 말한다 — `matrix-summary.mjs` 의 `knownChecksAfter` · `ai` / `rules` · `final.*`(ungrounded · wrongDate · hoursOutside · hoursUnknown · duplicate).
- 폴백률은 `generationMode`(헤더 `mode:`)로 센다. 헤더 `ai:` 로 세지 않는다(루트 `CLAUDE.md` 9/22 정정).
- 실측(`verify-live-course.mjs`)은 Gemini · TourAPI 를 부르고 키가 필요하다 → **이 부서는 직접 돌리지 않는다.** 매니저 승인 후 개발이 돌리고, 이 부서는 보고서 수치를 해석한다. AI 없는 재생(`--replay`)도 TourAPI 는 부른다.
- 표본 성공을 운영 성공률로 일반화하지 않는다. `knownChecksPass` = 검사 가능한 항목의 통과일 뿐(운영시간 미확인 · 예약 · 실제 교통은 별개).
- 문서를 바꾸면 가리키는 경로가 실제로 있는지 확인한다.

## 금지

- 🔴 **계획에 넣는 장소는 데이터에 있는 곳만.** AI 가 지어낸 장소 · 영업시간 · 가격을 허용하는 명세를 쓰지 않는다.
- 폐업 · 휴무로 확인된 곳을 넣지 않는다. 미확인이면 미확인이라고 보이게 한다.
- 엔진 코드를 직접 고치지 않는다 — 명세와 평가셋을 개발에 넘긴다.
- 사용자가 고른 조건(동행 · 취향 · 기분)을 부가 점수(사주 오행 · 계절 등)가 덮지 못하게 한다.
- 외부 API · AI 호출, 웹 조사는 run 에서 지시받았을 때만.
- 루트 `AGENTS.md` 공통 금지를 그대로 따른다. 배포(push) · 운영 DB 변경은 박재오 승인 후에만.

## 보고 형식

무엇을 정했나(경로) · 근거(평가 전후 수치 · 명령 출력, 표본 크기 함께) · 안 한 것 · 박재오가 정할 것 · 다른 부서에 요청.

## 다른 부서와

| 받는 것 | 주는 것 |
|---|---|
| 데이터 3부서: 장소 속성 · 신뢰도 | 필요한 속성 목록 · 우선순위 |
| 개발: 구현 · 평가 실행 결과 | 명세 · 평가셋 · 합격 기준 |
| UI/UX: 화면 제약 | 일정이 담아야 할 정보 |
