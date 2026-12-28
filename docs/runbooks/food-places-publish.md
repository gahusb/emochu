# 런북 — 동작구 맛집 표 올리기 (food-places-publish)

> 실행 = 박재오. 준비 · 검증 = 개발. 표 = 운영 Supabase 의 `wk_food_places`(마이그레이션 `018`).
> 장소 DB 원장(이 PC 의 `.place-db/main`)을 서비스가 읽는 표로 복사한다. 원장이 정본이고 표는 사본이다.
> 이 표에 문제가 생겨도 코스 생성은 멈추지 않는다. 표가 없거나 비면 지금처럼 공사 후보로 만든다.

1번은 끝났다(2026-12-28 운영에 적용, 0행). 2 → 3 → 4 순서로 한다. 다음부터도 원장을 점검한 뒤 2 → 3 → 4 를 한다.
이미 적용한 `018` 파일은 고치지 않는다. 표를 바꿔야 하면 `019` 를 새로 만든다.

## 준비 — 터미널 하나를 열고 끝까지 같은 창에서 한다

PowerShell 에서:

```powershell
cd C:\Users\jaeoh\orca\workspaces\emochu\engineering
$ref = "<프로젝트 ref>"
$env:NEXT_PUBLIC_SUPABASE_URL = "https://$ref.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = Read-Host "service_role 키"
```

- `<프로젝트 ref>` 는 Supabase 대시보드에서 **emochu 운영 프로젝트**를 연 주소 `supabase.com/dashboard/project/` 뒤의 20자다. `.env.local` 에서 복사하지 않는다. 옛 프로젝트를 가리킨 적이 있다.
- 키는 같은 프로젝트의 Settings → API Keys 에 있다. `Read-Host` 로 넣으면 명령 기록에 남지 않는다. 파일이나 채팅에 붙여 넣지 않는다.

## 1. 표 만들기 — 끝남 (2026-12-28)

다른 프로젝트에 새로 만들 때만 다시 한다.

1. 대시보드에서 **주소의 ref 가 위와 같은지** 보고 SQL Editor 를 연다.
2. `supabase/migrations/018_food_places.sql` 전체를 붙여 넣고 한 번에 실행한다.
3. `Success` 가 나오면 된다. 오류가 나면 전부 취소된 것이다. 메시지를 개발에 그대로 전한다.

`relation "wk_food_places" already exists` 는 이미 만들었다는 뜻이다. 2번으로 간다.

## 2. 미리보기

```powershell
node scripts/place-db/export-service.mjs --project $ref
```

아무것도 쓰지 않는다. 볼 것:

- `원장` 줄의 행 수와 상태별 수가 마지막 적재 리포트와 같은가. 처음이면 4,292행(영업 중 2,669 · 미확인 1,495 · 폐업 128)이다.
- `서비스 표` 줄이 처음이면 `0행 → 4292행 · 새로 4292`, 다음부터는 그 주에 바뀐 만큼만 나온다.

## 3. 올리기

먼저 원장 사본을 워크트리 밖에 둔다. 원장은 이 워크트리에만 있어서 워크트리를 지우면 장소 번호까지 사라진다.

```powershell
$backup = "$HOME\emochu-place-db\$(Get-Date -Format yyyy-MM-dd-HHmm)"
Copy-Item .place-db\main $backup -Recurse
node scripts/place-db/export-service.mjs --ledger $backup
```

마지막 명령의 `원장` 줄이 2번과 같은 행 수면 사본이 온전한 것이다. 그다음 올린다.

```powershell
node scripts/place-db/export-service.mjs --project $ref --write
```

`올렸다. 다시 세어 원장과 같은 것을 확인했다.` 가 나와야 끝이다.
한 번에 바뀌므로 중간에 끊겨도 옛 내용이 그대로 남는다. 끊겼으면 2번부터 다시 한다.

**거부하는 경우** — 억지로 넘기는 옵션은 없다. 개발에 알린다.

| 메시지 | 뜻 |
|---|---|
| `대상이 다르다` | 환경변수의 주소가 `--project` 와 다른 프로젝트다 |
| `마지막 점검이 멈춘 출처가 있어` | 원장 점검이 이상을 보고 멈춘 상태다 |
| `행 수가 … 로 줄었다` · `사라지는 행이 …` | 5% 넘게 준다. 원장은 폐업해도 행을 지우지 않으므로 정상이면 줄지 않는다 |
| `같은 번호인데 이름과 주소가 모두 다른 행` | 원장을 새로 만들어 번호가 바뀌었다. 저장된 코스가 가리키는 가게가 달라진다 |

🔴 한 번 올린 뒤에는 원장(`.place-db/main`)을 지우고 새로 만들지 않는다. 재점검은 같은 폴더에 `load-food.mjs` 를 다시 돌린다.

## 4. 확인

SQL Editor 에서:

```sql
SELECT status, count(*), max(source_as_of) AS 자료기준일 FROM public.wk_food_places GROUP BY status;

-- 넷 다 false 여야 한다(익명 · 로그인 사용자 차단)
SELECT has_table_privilege('anon', 'public.wk_food_places', 'SELECT') AS anon_표,
       has_table_privilege('authenticated', 'public.wk_food_places', 'SELECT') AS auth_표,
       has_function_privilege('anon', 'public.wk_replace_food_places(jsonb,boolean)', 'EXECUTE') AS anon_함수,
       has_function_privilege('authenticated', 'public.wk_replace_food_places(jsonb,boolean)', 'EXECUTE') AS auth_함수;
```

끝나면 창을 닫거나 `Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY` 로 키를 지운다.

## 5. 되돌리기

| 하고 싶은 것 | 방법 |
|---|---|
| 추천에서 바로 빼기(표는 남김) | SQL Editor 에서 `TRUNCATE public.wk_food_places;` — 배포 없이 지금 방식으로 돌아간다. 서버가 읽은 내용을 10분 동안 기억하므로 최대 10분 걸린다. 먹을 곳 지도 탭도 비며 최대 12분 걸린다 |
| 다시 켜기 | 2 → 3 |
| 원장을 잃었을 때 | `$HOME\emochu-place-db` 의 가장 최근 사본을 `.place-db\main` 으로 복사한다. 새로 만들지 않는다 |
| 표까지 없애기 | `supabase/rollback/018_food_places.sql` 전체를 실행한다. 새 표와 함수만 지운다 |

## 배포 전 AI 확인 (유료)

AI 가 장소 DB 번호(`db:123`)를 바꾸지 않고 돌려주는지 본다. 번호가 바뀌면 그 가게는 코스에서 빠진다.
모델은 `gemini-3.6-flash` 를 먼저 부르고, 안 되면 예비 모델 `gemini-3.5-flash-lite` 를 부른다. 두 모델을 따로 확인할 수 있다.
**박재오가 허락한 뒤에만 실행한다.** 원장의 임시 사본만 읽는다. Supabase 와 관광 API 는 부르지 않고 `.env*` 도 읽지 않는다.

먼저 돈이 들지 않는 가짜 응답으로 도는지 본다.

```powershell
npx vitest run --config scripts/db-id.config.ts
```

**평소 순서로** 실제로 부른다. 요청은 최대 4번이다.

```powershell
$env:GEMINI_API_KEY = Read-Host "Gemini 키"
$env:EMOCHU_DB_ID_LIVE = "1"
npx vitest run --config scripts/db-id.config.ts
Remove-Item Env:GEMINI_API_KEY, Env:EMOCHU_DB_ID_LIVE
```

**예비 모델만** 부른다. 첫 모델 요청은 보내지 않고 이 PC 에서 503 으로 처리하므로 실제 요청은 최대 2번이다.

```powershell
$env:GEMINI_API_KEY = Read-Host "Gemini 키"
$env:EMOCHU_DB_ID_LIVE = "1"
$env:EMOCHU_DB_ID_BACKUP = "1"
npx vitest run --config scripts/db-id.config.ts
Remove-Item Env:GEMINI_API_KEY, Env:EMOCHU_DB_ID_LIVE, Env:EMOCHU_DB_ID_BACKUP
```

`EMOCHU_DB_ID_LIVE` 를 빼면 예비 모델 방식도 가짜 응답으로 돌려 볼 수 있다.

- 응답을 한 번 받으면 더 부르지 않는다. 첫 모델이 오류를 내거나 12초 안에 답하지 않으면 예비 모델로 넘어간다.
- 예비 모델까지 503 으로 끝나면 2~3초 쉬고 503 을 준 모델만 한 번씩 더 부른다. 503 도 호출 한도에 들어간다.
- `답한모델` 이 확인하려던 모델인지 본다. `요청` 에는 모델마다 결과와 걸린 시간이 나온다.
- `AI가쓴글` 은 AI 가 쓴 제목 · 요약 · 장소별 설명을 고치지 않은 것이다. 예비 모델의 글이 쓸 만한지 여기서 본다.
- `방식` 이 `실제 Gemini`, `바뀐번호` 가 `[]`, `돌아온DB번호` 가 1 이상이고 `1 passed` 면 통과다.
- `확인하지 못한 것` 이라는 오류는 번호가 바뀌었다는 뜻이 아니다. 응답이 없었거나 AI 가 DB 가게를 고르지 않은 것이다. 다시 부르려면 다시 허락을 받는다.
- 볼거리 5곳은 시험용으로 넣은 것이라 코스의 질은 이것으로 판단하지 않는다. 한 번 통과한 것이 늘 그렇다는 뜻도 아니다.

## 미확인

- 운영 Supabase 에서 2.3MB 를 한 번에 받는지. 별도 Postgres(PGlite)에서는 0.2초 안에 끝났다. 크기나 시간 제한으로 실패하면 아무것도 바뀌지 않으니 메시지를 개발에 전한다.
