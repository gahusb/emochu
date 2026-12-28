# 지시서 — 장소 DB v2 후속: 판정 규칙 · 출처 목록 · 테마 · 신호 (tourism-data · food · destination-research · trip-planning)

> 매니저 → 4개 부서. 2026-12-16. engineering 스키마 v2(`dept/engineering/place-db-prep` `f1bfed6`)가 매니저 검증을 통과했다. 스키마에 **칸은 생겼고 채울 값은 데이터 부서가 정한다**고 남겨 둔 것들을 정한다.

## 읽는 법 (브랜치를 체크아웃하지 않는다)
```text
git show dept/engineering/place-db-prep:scripts/place-db/schema.sql
git show dept/engineering/place-db-prep:departments/engineering/reports/2026-12-16-place-db-사전준비.md
```
특히 `source_catalog`(표시 이름 · `attribution` · `url` · `license_note`) · `place_source.source_status` · `place.last_checked_on` · `place_signal`(`topic` · `signal` · `value_kind` · `unit` · `batch`) · `place_attribute`.

## 부서별로 정할 것
| 부서 | 정할 것 |
|---|---|
| tourism-data | ① 공사 두 출처(`tourapi.kor` · `tourapi.with`)의 `source_catalog` 행 확인 — 표기 문구 · 이용허락 메모가 맞나 ② **「공사 목록에 다시 보임」을 `영업 중` 확인(`last_checked_on` 갱신)으로 칠지** — 공사 데이터가 폐업을 얼마나 빨리 지우는지 근거가 있나(없으면 「미확인」) ③ 공사 출처의 `last_checked_on` 갱신 규칙 초안 |
| food | ① **카페 판정 규칙** — 공사 39(지금 엔진 = cat3 `A05020900` + 이름 키워드, `lib/weekend-ai.ts:523`) · 인허가 휴게음식점 · 상가 업종 각각 ② 인허가 · 상가의 **업종 → `kind` 판정 규칙** ③ 음식 출처(`localdata.food.general` · `localdata.food.rest` · `sbiz.store` 등)의 `source_catalog` 행 ④ 음식 쪽 **테마 이름 목록**(예: 칼국수) · 신호 종류 · 단위 ⑤ 음식 출처의 `last_checked_on` 갱신 규칙(인허가 영업상태를 어떻게 쓰나) |
| destination-research | ① 여행지 출처(`research.destination` · 지자체 공지 · 관광통계 등)의 `source_catalog` 행 ② 여행 **테마 이름 목록**(예: 단풍 · 캠핑) — food 와 겹치지 않게 경계 ③ 신호 종류 · 단위(예: 관광자원통계 「방문객수」의 기간 · 단위) · 절대/상대 구분 ④ 리서치 후보의 `last_checked_on` 갱신 규칙 |
| trip-planning | ① 엔진이 **가격대 · 대표 메뉴 · 동반 적합성**을 쓸지 — 쓰면 어떤 값(`place_attribute.attr` 이름 · 값 형식)이 필요한가, 안 쓰면 이유 ② 계획 쪽에서 본 `last_checked_on` 의미 — 「영업 중 확인」이 얼마나 오래돼도 후보로 쓸 수 있나는 PRD 질문 6 이라 **의견만**(결정 아님) |

- 출처 목록 행은 `source` · `display_name` · `attribution` · `url` · `license_note`(근거 문서 경로) 다섯 칸 모양으로 적는다. 표기 문구 · 약관은 공개 문서로 확인한 것만, 아니면 「미확인」.
- 테마 이름은 짧은 한국어 단어로, 겹치면 매니저가 정리한다.
- SQL 은 고치지 않는다(engineering 몫) — 값과 규칙을 문서로.

## 만들 것
`departments/<부서>/` 안에 노트 하나(`reports/` 또는 `specs/`, 부서 구조서 따름). 항목마다 `제안` · `근거(경로 · 출처 · 확인일)` · `미확인` · `박재오가 정할 것`.

## 3단 조건
- **완료** — 노트를 `dept/<부서>/desk` 에 커밋(승인 창, 먼저 `git merge main`) + 매니저에게 `merge_ready`.
- **금지** — `scripts/` · 다른 부서 폴더 · `app/` · `lib/` 변경 X · 관광 API 실호출 X · 가입 · 키 발급 · 수집 · 본문 복제 X(공개 웹 읽기만) · `.env*` X · push X.
- **검증** — 노트가 가리키는 칸 이름이 schema.sql 에 실제로 있다(`git show … | grep` 결과를 메일에) · `git diff --stat main...HEAD` 가 내 폴더뿐.

## 보고 (merge_ready 메일)
정한 것 한 줄씩 · 미확인 · 박재오가 정할 것 · 다른 부서에 요청. 막히면 `--type question` — 매니저 `orca_session_id:fa921c22-b010-4eb1-980d-8b750d851119`.
