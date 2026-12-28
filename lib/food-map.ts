// 먹을 곳 지도 탭의 응답 형식과 변환. 화면(app/components/food)은 타입만 가져다 쓴다.
import type { FoodPlace } from './food-places';

export type FoodGroup = '한식' | '중식' | '일식' | '양식' | '아시아' | '분식·간편식' | '치킨·피자·버거' | '카페·디저트' | '기타';

export interface FoodMapPlace {
  id: number;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  role: 'restaurant' | 'cafe';
  /** 자료의 업종 이름 그대로 */
  category: string | null;
  group: FoodGroup;
  status: '영업 중' | '미확인';
  lastCheckedOn: string | null;
  sourceName: string;
  sourceDate: string;
  /** 박재오가 직접 고른 곳이고 오늘 유효한가 */
  pick: boolean;
}

export interface FoodMapResponse {
  places: FoodMapPlace[];
  /** 위 가게들의 출처. 같은 출처는 한 번만 */
  sources: { name: string; attribution: string; asOf: string }[];
}

// 앞줄 = 상가 소분류(업종코드 I2 의 중분류를 따름), 뒷줄 = 인허가 업태. 나누는 기준은 food 의 업종 분류표(a2c0ee7 ③)다.
const CATEGORIES: Partial<Record<FoodGroup, string[]>> = {
  '한식': ['백반/한정식', '국/탕/찌개류', '족발/보쌈', '전/부침개', '국수/칼국수', '냉면/밀면', '돼지고기 구이/찜', '소고기 구이/찜', '곱창 전골/구이', '닭/오리고기 구이/찜', '횟집', '해산물 구이/찜', '복 요리 전문', '기타 한식 음식점',
    '한식', '식육(숯불구이)', '탕류(보신용)', '냉면집', '복어취급'],
  '중식': ['중국집', '마라탕/훠궈',
    '중국식'],
  '일식': ['일식 회/초밥', '일식 카레/돈가스/덮밥', '일식 면 요리', '기타 일식 음식점',
    '일식'],
  '양식': ['경양식', '파스타/스테이크', '패밀리레스토랑', '기타 서양식 음식점',
    '패밀리레스트랑'],
  '아시아': ['베트남식 전문', '기타 동남아식 전문',
    '외국음식전문점(인도,태국등)'],
  '분식·간편식': ['김밥/만두/분식', '토스트/샌드위치/샐러드',
    '분식', '김밥(도시락)'],
  '치킨·피자·버거': ['치킨', '피자', '버거',
    '통닭(치킨)', '패스트푸드'],
};
const GROUP_OF = new Map(Object.entries(CATEGORIES).flatMap(([group, names]) => names.map(name => [name, group as FoodGroup] as const)));

const round = (deg: number) => Math.round(deg * 1e6) / 1e6; // 0.1m. 응답 크기를 줄인다

/** 그날 유효한 속성 값 */
export function attributeOn(place: FoodPlace | undefined, name: string, date: string): string | undefined {
  const a = place?.attributes[name];
  return a && (!a.validFrom || a.validFrom <= date) && (!a.validTo || a.validTo >= date) ? a.value : undefined;
}

/** 표 전체에서 지도에 낼 곳만. 폐업 · 휴업 · 후보, 역할이 빈 곳, 좌표가 없는 곳은 뺀다. 끼니 규칙(치킨 · 피자)은 코스에만 쓰므로 여기서는 거르지 않는다. */
export function toFoodMap(rows: FoodPlace[], today: string): FoodMapResponse {
  const sources = new Map<string, FoodMapResponse['sources'][number]>();
  const places = rows.flatMap((p): FoodMapPlace[] => {
    if ((p.status !== '영업 중' && p.status !== '미확인') || !p.spot_role || p.lat === null || p.lng === null) return [];
    const seen = sources.get(p.source_name);
    // 옛 기준일로 남은 가게가 섞이면 가장 최근 기준일을 적는다. 가게마다의 기준일은 sourceDate 에 있다.
    if (!seen || seen.asOf < p.source_as_of) sources.set(p.source_name, { name: p.source_name, attribution: p.source_attribution, asOf: p.source_as_of });
    return [{
      id: p.id, name: p.name, address: p.address, lat: round(p.lat), lng: round(p.lng), role: p.spot_role, category: p.category,
      group: p.spot_role === 'cafe' ? '카페·디저트' : GROUP_OF.get(p.category ?? '') ?? '기타',
      status: p.status, lastCheckedOn: p.last_checked_on, sourceName: p.source_name, sourceDate: p.source_as_of,
      pick: attributeOn(p, 'emochu_pick', today) === '고름',
    }];
  });
  return { places, sources: [...sources.values()] };
}
