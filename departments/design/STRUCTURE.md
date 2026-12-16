# design — 부서 구조서

> 2026-12-16 `dept/design/desk`(main `a02a73a` 기준)에서 레포를 직접 보고 쓴 것. 확인 못 한 것은 🟡.

## ① 지금 구조

### 라우트 → 화면 셸

| 경로 | 페이지 파일 | 화면 진입 컴포넌트 |
|---|---|---|
| `/` | `app/page.tsx` | `app/components/home/HomeView.tsx` → `HomeHeroLanding` · `FestivalTabInvite` · `CommunityInvite` |
| `/course` | `app/(pages)/course/page.tsx` | `app/components/course/wizard/WizardShell.tsx` → `steps/StepWhereMood` · `StepEnergy` · `StepWhenWho` · `StepTaste`, 대기 화면 `course/loading/CourseLoading.tsx` |
| `/course/[slug]` | `app/(pages)/course/[slug]/page.tsx` (+ `opengraph-image.tsx`) | `course/result/CourseResultShell.tsx` → `CourseSummary` · `DayTabs` · `Timeline` · `StopCard` · `StopReplaceSheet` · `CourseMapPane` · `CourseEvidence` · `SajuCard` · `CourseTip` · `SaveShareBar` |
| `/festival` | `app/(pages)/festival/page.tsx` | `festival/FestivalPageShell.tsx` |
| `/community` | `app/(pages)/community/page.tsx` | `community/CommunityPageShell.tsx` |
| `/my` | `app/(pages)/my/page.tsx` | `my/MyCoursesShell.tsx` |
| `/spot/[id]` | `app/spot/[contentId]/page.tsx` | `spot/SpotDetail.tsx` (+ `SpotImageViewer`) |
| 장소 모달 | `app/@modal/(.)spot/[contentId]/page.tsx` · `app/@modal/default.tsx` | `spot/SpotDetailModalFrame.tsx` |
| 전역 | `app/layout.tsx` | `nav/GlobalHeader` · `BottomTabBar` · `SiteFooter`(출처 표기) · `LocationContext` · `KakaoSDK` |

### 디자인 시스템

- 토큰: `app/globals.css` `@theme inline` — surface `#FAF7F2` · brand `#C5532D` · ink-1~4 · mocha · success/warning/info. 폰트 `--font-display`(CookieRun, `public/fonts/` 3종) · `--font-sans`(Pretendard).
- 프리미티브: `app/components/ui/` — `Button` · `Card` · `Badge` · `Container` · `SectionHeader`. 아이콘 `lucide-react`.
- 폭: 셸 대부분 `max-w-7xl`(20곳), `max-w-lg` 는 1곳(2026-12-16 grep).
- 자산: `public/hero/`(계절·날씨 6장) · `public/icons/` · `public/manifest.json` · `public/favicon.svg`.
- 시안: `design/*.dc.html` 10개 + `design/canvas.json`(홈 「이번 주말」 안 — 모바일 390×844 · 웹 1440×900, 선택안·검토안 2페이지).

### 데이터 흐름 (화면 쪽에서 본 것)

- 화면이 직접 부르는 API: `fetch('/api/…')` 가 있는 파일 8개 — `CommunityPageShell` · `CourseResultShell` · `SaveShareBar` · `StopReplaceSheet` · `FestivalPageShell` · `MyCoursesShell` · `GlobalSearchBar` · `SearchBar`.
- 훅으로 받는 것: 홈 `lib/use-home-data.ts` · 생성 `lib/use-course-generation.ts` · 지도↔타임라인 `lib/use-active-stop.ts` (모두 `lib/` = 개발 소유).
- 타입: `lib/weekend-types.ts` 를 31곳이 import — 응답 모양이 바뀌면 화면이 같이 바뀐다.
- 화면 테스트: `tests/` 47개 중 화면 쪽은 `kakao-share` · `spot-image-viewer` · `wizard-visit-copy` 3개뿐.

## ② 앞으로의 방향에서 맡을 것 (ADR 0001 · 0002 · PRD)

- **여러 날 일정 화면** — 날짜별 배분·숙박(`travel-planner` 열린 질문 1이 「1박 이상」이면). 지금 `DayTabs` 는 1박2일까지만 다룬다.
- **장소 상태 표시** — `place-db` 의 상태(`영업 중`·`폐업`·`휴업`·`미확인`·`후보`)·마지막 확인일·「확인 필요」(`travel-planner` AC-2 예시)를 카드·상세에 보여 주는 규칙.
- **「새로 생긴 곳 · 요새 뜨는 곳」** — 근거 신호가 보이는 배지(신호를 한 숫자로 뭉치지 않는다는 PRD 원칙을 화면에서도).
- 이름·정체성이 바뀌면 로고·헤더·OG 이미지·매니페스트.

## ③ 빈 곳

- 정본 불일치: `CLAUDE.md` 「개발 규칙」의 배경 `#FFF8F0`·orange-400~500·`max-w-lg` 기준 ↔ 실제 `#FAF7F2`·brand `#C5532D`·`max-w-7xl` 위주.
- 🟡 Pretendard: 토큰에 이름만 있고 `app/globals.css`·`app/layout.tsx` 에 로드 코드를 찾지 못했다 → 시스템 폰트로 대체되고 있을 수 있다(화면 미확인).
- `scripts/verify-responsive.mjs` 가 쓰는 Playwright 가 `package.json` 에 없다 → 자리마다 재현이 안 될 수 있다.
- 장소 상태·확인일·인기 신호를 담는 응답 필드가 아직 없다(`lib/weekend-types.ts` 에는 `openStatus`·`hoursStatus` 뿐).
- 여러 날 일정의 시안이 없다 — `design/` 은 홈 시안만.
- 화면 컴포넌트 테스트가 3개뿐.

## ④ 이 부서 일을 바꾸는 PRD 열린 질문 (답하지 않음)

- `travel-planner`: 1(기간) · 2(이름·정체성) · 3(첫 지역) · 4(공모전과의 관계)
- `place-db`: 4(「뜬다」의 신호)
