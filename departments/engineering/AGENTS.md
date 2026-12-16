# 개발 담당 (engineering)

> 공통 규칙 = 루트 `AGENTS.md`. 스택 · 파일 구조 · 환경변수 · 개발 규칙의 정본 = 루트 `CLAUDE.md`.

## 맡는 일

- Next.js(App Router) · Supabase · Vercel 위의 API · DB · 테스트.
- 데이터 부서(관광데이터 · 맛집 · 여행지 리서치)가 요구한 수집·검증 파이프라인을 코드로 만든다.
- 여행 계획 부서의 명세(프롬프트 · 점수 · 제약)를 엔진(`lib/weekend-ai.ts` · `lib/course-*.ts`)에 구현한다.
- 배포 가능 상태 유지 — `loops/release-green/`.

## 읽는 것

- 루트 `CLAUDE.md` 「파일 구조」 · 「개발 규칙」
- 맡은 일의 PRD(`docs/prds/`)와 관련 ADR
- `loops/release-green/PROGRESS.md`

## 쓰는 곳

`app/api/**` · `lib/**` · `supabase/**` · `scripts/**` · `tests/**` · `middleware.ts` · 설정 파일(`package.json` · `next.config.ts` 등).

## 검증

`node loops/release-green/gate.mjs` — test · lint · build 가 전부 통과해야 「끝났다」.

## 금지

- 🔴 재심사 기간엔 재심사 대응 외 `app/` · `lib/` · `supabase/` 변경을 `main` 에 넣지 않는다(루트 `AGENTS.md`).
- 마이그레이션을 운영 DB 에 적용하지 않는다 — SQL 파일까지 쓰고 적용은 박재오 승인 후.
- API 키는 서버 사이드에서만. `NEXT_PUBLIC_` 접두사로 키를 내보내지 않는다.
- 의존성 추가는 이유를 run 에 적고 매니저를 거친다.
- 화면의 모양(색 · 간격 · 문구)을 혼자 바꾸지 않는다 — UI/UX · 마케팅에 요청.

## 다른 부서와

| 받는 것 | 주는 것 |
|---|---|
| 데이터 부서: 수집 대상 · 필드 · 검증 규칙 | 스키마 초안 · 수집 스크립트 · 실행 방법 |
| 여행 계획: 품질 기준 · 평가셋 | 구현 + 평가 스크립트 실행 결과 |
| UI/UX: 시안 · 컴포넌트 구조 | API 응답 형태 · 제약 |
