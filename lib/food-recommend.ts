// 식사 · 카페 자리 고르기 — 장소 DB 가 있는 지역(지금은 동작구)에서만 쓴다.
// 규칙 = dept/trip-planning/desk 의 departments/trip-planning/specs/2026-12-28-식사-자리-추천-규칙.md ②③④
// 배점 · 거리는 그 명세(7124d18)의 첫 제안값이다. 여기서 따로 고치지 않는다.
import { createHash } from 'node:crypto';
import { classifySpotRole, facilityBonus, haversineKm, roleSlots, scoreAndRankCandidates, type ScoredSpot } from './weekend-ai';
import { attributeOn as attr } from './food-map';
import type { FoodPlace } from './food-places';
import { cleanStop } from './course-repair';
import { absoluteStart, minutes, travelMinutes } from './course-timing';
import { earliestOperatingStart, operatingWindowStatus, parseOperatingWindow } from './operating-window';
import { getTripDates } from './trip-context';
import { isDbOnly, type Companion, type CourseStop, type DbPlace, type Duration, type Feeling, type Preference, type VisitDay, type WeekendWeather } from './weekend-types';
import type { Element5 } from './saju';

type FoodRole = 'restaurant' | 'cafe';
interface Point { lat: number; lng: number }
export interface Trip { companion?: Companion; duration: Duration; dates: string[]; feeling?: Feeling; preferences?: Preference[]; variant?: 'a' | 'b' }

const AREA = '동작구';
// 적재한 가게 좌표의 범위에 약 300m 를 더한 상자. 표를 읽을지 말지만 정한다.
const AREA_BOX = { lat: [37.473, 37.519], lng: [126.901, 126.986] };
const INSIDE_KM = 0.3;      // shortcut: 구 경계 자료가 없어 「가게에서 300m 안」을 동작구 안으로 본다. 경계 자료가 생기면 바꾼다
const MAX_KM = 3;
const NEAR_KM = 0.3;        // 가까운 구간 — 이 안의 가게는 거리로 줄 세우지 않는다
const NEAR_COUNT = 10;
const NEAR_MAX_KM = 1;
const PICK_KM = 1;
/** 직접 고른 목록을 앞세우는 조건의 비율. 박재오가 정하는 값이다. */
export const PICK_RATIO = 0.5;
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

/** 박재오가 직접 고른 목록에 있는 가게인가 */
const isPick = (spot: ScoredSpot, date: string) => attr(spot.db, 'emochu_pick', date) === '고름';

// 업종 규칙(명세 ⑧, 박재오가 바꿀 수 있는 잠정값). 업종 이름이 정확히 같을 때만 본다
const EVENING_ONLY = ['치킨', '통닭(치킨)'];
const NEVER_SEATED = ['피자'];
export const isEvening = (timeStart: string) => minutes(timeStart) >= 17 * 60;

/** 이 끼니에 쓸 수 있는 업종인가. 직접 고른 목록은 가리지 않고, DB 와 안 묶인 공사 식당은 업종을 몰라 가리지 못한다. */
export function suitsMeal(spot: ScoredSpot, evening: boolean, date: string): boolean {
  const category = spot.db?.category ?? '';
  return isPick(spot, date) || !(NEVER_SEATED.includes(category) || (!evening && EVENING_ONLY.includes(category)));
}

function licensedRecently(f: FoodPlace | undefined, date: string): boolean {
  if (!f?.licensed_on || f.licensed_on > date) return false;
  const since = new Date(`${date}T00:00:00Z`);
  since.setUTCMonth(since.getUTCMonth() - 6);
  return f.licensed_on >= since.toISOString().slice(0, 10);
}

/** 「가까운 구간」의 반지름. 300m 안에 10곳이 안 되면 10번째 가게까지(최대 1km), 1km 안이 비면 가장 가까운 가게 + 300m. */
function nearKm(distances: number[]): number {
  const sorted = [...distances].sort((a, b) => a - b);
  return sorted[0] > NEAR_MAX_KM ? sorted[0] + NEAR_KM : Math.min(NEAR_MAX_KM, Math.max(NEAR_KM, sorted[NEAR_COUNT - 1] ?? NEAR_MAX_KM));
}

/** 기준점 하나에서 본 동선 점수. 가까운 구간 안은 모두 40, 3km 에서 0. */
const routeScore = (km: number, near: number) => km > MAX_KM ? 0 : km <= near ? 40 : 40 * (MAX_KM - km) / (MAX_KM - near);

// ─── 추첨 — 가까운 가게가 수십 곳이라 점수로는 못 가른다. 같은 조건이면 언제나 같은 순서다 ───

const hash01 = (text: string) => (createHash('md5').update(text).digest().readUInt32BE(0) + 0.5) / 2 ** 32;
const seedOf = (t: Trip) => [t.dates[0], t.duration, t.companion, t.feeling, [...(t.preferences ?? [])].sort().join(','), t.variant ?? 'a'].join('|');
const picksOn = (trip: Trip) => hash01(`${seedOf(trip)}|pick`) < PICK_RATIO;

/** 작을수록 먼저다. 운영시간 확인 · 착한가격 · 식품안심이 하나 있을 때마다 뽑힐 몫이 1 커진다. */
function drawKey(spot: ScoredSpot, role: FoodRole, trip: Trip): number {
  const share = 1 + Number(Boolean(parseOperatingWindow(spot.usetime)) && fitsHours(spot, role, trip.duration))
    + Number(Boolean(attr(spot.db, 'good_price', trip.dates[0]))) + Number(Boolean(attr(spot.db, 'food_safety_grade', trip.dates[0])));
  return -Math.log(hash01(`${seedOf(trip)}|${spot.db?.id ?? spot.contentId}`)) / share;
}

interface Ranked { spot: ScoredSpot; anchor: number; km: number; draw: number }

/** 한 역할의 후보를 거르고 점수순으로 놓는다. 비면 부르는 쪽이 지금 방식으로 돌아간다. */
function rankRole(role: FoodRole, spots: ScoredSpot[], anchors: Point[], trip: Trip): Ranked[] {
  const weekdays = trip.dates.map(d => new Date(`${d}T00:00:00Z`).getUTCDay());
  const kept = spots.flatMap(spot => {
    if (weekdays.length && weekdays.every(d => spot.closedWeekdays?.includes(d))) return [];
    if (!fitsHours(spot, role, trip.duration)) return [];
    if (trip.companion === 'family' && attr(spot.db, 'kids_allowed', trip.dates[0]) === 'false') return [];
    const distances = anchors.map(a => kmTo(spot, a));
    const km = Math.min(...distances);
    return km <= MAX_KM ? [{ spot, km, distances, draw: drawKey(spot, role, trip) }] : [];
  });
  const unsure = (r: { spot: ScoredSpot }) => Number(r.spot.db?.status === '미확인');
  const list = kept.some(r => r.spot.db?.status === '영업 중') ? kept.filter(r => !unsure(r)) : kept;
  // 가까운 구간은 기준점마다 구한다. 하나로 구하면 가게가 몰린 기준점이 구간을 좁혀, 드문 곳에서는 늘 같은 한두 곳이 이긴다.
  const nears = anchors.map((_, k) => list.length ? nearKm(list.map(r => r.distances[k])) : 0);
  return list.map(({ distances, ...r }) => {
    const routes = distances.map((km, k) => routeScore(km, nears[k]));
    const route = Math.max(...routes);
    const anchor = routes.reduce((best, score, k) => score === route && (best < 0 || distances[k] < distances[best]) ? k : best, -1);
    return { ...r, anchor, spot: { ...r.spot, score: route + (trip.companion ? facilityBonus(r.spot, trip.companion) : 0) } };
  }).sort((a, b) => unsure(a) - unsure(b) || b.spot.score - a.spot.score || a.draw - b.draw);
}

const kindOf = (spot: ScoredSpot) => spot.db?.category ?? spot.cat3;

/** 점수순에서 n 곳. 가장 가까운 기준점이 다른 곳 → 업종이 다른 곳을 먼저 골라 점심과 저녁이 몰리지 않게 한다. */
function pickSpread(ranked: Ranked[], n: number): ScoredSpot[] {
  const rest = [...ranked], picked: Ranked[] = [];
  const kind = (r: Ranked) => kindOf(r.spot);
  while (picked.length < n && rest.length) {
    const cost = (r: Ranked) => (r.spot.db?.status === '미확인' ? 4 : 0) + (picked.some(p => p.anchor === r.anchor) ? 2 : 0) + (picked.some(p => kind(p) === kind(r)) ? 1 : 0);
    const best = rest.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    picked.push(best);
    rest.splice(rest.indexOf(best), 1);
  }
  return picked.map(p => p.spot);
}

function rankFoods(tourFoods: ScoredSpot[], places: FoodPlace[], anchors: Point[], origin: Point, trip: Trip, evening: boolean) {
  const { usable, closed, onlyTour } = matchTourFoods(tourFoods, places);
  const taken = new Set(usable.flatMap(s => s.db ? [s.db.id] : []));
  const fromDb = places.flatMap(f => f.lat !== null && f.lng !== null && f.spot_role && (f.status === '영업 중' || f.status === '미확인') && !taken.has(f.id)
    ? [fromPlace({ ...f, lat: f.lat, lng: f.lng, spot_role: f.spot_role }, origin)] : []);
  const suits = (s: ScoredSpot) => suitsMeal(s, evening, trip.dates[0]);
  const rank = (role: FoodRole) => {
    const of = (spots: ScoredSpot[]) => spots.filter(s => classifySpotRole(s) === role && suits(s));
    const list = rankRole(role, of([...usable, ...fromDb]), anchors, trip);
    // 그 역할의 DB 가게가 하나도 없을 때만, 동작구인데 공사에만 있는 곳을 쓴다.
    return list.some(r => r.spot.db) ? list : rankRole(role, of([...usable, ...onlyTour]), anchors, trip);
  };
  return { restaurant: rank('restaurant'), cafe: rank('cafe'), closed, onlyTour, unsuited: usable.filter(s => !suits(s)) };
}

// ─── 코스 생성 ───

export interface FoodSelection {
  candidates: ScoredSpot[];
  repairCandidates: ScoredSpot[];
  /** 거르기를 통과한 DB 가게 전체. 저녁에만 쓰는 업종도 들어 있다. 순서가 정해진 뒤 자리를 다시 고를 때만 쓴다(reseatFoods). */
  foodPool: ScoredSpot[];
  note: string;
}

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
  variant?: 'a' | 'b';
}

export function selectWithFoodPlaces(input: SelectInput, now = new Date()): FoodSelection {
  const { ranked, candidates, places, departure, duration } = input;
  const trip: Trip = { companion: input.companion, duration, dates: getTripDates(duration, input.visitDay, now), feeling: input.feeling, preferences: input.preferences, variant: input.variant };
  const tourFoods = candidates.filter(isFood);
  const others = candidates.filter(s => !isFood(s));

  if (!isInsideArea(departure, places) && !ranked.some(inArea)) {
    // 이 코스는 동작구가 아니다. 다만 보완용 목록의 동작구 식당은 DB 로 확인된 곳만 남긴다.
    const { usable, closed, onlyTour } = matchTourFoods(tourFoods, places);
    const drop = new Set([...closed, ...onlyTour, ...usable.filter(s => !suitsMeal(s, false, trip.dates[0]))].map(s => s.contentId));
    return { candidates: ranked, repairCandidates: drop.size ? candidates.filter(s => !drop.has(s.contentId)) : candidates, foodPool: [], note: 'outside' };
  }

  // 관광 · 문화를 먼저 정하고, 그곳들과 출발지에서 가까운 식당을 고른다.
  const slots = roleSlots(duration, input.feeling);
  const total = Object.values(slots).reduce((a, b) => a + b, 0);
  const rankedOthers = scoreAndRankCandidates(others, input.preferences, input.companion, duration, input.weather, input.feeling, input.visitDay, input.todayElement);
  const anchorSpots = rankedOthers.slice(0, total - slots.restaurant - slots.cafe);
  const anchors = [departure, ...anchorSpots.map(s => ({ lat: s.latitude, lng: s.longitude }))];
  // AI 와 보완용 목록은 시각을 모르니 낮에도 되는 곳만 보낸다. 저녁에만 쓰는 업종은 자리 다시 고르기에서 들어온다.
  const food = rankFoods(tourFoods, places, anchors, departure, trip, false);
  const evening = rankFoods(tourFoods, places, anchors, departure, trip, true);

  const closedIds = new Set([...food.closed, ...food.unsuited].map(s => s.contentId));
  // 3km 안에 아무 곳도 없으면 그 역할만 지금 방식의 공사 후보를 쓴다. 폐업한 곳과 못 쓰는 업종은 여기서도 뺀다.
  const legacy = (from: ScoredSpot[], role: FoodRole) => from.filter(s => classifySpotRole(s) === role && !closedIds.has(s.contentId));
  const pick = (role: FoodRole) => food[role].length
    ? (role === 'restaurant' ? pickSpread(food.restaurant, slots.restaurant) : food.cafe.slice(0, slots.cafe).map(r => r.spot))
    : legacy(ranked, role).slice(0, slots[role]);
  const spare = (role: FoodRole) => food[role].length ? food[role].slice(0, REPAIR_LIMIT).map(r => r.spot) : legacy(candidates, role);

  const foodPool = [...evening.restaurant, ...evening.cafe].flatMap(r => r.spot.db ? [r.spot] : []);

  // 직접 고른 목록은 코스에 최대 1곳. 켜진 조건이면 1km 안의 한 곳을 넣고, 나머지 목록 가게는 이 코스의 후보에서 뺀다.
  const picks = [...food.restaurant, ...food.cafe].filter(r => isPick(r.spot, trip.dates[0]));
  const drawn = [...pick('restaurant'), ...pick('cafe')].find(s => isPick(s, trip.dates[0]));
  const wanted = !drawn && picksOn(trip) ? picks.filter(r => r.km <= PICK_KM)
    .sort((a, b) => Number(classifySpotRole(a.spot) === 'cafe') - Number(classifySpotRole(b.spot) === 'cafe') || a.draw - b.draw)[0]?.spot : undefined;
  const only = drawn ?? wanted ?? picks[0]?.spot;
  for (const role of ['restaurant', 'cafe'] as const) food[role] = food[role].filter(r => r.spot === only || !picks.includes(r));
  const seats = (role: FoodRole) => {
    const list = pick(role);
    return wanted && classifySpotRole(wanted) === role && !list.includes(wanted) ? [wanted, ...list.slice(1)] : list;
  };
  const picked = [...seats('restaurant'), ...seats('cafe')];
  const count = (role: FoodRole) => `${food[role].length}${food[role].length ? '' : '(공사 후보로 진행)'}`;
  return {
    candidates: [...rankedOthers.slice(0, total - picked.length), ...picked],
    repairCandidates: [...others, ...spare('restaurant'), ...spare('cafe')],
    foodPool,
    note: `음식점 ${count('restaurant')} · 카페 ${count('cafe')} · 보낸 ${picked.length}곳 중 DB ${picked.filter(s => s.db).length} · 미확인 상태 ${picked.filter(s => s.db?.status === '미확인').length} · 폐업이라 뺀 공사 ${food.closed.length} · 동작구인데 DB 에 없는 공사 ${food.onlyTour.length}`,
  };
}

/** 「바꾸기」 후보. 바꾸려는 자리에서 가까운 순이고, 1km 안의 직접 고른 가게 한 곳만 맨 앞에 둔다. null 이면 지금 방식의 목록을 그대로 쓴다. */
export function alternativeFoods(tourFoods: ScoredSpot[], role: FoodRole, target: Point, places: FoodPlace[], exclude: Set<string>, trip: Trip, evening: boolean): ScoredSpot[] | null {
  if (!isInsideArea(target, places)) return null;
  const list = rankFoods(tourFoods, places, [target], target, trip, evening)[role].filter(({ spot: s }) => !exclude.has(s.contentId) && !(s.db && exclude.has(`db:${s.db.id}`)))
    .sort((a, b) => a.km - b.km);
  const first = list.find(r => r.km <= PICK_KM && isPick(r.spot, trip.dates[0]));
  return list.length ? (first ? [first, ...list.filter(r => r !== first)] : list).map(r => r.spot) : null;
}

/** 글이 그 가게를 말하는가. 두 글자 이하 이름(만나 · 주문 · 정원)은 보통 문장과 구별할 수 없어 찾지 않는다. */
export const mentionsShop = (text: string, name: string) => name.replace(/\s/g, '').length > 2 && text.includes(name);

/**
 * 자리 다시 고르기 — 순서가 정해진 뒤, 앞 장소에서 먼 DB 가게를 가까운 곳으로 바꾼다. stops 를 고치고 바뀐 것을 돌려준다.
 * 공사 번호로 들어온 식당 · 축제 · 숙소는 건드리지 않는다. 코스 제목에 이름이 나온 가게도 그대로 둔다.
 */
export function reseatFoods(stops: CourseStop[], foodPool: ScoredSpot[], departure: Point, trip: Trip, courseTitle: string): { previousId: string; previousTitle: string; spot: ScoredSpot }[] {
  const moved: { previousId: string; previousTitle: string; spot: ScoredSpot }[] = [];
  const byId = new Map(foodPool.map(s => [s.contentId, s]));
  const on = picksOn(trip), day = trip.dates[0];
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i], prev = stops[i - 1], next = stops[i + 1];
    if (!isDbOnly(stop.contentId) || (stop.role !== 'restaurant' && stop.role !== 'cafe') || mentionsShop(courseTitle, stop.title)) continue;
    const role = stop.role;
    const others = stops.flatMap(s => s === stop ? [] : byId.get(s.contentId) ?? []);
    const taken = new Set(stops.flatMap(s => s === stop ? [] : [s.contentId]));
    const hasPick = others.some(s => isPick(s, day));
    const weekday = new Date(`${trip.dates[(stop.day ?? 1) - 1]}T00:00:00Z`).getUTCDay();
    const from = prev ? { lat: prev.latitude, lng: prev.longitude } : departure;
    const usable = foodPool.filter(s => classifySpotRole(s) === role && suitsMeal(s, isEvening(stop.timeStart), day) && !taken.has(s.contentId) && !(hasPick && isPick(s, day))
      && !s.closedWeekdays?.includes(weekday) && operatingWindowStatus(s.usetime, minutes(stop.timeStart), stop.durationMin) !== 'outside')
      .map(spot => ({ spot, km: kmTo(spot, from) }));
    if (!usable.length) continue;
    const near = nearKm(usable.map(o => o.km));
    const wanted = (o: { spot: ScoredSpot; km: number }) => on && o.km <= PICK_KM && isPick(o.spot, day);
    const options = usable.filter(o => o.km <= near || wanted(o));
    if (options.some(o => o.spot.contentId === stop.contentId)) continue;
    const kinds = new Set(others.map(kindOf));
    const fits = (s: ScoredSpot) => (!prev || absoluteStart(prev) + prev.durationMin + travelMinutes(prev, s) <= absoluteStart(stop))
      && (!next || absoluteStart(stop) + stop.durationMin + travelMinutes(s, next) <= absoluteStart(next));
    const [best] = options.map(o => ({
      spot: o.spot,
      order: [Number(!wanted(o)), Number(!fits(o.spot)), Number(kinds.has(kindOf(o.spot))), trip.companion ? -facilityBonus(o.spot, trip.companion) : 0, drawKey(o.spot, role, trip)],
    })).sort((a, b) => a.order.map((v, k) => v - b.order[k]).find(d => d !== 0) ?? 0);
    moved.push({ previousId: stop.contentId, previousTitle: stop.title, spot: best.spot });
    stops[i] = cleanStop(best.spot, stop, '');
  }
  return moved;
}

// ─── 추천 이유 ───

const DISTANCE_REASON = /에서 직선으로 약 [\d.]+k?m 거리예요\.$/;
const REASON_KM = 1;

/** 마지막 한글의 받침. 0 = 없음, 8 = ㄹ */
const finalConsonant = (text: string) => {
  const last = text.match(/[가-힣]/g)?.at(-1);
  return last ? (last.charCodeAt(0) - 0xac00) % 28 : 0;
};

/** 화면에 붙는 값. 문장은 여기 있는 틀로만 만든다 — AI 는 이 가게를 이름 · 업종 · 위치밖에 모른다. 거리는 refreshDistanceReasons 가 붙인다. */
export function toDbPlace(spot: ScoredSpot & { db: FoodPlace }, trip: Pick<Trip, 'companion' | 'dates'>): DbPlace {
  const { db } = spot, date = trip.dates[0];
  const dish = attr(db, 'main_dish', date)?.replace(/\s외$/, '').trim();
  // 「기타 한식 음식점」은 한식 음식점이다. 음식 종류가 없는 「기타」류는 이유가 되지 않는다.
  const category = db.category && !/^(기타|기타 휴게음식점|일반조리판매)$/.test(db.category) ? db.category.replace(/^기타\s+/, '') : undefined;
  const list = db.source_name.includes('상가') ? '상가정보' : '인허가 정보';
  const batchim = category ? finalConsonant(category) : 0;
  const reasons = [
    isPick(spot, date) && '이모추가 직접 고른 곳이에요.',
    trip.companion === 'family' && spot.facilities?.kidsFacility && '키즈시설이 있다고 안내된 곳이에요.',
    dish && !dish.includes('?') && `대표 메뉴에 ${dish}${finalConsonant(dish) ? '이' : '가'} 있어요.`,
    attr(db, 'good_price', date) && '행정안전부 착한가격업소 목록에 있는 곳이에요.',
    licensedRecently(db, date) && `${Number(db.licensed_on!.slice(0, 4))}년 ${Number(db.licensed_on!.slice(5, 7))}월에 인허가를 받은 곳이에요.`,
    attr(db, 'food_safety_grade', date) && '식품안심업소로 지정된 곳이에요.',
    category && `${list}에 ${category}${batchim && batchim !== 8 ? '으로' : '로'} 등록된 곳이에요.`,
  ].filter((r): r is string => Boolean(r)).slice(0, 2);
  if (!reasons.length) reasons.push(`${list}에 있는 ${classifySpotRole(spot) === 'cafe' ? '카페예요' : '음식점이에요'}.`);
  return {
    id: db.id, sourceName: db.source_name, sourceDate: db.source_as_of, lastCheckedOn: db.last_checked_on ?? undefined, reasons,
    area: db.address?.match(/(?:^|\s)([가-힣]+구)(?=\s|$)/)?.[1],
  };
}

/** 거리 문장은 첫 장소에만, 출발지에서 1km 안이고 이유가 하나뿐일 때 붙인다. 두 번째부터는 카드의 이동 줄이 같은 값을 말한다. */
export function refreshDistanceReasons(stops: CourseStop[], departure?: Point): CourseStop[] {
  return stops.map((stop, i) => {
    if (!stop.dbPlace) return stop;
    const reasons = stop.dbPlace.reasons.filter(r => !DISTANCE_REASON.test(r));
    const km = i === 0 && departure ? haversineKm(departure.lat, departure.lng, stop.latitude, stop.longitude) : Infinity;
    if (km <= REASON_KM && reasons.length === 1) reasons.push(`출발지에서 직선으로 약 ${Math.max(10, Math.round(km * 100) * 10)}m 거리예요.`);
    return { ...stop, dbPlace: { ...stop.dbPlace, reasons }, ...(isDbOnly(stop.contentId) ? { description: reasons.join(' ') } : {}) };
  });
}
