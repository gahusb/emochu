# 맛집 지도 탭 — 지시서 (engineering · design)

요구 = `docs/prds/food-map.md`(main 체크아웃, 미커밋 — `C:/Users/jaeoh/Desktop/workspace/emochu/docs/prds/food-map.md`).
운영 Supabase 에 `wk_food_places` 를 만들었다(2026-12-28, `018` 그대로, 아직 0행). 데이터는 박재오가 올린다.

## 두 부서가 함께 쓰는 형식

`GET /api/food-places` → 200

```ts
// lib/food-map.ts (engineering). 화면은 타입만 가져다 쓴다
export type FoodGroup = '한식' | '중식' | '일식' | '양식' | '아시아' | '분식·간편식' | '치킨·피자·버거' | '카페·디저트' | '기타';
export interface FoodMapPlace {
  id: number; name: string; address: string | null; lat: number; lng: number;
  role: 'restaurant' | 'cafe';
  category: string | null;      // 자료의 업종 이름 그대로
  group: FoodGroup;
  status: '영업 중' | '미확인';
  lastCheckedOn: string | null; // YYYY-MM-DD
  sourceName: string; sourceDate: string;
  pick: boolean;                // 유효한 emochu_pick = '고름'
}
export interface FoodMapResponse {
  places: FoodMapPlace[];
  sources: { name: string; attribution: string; asOf: string }[];  // 화면에 나온 가게들의 출처, 겹치지 않게
}
```

표가 없거나 비었거나 못 읽으면 503 + `{ places: [], sources: [], error: '…' }`(`app/api/festival/route.ts` 와 같은 방식, `no-store`).
형식을 바꿔야 하면 혼자 바꾸지 말고 나에게 알려 달라. 상대도 이 형식으로 만들고 있다.

## engineering
- 브랜치: `dept/engineering/food-service`. 지금 하는 ⑧ 을 끝낸 뒤 이어서 한다. 커밋은 따로.
- 쓰는 곳: `lib/food-map.ts` · `lib/food-places.ts`(출처 문구 칸 추가 등) · `app/api/food-places/route.ts` · 시험.
- 전체를 한 번에 준다. 3,771곳을 줄여 적으면 185KB 라 화면에서 거르는 편이 단순하다. 실제 응답 크기(압축 전후)를 재서 적는다. 압축 뒤 200KB 를 넘으면 알려 달라.
- 업종 → 묶음은 food 의 업종 분류표(`a2c0ee7` ③)를 따른다. 상가 업종 이름과 인허가 업태 이름이 섞여 있다. 묶음별 수와 「기타」에 떨어진 업종 이름을 보고에 적는다.
- CDN 캐시를 쓰되, 표를 비웠을 때 오래 남지 않게 10분 안쪽으로 한다.
- 시험: 폐업 · 휴업 · 후보 · 역할 없는 곳 · 좌표 없는 곳이 빠진다 / 기한이 지난 고른 표시는 false / 표를 못 읽으면 503 / 원장 사본으로 세면 3,771.

## design
- 브랜치: `dept/design/food-stop-card`(`5714ab3`)에서 `dept/design/food-map` 을 새로 딴다. API 가 나오기 전에는 위 형식의 가짜 응답으로 만든다. 타입은 임시로 두고 나중에 바꾼다.
- 쓰는 곳: `app/(pages)/food/page.tsx` · `app/components/food/**` · `BottomTabBar.tsx` · `GlobalHeader.tsx` · `KakaoSDK.tsx` · `app/sitemap.ts`(이번 일에 한해 배정).
- 다시 쓸 것: `naverMapSearchUrl` · `checkedLabel`(`course/result/dbPlace.ts`), `CourseMapPane` 의 SDK 기다리기와 실패 처리, 축제 탭의 빈 화면 · 오류 화면.
- 모바일은 지도와 목록을 함께 쓸 수 있어야 한다. 배치는 design 이 정한다. 3,771곳을 한꺼번에 그리지 않는다: 지도는 묶어서(카카오 `clusterer` 라이브러리를 SDK 주소에 더하면 된다), 목록은 보이는 만큼만.
- 묶음을 켜도 기존 코스 지도와 상세 지도가 그대로 뜨는지 본다.
- 하단 탭이 4개가 된다. 320 폭에서 글자가 겹치지 않는지 본다.
- 출처 두 가지(상가정보 · 인허가)와 기준일을 이 화면에 적는다. 푸터의 공사 출처 표기는 그대로 둔다.
- 확인: 네 폭 캡처, 390 에서 지도 → 목록 · 목록 → 지도 · 거르기 · 이름 검색 · 가게 상세 · 빈 결과 · API 503 · 지도 실패. 가짜 가게를 3,771곳쯤 넣었을 때 버벅이지 않는지. 카카오 키가 없는 환경이라 실제 지도를 못 봤으면 그렇게 적는다.

## 금지 (공통)
push · main 병합 · 운영 Supabase 접속 · AI 와 관광 API 호출 · `.env*` 읽기. 가게를 두고 하는 「맛집」 「인기」 「검증된」 문구(탭 · 메뉴 · 페이지 제목의 「맛집」은 박재오가 정한 이름이라 쓴다).

## 보고
바꾼 것(경로) · 검증 결과 · 안 한 것 · 정할 것.
