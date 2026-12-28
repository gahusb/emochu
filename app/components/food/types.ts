// shortcut: 임시 타입(지시서의 「함께 쓰는 형식」 그대로), engineering 의 lib/food-map.ts 가 합쳐지면 지우고 그것을 쓴다.
export type FoodGroup = '한식' | '중식' | '일식' | '양식' | '아시아' | '분식·간편식' | '치킨·피자·버거' | '카페·디저트' | '기타';

export interface FoodMapPlace {
  id: number;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  role: 'restaurant' | 'cafe';
  category: string | null;
  group: FoodGroup;
  status: '영업 중' | '미확인';
  lastCheckedOn: string | null;
  sourceName: string;
  sourceDate: string;
  pick: boolean;
}

export interface FoodMapResponse {
  places: FoodMapPlace[];
  sources: { name: string; attribution: string; asOf: string }[];
}
