# 한국관광데이터 관리 — 하네스 구조안

> 2026-12-16. 지금 굴러가는 것과 **제안**을 나눠 적는다. 제안은 박재오 · 매니저가 정하기 전까지 적용하지 않는다.

## ① 반복할 일

| # | 일 | 주기 | 상태 |
|---|---|---|---|
| 1 | TourAPI 11개 상태 점검 · 폐기 경보 | 하루 1회 이하 · 수동 | 있음(`loops/tourapi-watch/`) |
| 2 | 무장애 API 상태 확인 | 1 과 같이 | `loops/submission-check/` 에 걸쳐 있음 |
| 3 | 분류 코드 매핑 대조 — 공사 코드표 ↔ 우리 정적 표 5곳 | 분기 · 공사 공지 때 | 없음 |
| 4 | 공식 데이터 변화 추적(신규 · 사라짐 · 수정) | 장소 DB 생긴 뒤 | 없음(기준선 없음) |
| 5 | 이용 규정 확인(출처 표기 · 저장 범위 · 폐기 공지) | 분기 · 공지 때 | 없음 |
| 6 | 다른 부서 제보의 공식 데이터 대조(있음 · 없음 · 다름) | 요청 때 | 없음 |

## ② 각 일의 검증

1. `node loops/tourapi-watch/smoke.mjs` → 종료 코드 · 리포트 표 · `LOOP_INSTRUCTIONS.md` 「Verification Checklist」 6개. 검증자 `.claude/agents/verifier.md`(Loop 이름 `tourapi-watch` 를 넘긴다).
2. `node loops/submission-check/check.mjs` 의 `barrier-free` 항목.
3. 매핑표 행마다 근거(오퍼레이션 · 확인일). 우리 쪽 코드가 실제로 있는지 `grep`.
4. 표본 N건을 출처에서 다시 조회(스크립트로). 대량 변화면 멈추고 보고(`place-freshness` 금지 항목).
5. 출처 URL · 확인일 · 원문 위치. 없으면 「미확인」.
6. 대조 결과에 `contentId` · 조회 오퍼레이션 · 확인일.

## ③ 부서 폴더 하위 구조 — 필요해질 때만 만든다

```text
departments/tourism-data/
├── AGENTS.md · STRUCTURE.md · HARNESS.md
├── mappings/   ← 일 3 (첫 매핑표를 쓸 때)
├── reports/    ← 일 4 · 6 (YYYY-MM-DD-<주제>.md)
└── rules/      ← 일 5 (규정 메모 · 출처 · 확인일)
```

지금은 만들지 않았다 — 빈 폴더를 두지 않는다.

## ④ 부서 밖 하네스 제안

- **`loops/tourapi-watch/`**(우리 쓰는 곳이지만 이번 지시가 막아 손대지 않음 — 다음 run 에서):
  - `TASK.md` · `LOOP_INSTRUCTIONS.md` 의 「`areaCode2`·`categoryCode2` 를 아직 사용 중 · FAIL 이면 서비스가 곧 깨진다」를 사실에 맞게 — 런타임 호출 없음, 영향은 「활용 12개」 신고와 정적 코드표 갱신 근거.
  - `PROGRESS.md` 「Open Items」 · 「Blockers」를 9/21 결과로 정리.
  - smoke 가 남기는 `totalCount` 요약을 git 추적되는 한 줄 파일로(변화 추적 기준선). 키 마스킹 규칙 그대로.
- **`.claude/agents/tourism-data.md`** — 지금 그대로 충분하다(지침서를 가리킴). 바꿀 것 없음.
- **skill** — `tourapi-watch` 스킬이 이미 있다. 새 skill 없음.
- **런북** — `docs/runbooks/place-freshness.md` 의 「공식 데이터」 단계 명령은 장소 DB 가 생긴 뒤 채운다. 지금 새 런북 없음.
- **개발 소유 코드**(제안만): smoke 의 환경 실패(EACCES 등)와 API 응답 실패를 다른 판정으로(`PROGRESS.md` 「Needs Human Review」). `smoke.mjs` 는 우리 쓰는 곳이라 우리가 고칠 수 있다 — 매니저 배정 시.

## ⑤ 매니저에게

**다른 부서에 요청**
- 개발: 장소 DB 스키마를 그릴 때 공식 출처 필드 정의(`contentId` · `contenttypeid` · `cat1~3` · `modifiedtime` · `firstimage` 원본 URL 여부)를 우리에게 먼저 물어 달라.
- 여행 계획: 계획에 필요한 장소 속성 목록을 주면 채움률을 재겠다.

**박재오가 정할 것**
- 저장 · 재가공 범위 확인(`place-db` 열린 질문 1)을 위한 **웹 조사 run** 을 열지 — 이번엔 웹 조사가 금지였다.
- smoke 의 정기 실행 여부 — `PROGRESS.md` 는 손 실행 2/5 에서 멈췄고 스케줄 미등록. 재심사 기간(호출 이력 = 심사 근거)에 정기로 돌릴지.
- ④ 의 `loops/tourapi-watch/` 문구 정리를 다음 run 으로 맡길지.

**루트 `AGENTS.md` 와의 어긋남** — 없음.
