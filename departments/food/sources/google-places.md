# Google Places API (New)

> 확인일 2026-12-16 · 약관 · 정책 · 필드 · 가격 공개 페이지만 읽었다(키 발급 · 호출 안 함). 법적 해석은 하지 않았다.

| 칸 | 내용 |
|---|---|
| 판정 | **불가** — 지금 구조(우리 DB 에 상태 저장 · 카카오 지도에 표시)로는 |
| 다루는 것 | **폐업 · 신규 · 인기** 모두 필드가 있다 — `businessStatus`(OPERATIONAL · CLOSED_TEMPORARILY · CLOSED_PERMANENTLY · FUTURE_OPENING), `movedPlaceId`(이전), `userRatingCount`, `priceLevel` · `priceRange`, 영업시간 |
| 접근 | API(REST) |
| 약관 | 일반 약관 **3.2.3(b) No Caching** — Service Specific Terms 가 허용한 것 외 캐시 금지. **3.2.3(a)(iii)** — 업체명 · 주소 · 리뷰 복사 · 저장 금지. **3.2.3(e) · Service Specific Terms 15.2** — Places 콘텐츠를 비(非)구글 지도에 사용 금지. **3.2.3(d)(iii)** — 목록 · 디렉터리 서비스에 사용 금지. 허용: **Service Specific Terms A.3** place_id 무기한 저장 · **15.3** 위경도 30일. 출처 표기 의무 있음(3.2.2(b)) |
| 갱신 주기 | 호출 시점 값(구글 쪽 갱신 주기 🟡 미확인) |
| 비용 | `businessStatus` = Place Details **Pro** — 월 5,000건 무료, 이후 1,000건당 $17.00(10만 건까지). IDs Only(`movedPlaceId` 포함)는 무료 · 무제한 |
| 정확도 근거 | 🟡 미확인 — 한국 커버리지에 대한 공식 언급을 찾지 못했다 |
| 출처 쪽 ID | 있음 — `place_id`(저장 허용) |
| URL | https://cloud.google.com/maps-platform/terms · https://cloud.google.com/maps-platform/terms/maps-service-terms (Last modified 2026-12-09) · https://developers.google.com/maps/documentation/places/web-service/policies · https://developers.google.com/maps/billing-and-pricing/pricing |

## 메모
- 공식 권장 방식은 「place_id 만 저장하고 필요할 때 새로 받는다」. 받아 온 `businessStatus` 를 우리 DB 의 `상태` 로 적어 두는 것은 허용 목록에 없다.
- 「내부 판정에만 쓰고 저장 · 표시하지 않는」 방식이 허용되는지는 해석 문제다 → 🟡 미확인, 법무 확인 없이 쓰지 않는다.

## 광고성일 수 있나 (인기 신호 `userRatingCount`)
그렇다 — 리뷰 수는 리뷰 이벤트로 부풀릴 수 있다. 쓰게 되더라도 한 시점의 값이 아니라 증가 속도를 보고, 다른 신호와 같이 올라야 인정한다.
