# 네이버 검색 API — 지역(local)

> 확인일 2026-12-16 · `developers.naver.com` 은 fetch 가 막혀 읽지 못했다. 네이버 공식 GitHub 저장소 `naver/naver-openapi-guide` 의 문서로 확인했다(문서 날짜 미표기).

| 칸 | 내용 |
|---|---|
| 판정 | **불가**(기능) · 약관 **미확인** |
| 다루는 것 | 「지금 검색되나」뿐. 영업 여부 필드 없음 |
| 접근 | API(REST) |
| 약관 | 🟡 미확인 — 이용약관 페이지를 열지 못했고, 저장소의 `apiterms.md` 는 약관이 아니라 용어 정리다 |
| 갱신 주기 | 🟡 미확인 |
| 비용 | 검색 API 전체 하루 25,000회. 요금 언급 없음(「무료」 문구도 없음) |
| 정확도 근거 | 🟡 미확인 |
| 출처 쪽 ID | **없음** — 필드: title · link · category · description · telephone(빈 값) · address · roadAddress · mapx · mapy |
| URL | https://github.com/naver/naver-openapi-guide/blob/master/ko/service-apis/search/local/local.md |

## 메모
- `display` 최대값이 문서 안에서 5(파라미터 표)와 1~100(오류 코드 표)으로 어긋난다. 어느 쪽이든 고유 ID 가 없어 「같은 가게를 다시 찾았나」를 가릴 수 없다 → 폐업 · 신규 비교 소스로 부적합.
- 약관 확인은 박재오가 브라우저로 `developers.naver.com` 약관을 열어 보는 것이 가장 빠르다.
