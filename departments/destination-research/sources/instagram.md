# 인스타그램 해시태그 (Meta)

> 확인일 2026-12-16 · 판정 **불가**

| 칸 | 내용 | 출처 |
|---|---|---|
| 무엇 | 해시태그 · 게시물 언급량 | — |
| 다루는 것 | 인기(「요즘 뜨는 곳」의 흔한 근거) | — |
| 접근 | 스크래핑: **금지** — Platform API 밖 자동 수집은 사전 서면 허가 없이는 안 된다(Facebook 약관 3.2.3 인용). API: Instagram Business · Creator 계정 + App Review(`Instagram Public Content Access` · `instagram_basic`), 7일에 고유 해시태그 30개 | https://developers.facebook.com/documentation/development/terms-and-policies/automated-data-collection · https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search |
| 약관 | Platform Terms 3.a.viii 개발자 문서가 허용한 목적 외 처리 금지 · 12.l 「집계 · 파생 데이터도 플랫폼 데이터」 · 3.d.i 사업상 필요가 없어지면 삭제 → 장소 인기 DB 로 쌓아 두기 어렵다. 인스타그램 이용약관 본문은 읽지 못했다 | https://developers.facebook.com/terms |
| 갱신 주기 | — | — |
| 비용 | API 무료로 보이나 미확인 | — |
| 정확도 근거 | 협찬 · 체험단 게시물이 섞인다 | — |
| 출처 쪽 ID | 게시물 id(API) | hashtag-search 문서 |

**광고성?** 높다. `#광고` · 협찬 표시에 기대야 하는데 표시하지 않은 글은 거를 수 없다 → 단독 근거로 쓰지 않는다. API 경로도 30개/7일이면 전국 신호로는 모자란다.
