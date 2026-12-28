// 식사 · 카페 자리 고르기 — 장소 DB 가 있는 지역(지금은 동작구)에서만 쓴다.
// 규칙 = dept/trip-planning/desk 의 departments/trip-planning/specs/2026-12-28-식사-자리-추천-규칙.md ②③④
// 배점 · 거리는 그 명세의 첫 제안값이다. 여기서 따로 고치지 않는다.
import { classifySpotRole, facilityBonus, haversineKm, roleSlots, scoreAndRankCandidates, type ScoredSpot } from './weekend-ai';
import type { FoodPlace } from './food-places';
import { earliestOperatingStart, parseOperatingWindow } from './operating-window';
import { getTripDates } from './trip-context';
import { isDbOnly, type Companion, type CourseStop, type DbPlace, type Duration, type Feeling, type Preference, type VisitDay, type WeekendWeather } from './weekend-types';
import type { Element5 } from './saju';

type FoodRole = 'restaurant' | 'cafe';
interface Point { lat: number; lng: number }
interface Trip { companion?: Companion; duration: Duration; dates: string[] }

const AREA = '동작구';
// 적재한 가게 좌표의 범위에 약 300m 를 더한 상자. 표를 읽을지 말지만 정한다.
const AREA_BOX = { lat: [37.473, 37.519], lng: [126.901, 126.986] };
const INSIDE_KM = 0.3;      // shortcut: 구 경계 자료가 없어 「가게에서 300m 안」을 동작구 안으로 본다. 경계 자료가 생기면 바꾼다
const MAX_KM = 3;
const FULL_SCORE_KM = 0.5;
const REPAIR_LIMIT = 20;

const isFood = (spot: ScoredSpot) => ['restaurant', 'cafe'].includes(classifySpotRole(spot));
const inArea = (spot: { addr1?: string }) => spot.addr1?.includes(AREA) ?? false;
const kmTo = (spot: ScoredSpot, p: Point) => haversineKm(spot.latitude, spot.longitude, p.lat, p.lng);

/** 장소 DB 를 읽어 볼 만한 요청인가. false 면 표를 읽지 않고 지금 방식 그대로 간다. */
export function mayUseFoodPlaces(origin: Point, spots: { addr1?: string }[]): boolean {
  const inBox = origin.lat >= AREA_BOX.lat[0] && origin.lat <= AREA_BOX.lat[1] && origin.lng >= AREA_BOX.lng[0] && origin.lng <= AREA_BOX.lng[1];
  return inBox || spots.some(inArea);
}

/** 그 지점이 장소 DB 지역 안인가. */
export const isInsideArea = (p: Point, places: FoodPlace[]) => places.some(f => f.lat !== null && f.lng !== null && haversineKm(p.lat, p.lng, f.lat, f.lng) <= INSIDE_KM);

// ─── 공사 후보와 맞추기 ───

const plainName = (name: string) => name.replace(/\([^)]*\)|\[[^\]]*\]|\s/g, '');
const STATUS_ORDER: FoodPlace['status'][] = ['영업 중', '미확인', '휴업', '폐업'];

function findSame(spot: ScoredSpot, places: FoodPlace[]): FoodPlace | undefined {
  const linked = places.filter(f => f.tour_content_id === spot.contentId);
  const same = linked.length ? linked : places.filter(f => f.lat !== null && f.lng !== null
    && plainName(f.name) === plainName(spot.title) && haversineKm(spot.latitude, spot.longitude, f.lat, f.lng) <= 0.1);
  // 같은 자리에서 폐업하고 다시 낸 가게는 영업 중인 쪽을 본다. 「후보」는 확인 전이라 맞추지 않는다.
  return same.filter(f => f.status !== '후보').sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status))[0];
}

/** 공사 음식 후보를 장소 DB 와 맞춘다. closed 는 어디에도 쓰지 않고, onlyTour 는 동작구인데 DB 에 없는 곳이다. */
export function matchTourFoods(spots: ScoredSpot[], places: FoodPlace[]) {
  const usable: ScoredSpot[] = [], closed: ScoredSpot[] = [], onlyTour: ScoredSpot[] = [];
  for (const spot of spots) {
    const db = findSame(spot, places);
    if (db?.status === '폐업' || db?.status === '휴업') closed.push(spot);
    else if (db) usable.push({ ...spot, db });
    else if (inArea(spot)) onlyTour.push(spot);
    else usable.push(spot);
  }
  return { usable, closed, onlyTour };
}

const fromPlace = (f: FoodPlace & { lat: number; lng: number; spot_role: FoodRole }, origin: Point): ScoredSpot => ({
  contentId: `db:${f.id}`, contentTypeId: 39, title: f.name, addr1: f.address ?? '',
  // 공통 점수식이 분류를 본다. 메모리에서만 채운 값이고 공사 분류가 아니다.
  cat1: 'A05', cat2: 'A0502', cat3: f.spot_role === 'cafe' ? 'A05020900' : '',
  latitude: f.lat, longitude: f.lng, distanceKm: haversineKm(origin.lat, origin.lng, f.lat, f.lng), score: 0,
  role: f.spot_role, db: f,
});

// ─── 거르기 · 점수 ───

/** 그 역할이 코스에서 들어가는 시간대(분). 음식점은 점심 · 저녁, 카페는 낮. */
const visitWindows = (role: FoodRole, duration: Duration): [number, number, number][] => role === 'cafe'
  ? [[720, 1080, 40]]
  : [[660, 840, 60], ...(duration === 'full_day' || duration === 'overnight' ? [[1020, 1200, 60] as [number, number, number]] : [])];

const fitsHours = (spot: ScoredSpot, role: FoodRole, duration: Duration) =>
  visitWindows(role, duration).some(([from, to, stay]) => earliestOperatingStart(spot.usetime, from, to, stay));

const attr = (f: FoodPlace | undefined, name: string, date: string) => {
  const a = f?.attributes[name];
  return a && (!a.validTo || a.validTo >= date) ? a.value : undefined;
};

function licensedRecently(f: FoodPlace | undefined, date: string): boolean {
  if (!f?.licensed_on || f.licensed_on > date) return false;
  const since = new Date(`${date}T00:00:00Z`);
  since.setUTCMonth(since.getUTCMonth() - 6);
  return f.licensed_on >= since.toISOString().slice(0, 10);
}

function foodScore(spot: ScoredSpot, role: FoodRole, km: number, trip: Trip): number {
  const near = km <= FULL_SCORE_KM ? 40 : 40 * (MAX_KM - km) / (MAX_KM - FULL_SCORE_KM);
  const hours = parseOperatingWindow(spot.usetime) && fitsHours(spot, role, trip.duration) ? 10 : 0;
  const known = (licensedRecently(spot.db, trip.dates[0]) ? 8 : 0)
    + (attr(spot.db, 'good_price', trip.dates[0]) ? 6 : 0) + (attr(spot.db, 'food_safety_grade', trip.dates[0]) ? 4 : 0);
  return near + (trip.companion ? facilityBonus(spot, trip.companion) : 0) + hours + Math.min(12, known);
}

interface Ranked { spot: ScoredSpot; anchor: number }

/** 한 역할의 후보를 거르고 점수순으로 놓는다. 비면 부르는 쪽이 지금 방식으로 돌아간다. */
function rankRole(role: FoodRole, spots: ScoredSpot[], anchors: Point[], trip: Trip): Ranked[] {
  const weekdays = trip.dates.map(d => new Date(`${d}T00:00:00Z`).getUTCDay());
  const kept = spots.flatMap(spot => {
    if (weekdays.length && weekdays.every(d => spot.closedWeekdays?.includes(d))) return [];
    if (!fitsHours(spot, role, trip.duration)) return [];
    if (trip.companion === 'family' && attr(spot.db, 'kids_allowed', trip.dates[0]) === 'false') return [];
    const distances = anchors.map(a => kmTo(spot, a));
    const km = Math.min(...distances);
    return km <= MAX_KM ? [{ spot: { ...spot, score: foodScore(spot, role, km, trip) }, anchor: distances.indexOf(km) }] : [];
  });
  const unsure = (r: Ranked) => Number(r.spot.db?.status === '미확인');
  const list = kept.some(r => r.spot.db?.status === '영업 중') ? kept.filter(r => !unsure(r)) : kept;
  return list.sort((a, b) => unsure(a) - unsure(b) || b.spot.score - a.spot.score
    || (b.spot.db?.last_checked_on ?? '').localeCompare(a.spot.db?.last_checked_on ?? '')
    || (a.spot.db?.id ?? Infinity) - (b.spot.db?.id ?? Infinity) || a.spot.contentId.localeCompare(b.spot.contentId));
}

/** 점수순에서 n 곳. 가장 가까운 기준점이 다른 곳 → 업종이 다른 곳을 먼저 골라 점심과 저녁이 몰리지 않게 한다. */
function pickSpread(ranked: Ranked[], n: number): ScoredSpot[] {
  const rest = [...ranked], picked: Ranked[] = [];
  const kind = (r: Ranked) => r.spot.db?.category ?? r.spot.cat3;
  while (picked.length < n && rest.length) {
    const cost = (r: Ranked) => (r.spot.db?.status === '미확인' ? 4 : 0) + (picked.some(p => p.anchor === r.anchor) ? 2 : 0) + (picked.some(p => kind(p) === kind(r)) ? 1 : 0);
    const best = rest.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    picked.push(best);
    rest.splice(rest.indexOf(best), 1);
  }
  return picked.map(p => p.spot);
}

function rankFoods(tourFoods: ScoredSpot[], places: FoodPlace[], anchors: Point[], origin: Point, trip: Trip) {
  const { usable, closed, onlyTour } = matchTourFoods(tourFoods, places);
  const taken = new Set(usable.flatMap(s => s.db ? [s.db.id] : []));
  const fromDb = places.flatMap(f => f.lat !== null && f.lng !== null && f.spot_role && (f.status === '영업 중' || f.status === '미확인') && !taken.has(f.id)
    ? [fromPlace({ ...f, lat: f.lat, lng: f.lng, spot_role: f.spot_role }, origin)] : []);
  const rank = (role: FoodRole) => {
    const of = (spots: ScoredSpot[]) => spots.filter(s => classifySpotRole(s) === role);
    const list = rankRole(role, of([...usable, ...fromDb]), anchors, trip);
    // 그 역할의 DB 가게가 하나도 없을 때만, 동작구인데 공사에만 있는 곳을 쓴다.
    return list.some(r => r.spot.db) ? list : rankRole(role, of([...usable, ...onlyTour]), anchors, trip);
  };
  return { restaurant: rank('restaurant'), cafe: rank('cafe'), closed, onlyTour };
}

// ─── 코스 생성 ───

export interface FoodSelection { candidates: ScoredSpot[]; repairCandidates: ScoredSpot[]; note: string }

export interface SelectInput {
  /** 지금 방식으로 고른 목록. 동작구와 관계없으면 이것을 그대로 돌려준다. */
  ranked: ScoredSpot[];
  candidates: ScoredSpot[];
  places: FoodPlace[];
  departure: Point;
  preferences: Preference[];
  companion: Companion;
  duration: Duration;
  weather: WeekendWeather;
  feeling?: Feeling;
  visitDay?: VisitDay;
  todayElement?: Element5;
}

export function selectWithFoodPlaces(input: SelectInput, now = new Date()): FoodSelection {
  const { ranked, candidates, places, departure, duration } = input;
  const tourFoods = candidates.filter(isFood);
  const others = candidates.filter(s => !isFood(s));

  if (!isInsideArea(departure, places) && !ranked.some(inArea)) {
    // 이 코스는 동작구가 아니다. 다만 보완용 목록의 동작구 식당은 DB 로 확인된 곳만 남긴다.
    const { closed, onlyTour } = matchTourFoods(tourFoods, places);
    const drop = new Set([...closed, ...onlyTour].map(s => s.contentId));
    return { candidates: ranked, repairCandidates: drop.size ? candidates.filter(s => !drop.has(s.contentId)) : candidates, note: 'outside' };
  }

  // 관광 · 문화를 먼저 정하고, 그곳들과 출발지에서 가까운 식당을 고른다.
  const slots = roleSlots(duration, input.feeling);
  const total = Object.values(slots).reduce((a, b) => a + b, 0);
  const rankedOthers = scoreAndRankCandidates(others, input.preferences, input.companion, duration, input.weather, input.feeling, input.visitDay, input.todayElement);
  const anchorSpots = rankedOthers.slice(0, total - slots.restaurant - slots.cafe);
  const anchors = [departure, ...anchorSpots.map(s => ({ lat: s.latitude, lng: s.longitude }))];
  const trip: Trip = { companion: input.companion, duration, dates: getTripDates(duration, input.visitDay, now) };
  const food = rankFoods(tourFoods, places, anchors, departure, trip);

  const closedIds = new Set(food.closed.map(s => s.contentId));
  // 3km 안에 아무 곳도 없으면 그 역할만 지금 방식의 공사 후보를 쓴다. 폐업한 곳은 여기서도 뺀다.
  const legacy = (from: ScoredSpot[], role: FoodRole) => from.filter(s => classifySpotRole(s) === role && !closedIds.has(s.contentId));
  const pick = (role: FoodRole) => food[role].length
    ? (role === 'restaurant' ? pickSpread(food.restaurant, slots.restaurant) : food.cafe.slice(0, slots.cafe).map(r => r.spot))
    : legacy(ranked, role).slice(0, slots[role]);
  const spare = (role: FoodRole) => food[role].length ? food[role].slice(0, REPAIR_LIMIT).map(r => r.spot) : legacy(candidates, role);

  const picked = [...pick('restaurant'), ...pick('cafe')];
  const count = (role: FoodRole) => `${food[role].length}${food[role].length ? '' : '(공사 후보로 진행)'}`;
  return {
    candidates: [...rankedOthers.slice(0, total - picked.length), ...picked],
    repairCandidates: [...others, ...spare('restaurant'), ...spare('cafe')],
    note: `음식점 ${count('restaurant')} · 카페 ${count('cafe')} · 보낸 ${picked.length}곳 중 DB ${picked.filter(s => s.db).length} · 미확인 상태 ${picked.filter(s => s.db?.status === '미확인').length} · 폐업이라 뺀 공사 ${food.closed.length} · 동작구인데 DB 에 없는 공사 ${food.onlyTour.length}`,
  };
}

/** 「바꾸기」 후보. 바꾸려는 자리가 기준점이다. null 이면 지금 방식의 목록을 그대로 쓴다. */
export function alternativeFoods(tourFoods: ScoredSpot[], role: FoodRole, target: Point, places: FoodPlace[], exclude: Set<string>, trip: Trip): ScoredSpot[] | null {
  if (!isInsideArea(target, places)) return null;
  const list = rankFoods(tourFoods, places, [target], target, trip)[role].map(r => r.spot).filter(s => !exclude.has(s.contentId) && !(s.db && exclude.has(`db:${s.db.id}`)));
  return list.length ? list : null;
}

// ─── 추천 이유 ───

const DISTANCE_REASON = /에서 직선으로 약 [\d.]+k?m 거리예요\.$/;

/** 마지막 한글의 받침. 0 = 없음, 8 = ㄹ */
const finalConsonant = (text: string) => {
  const last = text.match(/[가-힣]/g)?.at(-1);
  return last ? (last.charCodeAt(0) - 0xac00) % 28 : 0;
};

interface From { name: string; lat: number; lng: number }

function distanceReason(from: From, to: { latitude: number; longitude: number }): string {
  const meters = Math.max(10, Math.round(haversineKm(from.lat, from.lng, to.latitude, to.longitude) * 100) * 10);
  return `${from.name}에서 직선으로 약 ${meters < 1000 ? `${meters}m` : `${(meters / 1000).toFixed(1)}km`} 거리예요.`;
}

/** 화면에 붙는 값. 문장은 여기 있는 틀로만 만든다 — AI 는 이 가게를 이름 · 업종 · 위치밖에 모른다. */
export function toDbPlace(spot: ScoredSpot & { db: FoodPlace }, from: From, trip: Pick<Trip, 'companion' | 'dates'>): DbPlace {
  const { db } = spot, date = trip.dates[0];
  const dish = attr(db, 'main_dish', date)?.replace(/\s외$/, '').trim();
  // 「기타」류는 업종을 모른다는 뜻이라 이유가 되지 않는다.
  const category = db.category && !/^기타|^일반조리판매$/.test(db.category) ? db.category : undefined;
  const batchim = category ? finalConsonant(category) : 0;
  const reasons = [
    trip.companion === 'family' && spot.facilities?.kidsFacility && '키즈시설이 있다고 안내된 곳이에요.',
    dish && !dish.includes('?') && `대표 메뉴에 ${dish}${finalConsonant(dish) ? '이' : '가'} 있어요.`,
    attr(db, 'good_price', date) && '행정안전부 착한가격업소 목록에 있는 곳이에요.',
    licensedRecently(db, date) && `${Number(db.licensed_on!.slice(0, 4))}년 ${Number(db.licensed_on!.slice(5, 7))}월에 인허가를 받은 곳이에요.`,
    attr(db, 'food_safety_grade', date) && '식품안심업소로 지정된 곳이에요.',
    distanceReason(from, spot),
    category && `${db.source_name.includes('상가') ? '상가정보' : '인허가 정보'}에 ${category}${batchim && batchim !== 8 ? '으로' : '로'} 등록된 곳이에요.`,
  ].filter((r): r is string => Boolean(r)).slice(0, 2);
  return {
    id: db.id, sourceName: db.source_name, sourceDate: db.source_as_of, lastCheckedOn: db.last_checked_on ?? undefined, category, reasons,
    area: db.address?.match(/(?:^|\s)([가-힣]+구)(?=\s|$)/)?.[1],
  };
}

/** 순서가 바뀐 뒤 「앞 장소에서 약 N m」를 새 앞 장소로 고친다. departure 를 모르면 첫 장소의 거리 문장은 뺀다. */
export function refreshDistanceReasons(stops: CourseStop[], departure?: Point): CourseStop[] {
  return stops.map((stop, i) => {
    if (!stop.dbPlace) return stop;
    const prev = stops[i - 1];
    const from = prev ? { name: prev.title, lat: prev.latitude, lng: prev.longitude } : departure && { name: '출발지', ...departure };
    const reasons = stop.dbPlace.reasons.flatMap(r => !DISTANCE_REASON.test(r) ? [r] : from ? [distanceReason(from, stop)] : []);
    return { ...stop, dbPlace: { ...stop.dbPlace, reasons }, ...(isDbOnly(stop.contentId) ? { description: reasons.join(' ') } : {}) };
  });
}
