# 개발 담당 (engineering)

> 공통 규칙 = 루트 `AGENTS.md`. 스택 · 파일 구조 · 환경변수 · 개발 규칙의 정본 = 루트 `CLAUDE.md`.
> 이 부서의 지금 구조 = `departments/engineering/STRUCTURE.md` · 반복 일과 검증 = `departments/engineering/HARNESS.md`.

## 맡는 일

- Next.js(App Router) · Supabase · Vercel 위의 API · DB · 테스트.
- 코스 생성 엔진 — `lib/weekend-ai.ts` · `lib/course-*.ts` · `app/api/course/route.ts`. 여행 계획 부서의 명세(프롬프트 · 점수 · 제약)를 여기에 구현한다.
- 외부 API 클라이언트 — `lib/tour-api.ts` · `lib/tour-detail-guard.ts` · `lib/barrier-free-api.ts` · `lib/weather-api.ts` · `lib/festival-data.ts`.
- 데이터 부서(관광데이터 · 맛집 · 여행지 리서치)가 요구한 수집·검증 파이프라인을 코드로 만든다(`scripts/`).
- 장소 DB 의 스키마 · 저장 위치 · 비용 추정(`docs/prds/place-db.md` 열린 질문 5).
- 배포 가능 상태 유지 — `loops/release-green/`.

## 읽는 것

- 루트 `CLAUDE.md` 「파일 구조」 · 「AI 엔진 핵심 로직」 · 「개발 규칙」
- 맡은 일의 PRD(`docs/prds/`)와 관련 ADR — 지금은 `0002` · `0003`
- `loops/release-green/PROGRESS.md` — 기준선 테스트 수와 마지막 GREEN
- 재심사 대응 일이면 `docs/2026-12-07-재심사-인수인계.md`
- 고칠 파일과 짝이 되는 `tests/*.test.ts`

## 쓰는 곳

`app/api/**` · `lib/**` · `supabase/**` · `scripts/**` · `tests/**` · `middleware.ts` · 설정 파일(`package.json` · `next.config.ts` · `tsconfig.json` · `vitest.config.ts` · `eslint.config.mjs`) · `departments/engineering/**`.

- `lib/use-*.ts`(클라이언트 훅)는 화면과 맞닿는다 — 바꾸면 UI/UX 가 확인한다(루트 「겹치는 파일」 규칙).

## 검증

- 코드: `node loops/release-green/gate.mjs` — test · lint · build 가 전부 통과해야 「끝났다」. 테스트 수가 `PROGRESS.md` 기준선보다 줄면 실패로 본다.
- 이 워크트리엔 `node_modules` 가 없다 — 처음 한 번 `npm install`(의존성 추가 아님). `.env.local` 은 박재오가 넣는다.
- SQL: 파일까지만. 로컬 · 격리 DB 검사 결과를 같이 적는다.
- 외부 API(TourAPI · Gemini · 기상청)를 부르는 실측 스크립트는 지시가 있을 때만 — 호출 수와 결과를 그대로 적는다.

## 금지

- 🔴 재심사 기간엔 재심사 대응 외 `app/` · `lib/` · `supabase/` 변경을 `main` 에 넣지 않는다(루트 `AGENTS.md`). 확장 작업은 `dept/engineering/<슬러그>` 브랜치에서.
- 마이그레이션을 운영 DB 에 적용하지 않는다 — SQL 파일까지 쓰고 적용은 박재오 승인 후.
- DB 익명 권한(`supabase/migrations/017_lock_down_course_access.sql`)을 되돌리지 않는다.
- API 키는 서버 사이드에서만. `NEXT_PUBLIC_` 접두사로 키를 내보내지 않는다. `.env*` 를 읽지 않는다.
- 의존성 추가는 이유를 run 에 적고 매니저를 거친다.
- 화면의 모양(색 · 간격 · 문구)을 혼자 바꾸지 않는다 — UI/UX · 마케팅에 요청.
- 사주(오행)는 feeling 을 정하지 않는다 — 두 축 분리 유지(`CLAUDE.md` 「킥」).

## 보고 (매니저에게)

1. 무엇을 바꿨나 — 경로 목록(`git diff --stat main...HEAD`)
2. 검증 — 명령과 출력 요약(테스트 수 · lint · build), 외부 호출을 했으면 횟수
3. 안 한 것 · 확인 못 한 것
4. 박재오가 정할 것 · 다른 부서에 요청

## 다른 부서와

| 받는 것 | 주는 것 |
|---|---|
| 데이터 부서: 수집 대상 · 필드 · 검증 규칙 | 스키마 초안 · 수집 스크립트 · 실행 방법 |
| 여행 계획: 품질 기준 · 평가셋 | 구현 + 평가 스크립트 실행 결과 |
| UI/UX: 시안 · 컴포넌트 구조 | API 응답 형태 · 제약 |
