# 부서별 구조 파악 · 지침서 · 구조서 · 하네스 구조화 — progress

상태: 🟡 진행 중 (2026-12-16 시작) · 담당: 매니저 · 지시서 = `brief.md`

## 3단 조건

- **완료** — 부서 7개가 각자 `departments/<부서>/` 에 `AGENTS.md`(보강) · `STRUCTURE.md` · `HARNESS.md` 를 두고 `dept/<부서>/desk` 에 커밋, 매니저가 검증 후 박재오 승인으로 `main` 에 합친다.
- **금지** — 부서 폴더 밖 변경 X(이번엔 engineering · design 도 문서만) · 재심사 동결 · 운영 DB · 외부 호출 · 웹 조사 X · PRD 열린 질문에 답하지 않는다 · push 는 박재오만.
- **검증** — 부서별 `git diff --stat main...dept/<부서>/desk` 가 자기 폴더뿐 · 문서가 가리키는 경로 실재.

## 단계

- [x] (manager) run 개설 · `brief.md` 작성 · 부서 7개에 dispatch 메일
- [x] (engineering) 3개 문서 → merge_ready `91b0606` — 매니저 검증 통과: diff 는 부서 폴더 3파일뿐(+120/−9), 없는 경로는 글롭·상대명·제안(`000_baseline.sql` · `worktree-setup.md` · `proposals/`)뿐. 주장 확인: route 13개, `supabase/migrations` 는 `011` 부터 — `wk_courses` 생성 SQL 이 레포에 없다. **`main` 합치기는 박재오 승인 대기**
  - 요청 → (tourism-data) place-db 1 · (food · destination-research) 소스별 필드·갱신 주기 표(place-db 3·4) · (trip-planning) 장소 후보 제외 규칙·평가셋 형식 · 부서 밖 제안: release-green 기준선 갱신(561 vs 570), 워크트리 첫 준비 런북, `000_baseline.sql`
  - 박재오 → 장소 DB 실험 장소(PGlite vs 별도 Supabase, place-db 5) · 운영 스키마 읽기 전용 덤프 → `000_baseline.sql` 허용 · ~~자리에서 `npm install` + 게이트 실행 허용~~ → **박재오가 직접 지시해 실행(12/16)**: `npm ci`(lockfile 불변) · gate **✅ GREEN 570 tests(기준선 570) / lint / build**, 리포트 `engineering` 자리 `loops/release-green/outputs/green-2026-12-16-2122.md`(매니저가 파일 확인), 비밀값 대조는 `.env.local` 없어 불가, 자리 `git status` 깨끗. 기준선은 `gate.mjs:23` 에 이미 570 — 남은 건 `loops/release-green/PROGRESS.md` 의 561 문구뿐
- [x] (design) 3개 문서 → merge_ready `e72c085` — 매니저 검증 통과: diff 는 부서 폴더 3파일뿐(+129/−15), 없는 경로는 URL 라우트·글롭·환경변수·컴포넌트 약칭·옛 경로 `app/weekend/`(옛것이라 명시)·제안(`specs/` · `ui-check.md`)뿐. 주장 확인: 토큰 `app/globals.css:28` surface `#FAF7F2` · `:33` brand `#C5532D` vs CLAUDE.md 「#FFF8F0 · orange-400~500 · max-w-lg」, `max-w-7xl` 15파일 vs `max-w-lg` 1파일. Pretendard 는 `globals.css:66` 폰트 스택에만 있고 `@font-face`(CookieRun 3개뿐)·`public/fonts` 에 없음. **`main` 합치기는 박재오 승인 대기**
  - 요청 → (manager) 루트 `AGENTS.md` 쓰는 곳 표 design 칸에 `app/@modal/**` · `app/spot/**` · `app/page.tsx` · `app/layout.tsx` · `app/globals.css` 추가 — 지금 주인 없음 · `.claude/agents/design.md` 에 STRUCTURE.md 한 줄 · `ui-check.md` 런북 · (engineering) Pretendard 로드 · Playwright devDependency · 장소 상태 필드 타입 · (trip-planning) 여러 날 일정 화면 정보(travel-planner 1 뒤) · (데이터 3부서) place-db 상태 값 · 「확인 필요」 기준 일수
  - 박재오 → 디자인 정본: CLAUDE.md 를 코드에 맞출지, 코드를 되돌릴지 · 재심사 대응 5번(생성 대기 단계 표시)을 화면만으로 할지 API 스트리밍까지 할지
- [x] (tourism-data) 3개 문서 → merge_ready `6578684` — 매니저 검증 통과: diff 는 부서 폴더 3파일뿐(+129/−5), 없는 경로는 `loops/tourapi-watch/` 상대명(전부 실재)·글롭·자리표시자뿐. 🔴 주장 확인: `areaCode()` · `categoryCode()` 는 `lib/tour-api.ts:262` · `:279` 정의만 있고 호출처 0 → 폐기돼도 런타임 영향 없음. `loops/tourapi-watch/TASK.md:15`(「아직 사용 중」) · `LOOP_INSTRUCTIONS.md:59`(「서비스가 곧 깨진다」)와 어긋남. **`main` 합치기는 박재오 승인 대기**
  - 요청 → (engineering) 장소 DB 스키마의 공식 출처 필드(contentId · contenttypeid · cat1~3 · modifiedtime · 이미지 원본 URL) 사전 합의 · (trip-planning) 장소 속성 목록 → 채움률 측정
  - 박재오 → place-db 1 확인용 웹 조사 run · 재심사 기간 smoke 정기 실행(손 실행 2/5 에서 멈춤, 스케줄 미등록) · `loops/tourapi-watch` 문구·PROGRESS 정리 run
- [x] (food) 3개 문서 → merge_ready `a09a13b` — 매니저 검증 통과: diff 는 `departments/food/` 3파일뿐(+127/−6), 레포 경로 실재(`lib/` 7 · `app/api/spot/route.ts` · `docs/` · `.claude/agents/food.md` 등), 없는 경로는 상대경로·「만들 자리」·자리표시자뿐. 카페 이중 판정 주장은 `lib/course-role.ts:32`(키워드만, `role` 안 봄)까지 확인. **`main` 합치기는 박재오 승인 대기**
  - 요청 → (engineering · design) 카페 판정 일원화 — 동결 뒤 판단 · (tourism-data) place-db 질문 1 결론 + 음식점 cat3 분류표 · (trip-planning) 식사 자리 필수 속성 · `.claude/agents/food.md` 보고 형식에 「출처 쪽 ID」 추가 제안
  - 박재오 → travel-planner 질문 3(첫 지역) · 다음 run 웹 조사 허용 · 유료 소스 후보·비용 한도
- [x] (destination-research) 3개 문서 → merge_ready `5aa070f` — 매니저 검증 통과: diff 는 부서 폴더 3파일뿐(+117/−3), 레포 경로 실재(`supabase/migrations/011` · `017` 포함), 없는 경로는 브랜치 새 파일·자리표시자·「제안」 폴더뿐. 주장 확인: 이동시간 = 직선거리×3분(최소 10분) `lib/course-timing.ts:11`, 도시·기분 하드코딩 `lib/weekend-types.ts:126` · `:150`. **`main` 합치기는 박재오 승인 대기**
  - 요청 → (tourism-data) 리서치 후보 ↔ 공사 데이터 대조 방법·결과 형식(있음·없음·다름) · (trip-planning) 빈 지역·테마 목록, `CITY_OPTIONS`·`MOOD_OPTIONS` 근거 재검토 · (engineering, 재심사 뒤) 지역 간 이동 지식 받을 형식
  - 박재오 → 웹 조사 허용 범위 · 비공식 출처의 「출처 쪽 ID」를 URL 로 갈음해도 되나(place-db PRD 는 모든 행 요구) · place-db 3·4·7, travel-planner 1·3·4
- [x] (trip-planning) 3개 문서 → merge_ready `2582e64` — 매니저 검증 통과: diff 는 부서 폴더 3파일뿐(+118/−9), 파일명만 적은 경로 11개 모두 `lib/`·`scripts/` 에 실재, `.scratch-live-course/` 는 `.gitignore:65`, `course-eval.md` 는 「가칭」 제안. 주장 확인: 실측 진입점 `scripts/verify-live-course.mjs:17` → `live-course.config.ts` → `live-course.probe.ts:13` 이 `auditCourse` 호출. **`main` 합치기는 박재오 승인 대기**
  - 요청 → (engineering) `auditCourse` 에 「사용자 조건 반영」 축 · 24조건 v2 재측정(9/9 이후 없음, 박재오 승인 후·재심사와 안 겹칠 때) · (데이터 3부서) 장소 DB 속성: 상태 > 확인일 > 운영시간 원문 > 휴무 · 좌표 · 역할 · 무장애 4그룹 · `.claude/agents/trip-planning.md` 에 「STRUCTURE.md 도 읽는다」
  - 박재오 → 실측 실행 주체 = 개발, 이 부서는 해석만 — 맞나 · 합격 기준 첫 숫자(knownChecksAfter n/24 · 폴백률 상한)를 지금 정하나 재심사 뒤(travel-planner 4 와 함께)
- [x] (marketing) 3개 문서 → merge_ready `be6a811` — 매니저 검증 통과: diff 는 부서 폴더 3파일뿐(+123/−10), 없는 경로는 상대명·제안 파일(`claims.md` · `copy/meta-og.md`)뿐. 🔴 주장 확인: 운영 메타·OG 문구 `app/layout.tsx:21` · `:41`(「10초 만에」 · 「3번의 선택」), `app/opengraph-image.tsx:30`(「10초 코스 완성」) — 위저드는 4스텝(`lib/wizard-steps.ts:24`), 실측은 9/21 19.6~54.0초 · 9/22 평균 28.7초. **`main` 합치기는 박재오 승인 대기**
  - 요청 → (design) 문구 정정 — 박재오 결정 뒤 · (engineering) 대외 수치를 쓰면 생성 소요 재측정(12/7 이후 표본 2회) · `.claude/agents/marketing.md` 보고 형식에 「검증 출력 요약 · 다른 부서에 요청」 추가
  - 박재오 → 「10초 · 3번」 정정을 12/21 등록 전에 하나(`app/` 변경 = ADR 0003 「재심사 대응」에 드나) · 「매주 금요일 열어보는」 한 문장 유지(travel-planner 2 와 함께?) · 재심사 참여정보·3분 체험 순서 초안을 미리 쓸지
- [ ] (manager) 부서별 diff · 경로 검증 → `HARNESS.md` 「매니저에게」 모아 박재오에게 보고
- [x] (박재오) 합치기 승인 → (manager) `main` 에 옥토퍼스 병합 `bb6d693` — 21파일 +863/−57, `departments/` 밖 변경 0, **push 안 함**
- [ ] (박재오) 부서 밖 하네스 제안 채택 여부
- [ ] (각 부서) 자리에서 `git merge main` — 다른 부서 결과 받기(다음 배정 때 지시)

## 매니저가 정한 것 (박재오 확인 필요)

- engineering · design 의 「쓰는 곳」에 원래 `departments/<부서>/` 가 없다 — 이번 run 에 한해 자기 부서 폴더 쓰기를 허용했다. 굳히려면 루트 `AGENTS.md` 표 수정.
- 부서 밖 하네스(`.claude/agents` · skill · `loops/`)는 이번에 **제안만** 받는다.

## 지금 / 다음

- **지금** — 7개 부서 결과가 `main` 에 합쳐졌다(`bb6d693`, 로컬). push 안 함 — `main` 이 origin 보다 10 앞섬. 이 run 폴더는 아직 미커밋.
- **다음** — 박재오가 아래 「모은 요청」 중 무엇부터 할지 정하면 배정 → 이 run 닫기.

## 모은 요청 — 합친 뒤 배정

- 🔴 재심사 관련(12/21 전 판단): ~~메타·OG 「10초 · 3번」 오기~~ → **12/16 박재오 결정·배정 → (design) `dept/design/meta-copy-fix`, 메일 `msg_29838ca426f7`** — 대상 `app/layout.tsx:21` · `:41` · `app/opengraph-image.tsx:30` 세 줄만, 시간 수치·단계 수 쓰지 않음, 「매주 금요일」 유지, `npm ci` + 게이트 GREEN 후 merge_ready → **merge_ready `669ec68` 매니저 검증 통과**: diff `app/layout.tsx` · `app/opengraph-image.tsx` 3줄뿐, 브랜치에 「10초 · 3번의 선택」 잔여 0(`git grep`), 게이트 리포트(design 자리 `green-2026-12-16-2129.md`) GREEN 570 확인, design 보고: `/opengraph-image` 200 PNG 한 줄 · HTML 메타 새 문구. → **12/16 박재오 승인 · `c7488a0` 으로 병합 · push · production READY. 운영 확인: `https://emochu.vercel.app/` 의 `description` · `og:description` 새 문구, 「10초」 0건, `/opengraph-image` 200 PNG** ✅ · 재심사 대응 5번 범위(design · engineering)
- push `3602757` → Vercel production `dpl_Emk1FRh9WQaqYQMX22t5oRHK1F1u` READY (12/16)
- 장소 DB 속성 합의: trip-planning 목록 → tourism-data 공식 필드 · food · destination-research 소스 필드 → engineering 스키마 (place-db 1·3·4·5)
- 하네스 정리: `loops/tourapi-watch` 문구 · PROGRESS(tourism-data) · `loops/release-green/PROGRESS.md` 561 → 570(engineering) · `.claude/agents/*.md` 보강 4건(food · trip-planning · marketing · design) · 루트 쓰는 곳 표(design · engineering · design 칸 확장)
- 재심사 뒤: 카페 판정 일원화 · 이동 지식 형식 · `auditCourse` 조건 반영 축 · 24조건 v2 재측정 · `000_baseline.sql`
