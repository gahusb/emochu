// 출처 파일들을 장소 DB 와 맞춘다 — 첫 적재와 재점검이 같은 길이다.
// 새로 나타남 · 사라짐 · 값 바뀜을 place_change 에 남기고, 변화가 비정상적으로 크면 아무것도 바꾸지 않고 멈춘다.
// 🔴 한 지역의 음식 출처 파일을 모두 함께 넘긴다 — 상가에서 뺀 업종(주점)을 인허가에서도 빼려면 둘이 같이 있어야 한다.
// 규칙 = docs/runbooks/place-freshness.md 4단계 · food 2026-12-28 노트 ② · 매니저 지시 msg_e3336994d586
import { CANTEEN, isLicense, MODEL, PUBLIC_ATTRS, roadKey, SAME_PLACE, UNSORTED } from './food-sources.mjs';

// 같은 상가의 좌표가 분기마다 13m 까지 흔들린다(실제 이동은 101m 부터 보였다). 이 거리를 넘어야 「좌표 바뀜」
export const COORD_MOVE_M = 30;

// 인허가 전체에서 한 주에 닫은 곳이 이보다 많으면 멈추고 본다 — 2026년 가장 많았던 달이 87건(food 노트 ④)
export const WEEKLY_CLOSURES = 50;

// 인허가 좌표(EPSG:5174)를 WGS84 로 바꿔 place.lat/lng 에 쓴다 — 상가 좌표가 없을 때만(매니저 확정 2026-12-28, 변환 오차 중앙값 2.0m)
export const USE_LICENSE_COORDS = true;

// 대표 출처 — 이름 · 업종 · 좌표를 읽는 곳. 공사 > 상가 > 인허가(food 12/16 규칙 ②-4), 같으면 폐업 안 한 쪽 · 최근 자료
export const SET_PRIMARY_SOURCES = `
  UPDATE place p SET primary_source_id = s.id
  FROM (SELECT DISTINCT ON (place_id) place_id, id FROM place_source
        ORDER BY place_id, (source = 'tourapi.kor') DESC, (source = 'sbiz.store') DESC, (source_closed_on IS NULL) DESC,
                 COALESCE(source_as_of, last_seen_on) DESC, id) s
  WHERE s.place_id = p.id AND p.primary_source_id IS DISTINCT FROM s.id`;

// 띄어쓰기 · 기호 · 법인 표기는 출처마다 다르다
export const plainName = (name) => name.replace(/\(주\)|㈜|주식회사/g, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const sameName = (a, b) => plainName(a) === plainName(b);
// 「홀로(Holo)」 = 「홀로」. 괄호 안에 영문이 있고 한글이 없을 때만 뗀다 — 한글 괄호에는 지점 이름이 들어 있다.
// 🔴 5번에서 폐업을 확정할 때만 쓴다. 어느 가게끼리 묶을지 정할 때는 쓰지 않는다(food 노트 ② 「5번의 비교 규칙」)
const dropEnglish = (name) => name.replace(/[(（]([^()（）]*)[)）]/g, (all, inner) => (/[A-Za-z]/.test(inner) && !/[가-힣]/.test(inner) ? '' : all)).trim() || name;
function partlySameName(a, b) {
  const [short, long] = [plainName(a), plainName(b)].sort((x, y) => x.length - y.length);
  return short.length >= 2 && long.includes(short);
}

/**
 * 상태 판정 — 여기만 고치면 규칙이 바뀐다(매니저 잠정값 2026-12-28).
 * shops · licenses = 이번 파일에 있는 이 장소의 상가 · 인허가 행, shopAsOf · licenseAsOf = 자료 기준일
 * doubt = 폐업으로 단정하지 않을 이유(같은 주소에 같은 상표가 영업 중 등). 상가에 아직 있을 때만 본다.
 * checkedOn 이 없으면 확인일을 건드리지 않는다.
 */
export function decideStatus({ shops, licenses, hadLicense, shopAsOf, licenseAsOf, doubt = null }) {
  const open = licenses.filter((l) => !l.closed);
  if (open.length && shops.length) {
    return { rule: 1, status: '영업 중', checkedOn: shopAsOf < licenseAsOf ? shopAsOf : licenseAsOf, why: '인허가 영업 · 상가에 있음' };
  }
  if (open.length) {
    const openedOn = open.map((l) => l.openedOn ?? '').sort().at(-1);
    return openedOn > shopAsOf
      ? { rule: 2, status: '영업 중', checkedOn: openedOn, why: `상가 자료(${shopAsOf}) 뒤에 인허가(${openedOn})` }
      : { rule: 3, status: '미확인', why: '인허가 영업 · 상가에 없음' };
  }
  if (licenses.length) {
    if (shops.length && doubt) return { rule: 5, status: '미확인', why: `인허가 폐업 · ${doubt}` };
    const sure = !shops.length || licenses.some((l) => shops.some((s) => sameName(dropEnglish(l.name), dropEnglish(s.name)) && roadKey(l.address) === roadKey(s.address)));
    return sure
      ? { rule: 5, status: '폐업', checkedOn: licenseAsOf, why: `인허가 폐업(${licenses[0].closedOn ?? '폐업일 없음'})` }
      : { rule: 5, status: '미확인', why: '인허가 폐업 · 이름이 일부만 같음' };
  }
  // 사라짐은 두 근거가 있어야 폐업이다
  if (hadLicense && !shops.length) return { rule: 6, status: '폐업', checkedOn: licenseAsOf, why: '인허가와 상가 목록에서 모두 사라짐' };
  if (hadLicense) return { rule: 6, status: '미확인', why: '인허가 목록에서 사라짐' };
  return { rule: shops.length ? 4 : 6, status: '미확인', why: shops.length ? '상가에만 있음' : '상가 목록에서 사라짐' };
}

function metersBetween(a, b) {
  const rad = Math.PI / 180;
  const x = (a.lng - b.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.hypot(x, (a.lat - b.lat) * rad) * 6371000;
}

function groupBy(list, key) {
  const map = new Map();
  for (const v of list) {
    const k = key(v);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  }
  return map;
}

// jsonb 한 덩어리로 넣는다. columns = 'id bigint, name text' 꼴
async function insertRows(db, table, columns, rows) {
  if (!rows.length) return;
  const names = columns.split(',').map((c) => c.trim().split(' ')[0]).join(', ');
  await db.query(
    `INSERT INTO ${table} (${names}) OVERRIDING SYSTEM VALUE
     SELECT ${names} FROM jsonb_to_recordset($1::jsonb) AS r(${columns})`, [JSON.stringify(rows)]);
}

async function reserveIds(db, table, n) {
  const { rows } = await db.query(
    `SELECT nextval(pg_get_serial_sequence('${table}', 'id'))::text AS id FROM generate_series(1, $1::int)`, [n]);
  return rows.map((r) => r.id);
}

const recKey = (r) => `${r.source} ${r.itemId}`;
const HELD_NOTE = '상가 업종이 구내식당이고 일반 손님을 받는다는 근거가 없어 추천에서 뺌';
const samePlaceNote = (e) => `예외로 묶음: ${e.reason}, 확인 ${e.checkedOn}`;

// 예외 목록에 있는데 이미 두 장소로 갈라져 있으면 첫 번째 쪽으로 옮긴다(메모리에서만). 옮긴 것을 돌려준다
function joinSamePlaces(samePlace, places) {
  const joined = [];
  for (const e of samePlace) {
    const [into, ...others] = e.ids.flatMap((id) => [...places.values()].filter((p) => p.recs.some((r) => recKey(r) === id)));
    for (const from of new Set(others)) {
      if (from === into) continue;
      for (const r of from.recs) r.place = into;
      into.recs.push(...from.recs);
      places.delete(from.id);
      joined.push({ from, into, note: samePlaceNote(e) });
    }
  }
  return joined;
}

// 새 출처 행을 어느 장소에 붙일지 정한다. DB 는 건드리지 않는다. places = Map(id → { id, recs })
function assign(feeds, recs, places, samePlace) {
  const known = new Set(recs.map((r) => `${r.source} ${r.itemId}`));
  const byRoad = new Map();
  const index = (place, item) => {
    const key = roadKey(item.address);
    if (!key) return; // 주소가 없으면 묶지 않는다
    if (!byRoad.has(key)) byRoad.set(key, new Set());
    byRoad.get(key).add(place);
  };
  for (const p of places.values()) for (const r of p.recs) index(p, r.item);
  const near = (item) => [...(byRoad.get(roadKey(item.address)) ?? [])];
  const fresh = [];
  const skipped = new Map(feeds.map((f) => [f.catalog.source, {}]));
  const skip = (feed, reason) => {
    const s = skipped.get(feed.catalog.source);
    s[reason] = (s[reason] ?? 0) + 1;
  };
  const attach = (feed, item, place, note = null) => {
    const target = place ?? { id: null, recs: [] };
    const rec = { sid: null, source: feed.catalog.source, itemId: item.id, place: target, item, feed, seen: null, isNew: true, note };
    target.recs.push(rec);
    index(target, item);
    fresh.push(rec);
  };
  const has = (place, test) => place.recs.some((r) => r.feed && r.feed.itemById.has(r.itemId) && test(r));
  const hasShop = (p) => has(p, (r) => !isLicense(r.source));
  const hasOpen = (p) => has(p, (r) => isLicense(r.source) && !r.feed.itemById.get(r.itemId).closed);
  const exactly = (item) => (p) => p.recs.some((r) => sameName(r.item.name, item.name));
  const closest = (item, list) => list
    .map((p) => ({ p, gap: Math.min(...p.recs.filter((r) => partlySameName(r.item.name, item.name)).map((r) => Math.abs(plainName(r.item.name).length - plainName(item.name).length))) }))
    .filter(({ gap }) => gap < Infinity).sort((a, b) => a.gap - b.gap)[0]?.p;

  // 예외 목록에 있는 번호면 짝이 있는 장소에 붙이고 true
  const attachSamePlace = (feed, item) => {
    const e = samePlace.find(({ ids }) => ids.includes(`${feed.catalog.source} ${item.id}`));
    const place = e && [...places.values(), ...fresh.map((r) => r.place)].find((p) => p.recs.some((r) => e.ids.includes(recKey(r))));
    if (place) attach(feed, item, place, samePlaceNote(e));
    return Boolean(place);
  };

  const unknown = (f) => f.items.filter((i) => !known.has(`${f.catalog.source} ${i.id}`));
  const shopFeeds = feeds.filter((f) => !isLicense(f.catalog.source));
  const licenseFeeds = feeds.filter((f) => isLicense(f.catalog.source));

  for (const feed of shopFeeds) {
    for (const item of unknown(feed)) {
      if (!attachSamePlace(feed, item)) attach(feed, item, near(item).find(exactly(item)) ?? closest(item, near(item).filter((p) => hasOpen(p) && !hasShop(p))));
    }
  }
  // 상가에서 뺀 업종(주점 등)과 같은 가게인 인허가도 뺀다
  const bannedAt = groupBy(shopFeeds.flatMap((f) => f.excludedItems), (i) => roadKey(i.address));
  const banned = (item, same) => (bannedAt.get(roadKey(item.address)) ?? []).find((b) => same(b.name, item.name));
  const open = licenseFeeds.flatMap((feed) => unknown(feed).filter((i) => !i.closed).map((item) => ({ feed, item })));
  const rest = open.filter(({ feed, item }) => {
    if (attachSamePlace(feed, item)) return false;
    const place = near(item).find(exactly(item));
    if (place) attach(feed, item, place);
    return !place;
  });
  for (const { feed, item } of rest) {
    const same = near(item).find(exactly(item)); // 앞에서 새로 생긴 장소(일반 + 제과를 같이 신고한 곳)
    const partly = same ? null : closest(item, near(item).filter((p) => hasShop(p) && !hasOpen(p)));
    const ban = banned(item, sameName) ?? (partly ? null : banned(item, partlySameName));
    if (same) attach(feed, item, same);
    else if (ban && !(ban.reason === CANTEEN && item.kind === '음식점')) skip(feed, `상가 업종이 제외 대상(${ban.reason})`);
    else if (partly) attach(feed, item, partly);
    else if (item.offMenu) skip(feed, `상가와 안 묶임 · 업태 ${item.offMenu}`);
    else attach(feed, item, null);
  }
  // 폐업 인허가는 「영업 인허가가 없는 장소」에 하나만 붙인다. 나머지 옛 폐업은 적재하지 않는다
  const closedAt = groupBy(licenseFeeds.flatMap((feed) => unknown(feed).filter((i) => i.closed).map((item) => ({ feed, item }))), ({ item }) => roadKey(item.address));
  const used = new Set();
  const needy = [...new Set([...places.values(), ...fresh.map((r) => r.place)])].filter((p) => !p.recs.some((r) => isLicense(r.source)));
  for (const same of [sameName, partlySameName]) {
    for (const p of needy) {
      if (p.recs.some((r) => isLicense(r.source))) continue;
      const best = [...new Set(p.recs.map((r) => roadKey(r.item.address)))].flatMap((k) => closedAt.get(k) ?? [])
        .filter((c) => !used.has(c) && p.recs.some((r) => same(r.item.name, c.item.name)))
        .sort((a, b) => (b.item.closedOn ?? '').localeCompare(a.item.closedOn ?? '') || a.item.id.localeCompare(b.item.id))[0];
      if (!best) continue;
      used.add(best);
      attach(best.feed, best.item, p);
    }
  }
  for (const list of closedAt.values()) for (const c of list) if (!used.has(c)) skip(c.feed, '폐업 · 적재한 곳과 안 묶임');
  return { fresh, skipped };
}

const brand = (name) => plainName(name).slice(0, 3);
// 폐업 인허가만 묶인 곳을 폐업으로 단정하지 않을 이유를 찾는다(food 노트 ② 예외 1 · 2)
function doubtFinder(feeds, instant) {
  const open = feeds.filter((f) => isLicense(f.catalog.source)).flatMap((f) => f.items.filter((i) => !i.closed));
  const openAt = groupBy(open, (i) => roadKey(i.address));
  const instantNames = new Set((instant?.items ?? []).filter((i) => !i.closed).map((i) => plainName(i.name)));
  return (items) => {
    const twin = items.flatMap((i) => (brand(i.name).length < 3 ? [] : (openAt.get(roadKey(i.address)) ?? []).filter((o) => brand(o.name) === brand(i.name))))[0];
    if (twin) return `같은 주소에 같은 상표가 영업 중(${twin.id})`;
    return items.some((i) => instantNames.has(plainName(i.name))) ? '같은 이름이 즉석판매제조가공업으로 영업 중' : null;
  };
}

// 좌표를 읽을 출처 행 — 상가가 먼저, 없으면 인허가. 좌표가 있는 행만 본다
const located = (recs) => recs.filter((r) => r.item.lat !== null);
const coordRec = (recs) => located(recs).find((r) => !isLicense(r.source)) ?? located(recs)[0];

// 업종 — 대표 출처가 먼저, 「음식 미분류」면 업종을 아는 다른 출처를 따른다
const kindOf = (primary, recs) => [primary, ...recs].map((r) => r.item.kind).find((k) => k !== UNSORTED) ?? UNSORTED;

/**
 * feeds = readFeed() 결과 + asOf(자료 기준일 YYYY-MM-DD). region = 시군구 코드
 * samePlace = 번호로 적은 묶기 예외(테스트에서만 바꾼다)
 * instant = 즉석판매제조가공업 readFeed() 결과(대조용, 적재하지 않는다)
 * model = 모범음식점 readFeed() 결과. 이번 명단으로 구내식당을 풀지 정한다. 없으면 DB 에 붙어 있는 지정을 본다
 */
export async function syncRegion(db, { region, sido, feeds, instant, model, samePlace = SAME_PLACE }) {
  const startedAt = new Date().toISOString();
  const scope = `sigungu:${region}`;
  for (const f of feeds) {
    f.itemById = new Map(f.items.map((i) => [i.id, i]));
    const c = f.catalog;
    await db.query(`INSERT INTO source_catalog (source, display_name, attribution, url, license_note) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (source) DO NOTHING`, [c.source, c.display_name, c.attribution, c.url, c.license_note]);
  }
  const feedOf = new Map(feeds.map((f) => [f.catalog.source, f]));

  // 지금 DB 에 있는 것
  const { rows: knownRows } = await db.query(
    `SELECT s.id::text AS sid, s.source, s.source_item_id AS item_id, s.place_id::text, p.kind, s.source_as_of::text AS seen, s.raw
     FROM place_source s JOIN place p ON p.id = s.place_id
     WHERE p.region_sigungu = $1 AND s.source = ANY($2::text[]) ORDER BY s.id`, [region, [...feedOf.keys()]]);
  const places = new Map();
  const recs = knownRows.map((k) => {
    if (!places.has(k.place_id)) places.set(k.place_id, { id: k.place_id, kind: k.kind, recs: [] });
    const feed = feedOf.get(k.source);
    const rec = { sid: k.sid, source: k.source, itemId: k.item_id, place: places.get(k.place_id), item: feed.toItem(k.raw), feed, seen: k.seen, isNew: false };
    rec.hadShopCoord = !isLicense(k.source) && rec.item.x !== null;
    rec.place.recs.push(rec);
    return rec;
  });
  for (const f of feeds) f.prevAsOf = recs.reduce((max, r) => (r.source === f.catalog.source && r.seen > max ? r.seen : max), '');

  // 지난 점검에서 추천을 막아 둔 구내식당 — 출처는 업종을 아는데 우리가 「음식 미분류」로 둔 곳
  for (const p of places.values()) p.wasHeld = p.kind === UNSORTED && p.recs.some((r) => r.seen === r.feed.prevAsOf && r.item.kind !== UNSORTED);

  const joined = joinSamePlaces(samePlace, places);
  const { fresh, skipped } = assign(feeds, recs, places, samePlace);

  // 멈춤 — 하나라도 이상하면 전부 반영하지 않는다
  const report = {};
  const stops = new Map();
  let closures = 0;
  for (const f of feeds) {
    const { source } = f.catalog;
    const live = recs.filter((r) => r.source === source && r.seen === f.prevAsOf && !r.item.closed);
    const lost = live.filter((r) => !f.itemById.has(r.itemId) || f.itemById.get(r.itemId).closed).length;
    const added = fresh.filter((r) => r.source === source && !r.item.closed).length;
    const { rows: [prev] } = await db.query('SELECT item_count AS n FROM source_scan WHERE source = $1 AND scope = $2 AND ok ORDER BY id DESC LIMIT 1', [source, scope]);
    if (isLicense(source) && f.prevAsOf) closures += lost / Math.max(1, (Date.parse(f.asOf) - Date.parse(f.prevAsOf)) / (7 * 86_400_000));
    const pct = (n) => `${n}/${live.length}(${((n / live.length) * 100).toFixed(1)}%)`;
    if (!f.count) stops.set(source, '목록이 비었다');
    else if (f.asOf < f.prevAsOf) stops.set(source, `기준일 ${f.asOf} 이 이미 반영한 ${f.prevAsOf} 보다 이르다`);
    else if (!f.mayShrink && prev && f.count < prev.n) stops.set(source, `전체 행이 ${prev.n} → ${f.count} 로 줄었다`);
    else if (f.prevAsOf && Math.max(lost, added) > live.length * f.stopRatio) {
      stops.set(source, `사라짐 · 폐업 ${pct(lost)} · 새로 나타남 ${pct(added)} — 기준 ${f.stopRatio * 100}% 초과`);
    }
    const loaded = [...recs, ...fresh].filter((r) => r.source === source && f.itemById.has(r.itemId)).length;
    report[source] = { asOf: f.asOf, 원본: f.count, 적재: loaded, 제외: { ...f.excluded, ...skipped.get(source) }, 새ID: added, 사라진ID: lost };
  }
  if (closures > WEEKLY_CLOSURES) {
    for (const f of feeds) if (isLicense(f.catalog.source) && !stops.has(f.catalog.source)) stops.set(f.catalog.source, `한 주에 폐업 · 사라짐 ${Math.round(closures)}건 — 기준 ${WEEKLY_CLOSURES}건 초과`);
  }
  const writeScans = async () => {
    for (const f of feeds) {
      const error = stops.size ? stops.get(f.catalog.source) ?? '함께 넣은 다른 출처가 멈춰 반영하지 않음' : null;
      await db.query(
        `INSERT INTO source_scan (source, scope, source_as_of, started_at, finished_at, item_count, ok, error)
         VALUES ($1, $2, $3, $4, clock_timestamp(), $5, $6, $7)`, [f.catalog.source, scope, f.asOf, startedAt, f.count, !error, error]);
    }
  };
  if (stops.size) {
    await writeScans();
    return { stopped: Object.fromEntries(stops), report };
  }

  await db.query('BEGIN');
  try {
    const changes = [];
    const log = (place, source, field, from_value, to_value, evidence) => {
      const f = feedOf.get(source);
      changes.push({ place, field, from_value, to_value, source, evidence: f ? `${source} ${f.asOf} ${evidence}` : evidence });
    };
    const inFile = (r) => r.feed.itemById.has(r.itemId);

    // 예외로 묶은 장소 — 출처 행과 속성을 옮기고, 비운 장소는 지우지 않고 어디로 갔는지 남긴다
    for (const { from, into, note } of joined) {
      await db.query('UPDATE place_source SET place_id = $2 WHERE place_id = $1', [from.id, into.id]);
      await db.query('UPDATE place_attribute SET place_id = $2 WHERE place_id = $1', [from.id, into.id]);
      await db.query('UPDATE place SET merged_into = $2, primary_source_id = NULL, updated_at = now() WHERE id = $1', [from.id, into.id]);
      log(into, null, 'merge', null, `장소 ${from.id}`, note);
      log(from, null, 'merge', null, `장소 ${into.id} 로 합침`, note);
    }

    // 출처가 말한 것의 변화 — 상태값 바뀜 · 목록에서 사라짐 · 다시 나타남(장소 × 출처마다)
    const reasonById = new Map(feeds.flatMap((f) => f.excludedItems.map((i) => [`${f.catalog.source} ${i.id}`, i.reason])));
    for (const p of places.values()) {
      for (const [source, group] of groupBy(p.recs, (r) => r.source)) {
        const f = feedOf.get(source);
        for (const r of group) {
          const next = f.itemById.get(r.itemId);
          if (!r.isNew && next && (next.statusText ?? null) !== (r.item.statusText ?? null)) {
            log(p, source, 'source_status', r.item.statusText, next.statusText, `상태 바뀜(${r.itemId})`);
          }
          if (r.isNew) log(p, source, 'merge', null, r.itemId, r.note ?? '주소와 이름이 같아 이 장소에 붙임');
        }
        const old = group.filter((r) => !r.isNew);
        if (!old.length) continue;
        const was = old.some((r) => r.seen === f.prevAsOf);
        const is = group.some(inFile);
        const why = old.map((r) => reasonById.get(`${source} ${r.itemId}`)).find(Boolean);
        const ids = old.map((r) => r.itemId).join(', ');
        if (was && !is) log(p, source, 'source_status', '목록에 있음', '목록에 없음', why ? `제외 업종으로 바뀜: ${why}(${ids})` : `목록에서 사라짐(${ids})`);
        if (!was && is) log(p, source, 'source_status', '목록에 없음', '목록에 있음', `목록에 다시 나타남(${ids})`);
      }
    }

    // 좌표를 WGS84 로 — 이번 파일에 있고 적재하는 행만
    const active = [...recs, ...fresh].filter(inFile);
    for (const r of active) r.item = r.feed.itemById.get(r.itemId);
    const { rows: points } = await db.query(
      `SELECT r.i, ST_X(w) AS lng, ST_Y(w) AS lat
       FROM jsonb_to_recordset($1::jsonb) AS r(i int, x float8, y float8, srs text), LATERAL source_point_wgs84(r.x, r.y, r.srs) AS w`,
      [JSON.stringify(active.flatMap((r, i) => (r.item.x === null || r.item.y === null || (isLicense(r.source) && !USE_LICENSE_COORDS) ? [] : [{ i, x: r.item.x, y: r.item.y, srs: r.feed.srs }])))]);
    for (const r of active) Object.assign(r.item, { lat: null, lng: null });
    for (const { i, lat, lng } of points) Object.assign(active[i].item, { lat, lng });

    // 상태
    const shopAsOf = feeds.filter((f) => !isLicense(f.catalog.source)).map((f) => f.asOf).sort().at(-1) ?? '';
    const licenseAsOf = feeds.filter((f) => isLicense(f.catalog.source)).map((f) => f.asOf).sort().at(-1) ?? '';
    const everyPlace = [...new Set([...places.values(), ...fresh.map((r) => r.place)])];
    const doubtOf = doubtFinder(feeds, instant);
    // 상가가 「구내식당」으로 적은 곳도 상가 목록에 있는 것이다 — 일반 음식점 인허가가 영업 중이면 「상가에 있음」으로 본다
    const canteens = groupBy(feeds.flatMap((f) => f.excludedItems.filter((i) => i.reason === CANTEEN)), (i) => roadKey(i.address));
    const asCanteen = (items) => items.filter((l) => !l.closed && l.kind === '음식점')
      .flatMap((l) => (canteens.get(roadKey(l.address)) ?? []).filter((s) => partlySameName(s.name, l.name)));
    // 일반 손님을 받는다는 근거가 있는 곳
    const { rows: proven } = await db.query(
      `SELECT DISTINCT place_id::text AS id FROM place_attribute WHERE (valid_to IS NULL OR valid_to >= CURRENT_DATE) AND (attr = ANY($1::text[]) OR ($2 AND source = $3))`,
      [PUBLIC_ATTRS, !model, MODEL.catalog.source]);
    const provenPlaces = new Set(proven.map((r) => r.id));
    const designated = new Set([...(model?.items ?? []), ...(model?.excludedItems ?? [])].map((i) => i.licenseId));
    const isPublic = (p) => provenPlaces.has(p.id) || p.recs.some((r) => isLicense(r.source) && designated.has(r.itemId));
    const rules = {};
    for (const p of everyPlace) {
      const here = p.recs.filter(inFile);
      const shops = here.filter((r) => !isLicense(r.source)).map((r) => r.item);
      const licenses = here.filter((r) => isLicense(r.source)).map((r) => r.item);
      p.verdict = decideStatus({
        shops: shops.length ? shops : asCanteen(licenses), licenses,
        hadLicense: p.recs.some((r) => isLicense(r.source)), shopAsOf, licenseAsOf,
        doubt: doubtOf(here.map((r) => r.item)),
      });
      // 구내식당에서 살린 곳은 근거가 붙기 전에는 「음식 미분류」로 둬 추천에서 뺀다. 상가 목록에서 사라져도 풀지 않는다
      p.held = !shops.length && (p.wasHeld || asCanteen(licenses).length > 0) && !isPublic(p);
      const key = `${p.verdict.rule}번 ${p.verdict.status}`;
      rules[key] = (rules[key] ?? 0) + 1;
    }

    // 새 장소 · 새 출처 행
    const created = everyPlace.filter((p) => !p.id);
    const placeIds = await reserveIds(db, 'place', created.length);
    created.forEach((p, i) => {
      p.id = placeIds[i];
      const { source, item, feed } = p.recs[0];
      const at = coordRec(p.recs.filter(inFile))?.item;
      p.row = { id: p.id, kind: p.held ? UNSORTED : kindOf(p.recs[0], p.recs), name: item.name, address: item.address, lat: at?.lat ?? null, lng: at?.lng ?? null, region_sido: sido, region_sigungu: region,
        status: p.verdict.status, last_checked_on: p.verdict.checkedOn ?? null };
      log(p, source, feed.prevAsOf ? 'created' : 'baseline', null, p.verdict.status, `${p.verdict.why}(${p.recs.map((r) => r.itemId).join(', ')})${p.recs.flatMap((r) => (r.note ? [` · ${r.note}`] : [])).join('')}${p.held ? ` · ${HELD_NOTE}` : ''}`);
    });
    await insertRows(db, 'place', `id bigint, kind text, name text, address text, region_sido text, region_sigungu text,
      lat double precision, lng double precision, status text, last_checked_on date`, created.map((p) => p.row));
    const sourceRow = (r) => ({ source_status: r.item.statusText ?? null, source_opened_on: r.item.openedOn ?? null, source_closed_on: r.item.closedOn ?? null,
      source_as_of: r.feed.asOf, coord_x: r.item.x, coord_y: r.item.y, coord_srs: r.item.x === null ? null : r.feed.srs, raw: r.item.raw });
    const SOURCE_COLUMNS = `source_status text, source_opened_on date, source_closed_on date, source_as_of date,
      coord_x double precision, coord_y double precision, coord_srs text, raw jsonb`;
    const sourceIds = await reserveIds(db, 'place_source', fresh.length);
    fresh.forEach((r, i) => { r.sid = sourceIds[i]; });
    await insertRows(db, 'place_source', `id bigint, place_id bigint, source text, source_item_id text, ${SOURCE_COLUMNS}`,
      fresh.map((r) => ({ id: r.sid, place_id: r.place.id, source: r.source, source_item_id: r.itemId, ...sourceRow(r) })));

    // 다시 보인 출처 행은 이번 원본으로
    await db.query(
      `UPDATE place_source s SET last_seen_on = CURRENT_DATE, source_status = r.source_status, source_opened_on = r.source_opened_on, source_closed_on = r.source_closed_on,
              source_as_of = r.source_as_of, coord_x = r.coord_x, coord_y = r.coord_y, coord_srs = r.coord_srs, raw = r.raw
       FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, ${SOURCE_COLUMNS}) WHERE s.id = r.id`,
      [JSON.stringify(recs.filter(inFile).map((r) => ({ id: r.sid, ...sourceRow(r) })))]);
    await db.query(SET_PRIMARY_SOURCES);

    // 있던 장소의 값 · 상태. 값은 대표 출처가 이번 파일에 있을 때만 고친다
    const { rows: current } = await db.query(
      `SELECT id::text, name, address, kind, lat, lng, status, last_checked_on::text AS checked, primary_source_id::text AS sid
       FROM place WHERE id = ANY($1::bigint[])`, [[...places.keys()]]);
    const recBySid = new Map(active.map((r) => [r.sid, r]));
    const updates = [];
    for (const row of current) {
      const p = places.get(row.id);
      const before = changes.length;
      const next = { id: row.id, name: row.name, address: row.address, kind: row.kind, lat: row.lat, lng: row.lng, status: p.verdict.status, checked: p.verdict.checkedOn ?? row.checked };
      const r = recBySid.get(row.sid);
      if (r) {
        if (!sameName(row.name, r.item.name)) next.name = r.item.name;
        if (roadKey(row.address) !== roadKey(r.item.address)) next.address = r.item.address;
        for (const field of ['name', 'address']) {
          if (row[field] !== next[field]) log(p, r.source, field, row[field], next[field], `값 바뀜(${r.itemId})`);
        }
      }
      const here = p.recs.filter(inFile);
      if (p.held) next.kind = UNSORTED;
      else if (r || (p.wasHeld && here.length)) next.kind = kindOf(r ?? here[0], here);
      if (row.kind !== next.kind) {
        const why = p.held ? HELD_NOTE : p.wasHeld ? '구내식당 보류를 품 — 일반 손님을 받는다는 근거가 있거나 상가 업종이 바뀜' : `값 바뀜(${r.itemId})`;
        log(p, r?.source ?? null, 'kind', row.kind, next.kind, why);
      }
      // 있던 좌표는 대표 출처만 고친다(비워 보내면 지우지 않는다). 비어 있으면 좌표가 있는 출처로 채운다
      const at = r && r.item.lat !== null ? r : row.lat === null ? coordRec(p.recs.filter(inFile)) : undefined;
      if (at) {
        // 인허가 좌표를 쓰던 곳에 상가 좌표가 생기면 30m 안이어도 상가 것으로 바꾼다
        const upgraded = !isLicense(at.source) && !p.recs.some((x) => x.hadShopCoord);
        if (row.lat === null || upgraded || metersBetween(row, at.item) > COORD_MOVE_M) {
          Object.assign(next, { lat: at.item.lat, lng: at.item.lng });
          log(p, at.source, 'coord', row.lat === null ? null : `${row.lat},${row.lng}`, `${next.lat},${next.lng}`, `${row.lat === null ? '좌표 채움' : upgraded ? '상가 좌표로 바꿈' : '좌표 바뀜'}(${at.itemId})`);
        }
      }
      if (row.status !== next.status) log(p, null, 'status', row.status, next.status, `${p.verdict.why} — 상가 ${shopAsOf} · 인허가 ${licenseAsOf}`);
      if (changes.length > before || row.checked !== next.checked) updates.push(next);
    }
    await db.query(
      `UPDATE place p SET name = r.name, address = r.address, kind = r.kind, lat = r.lat, lng = r.lng, status = r.status, last_checked_on = r.checked, updated_at = now()
       FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, name text, address text, kind text, lat float8, lng float8, status text, checked date)
       WHERE p.id = r.id`, [JSON.stringify(updates)]);

    await insertRows(db, 'place_change', 'place_id bigint, field text, from_value text, to_value text, evidence text, source text',
      changes.map(({ place, ...c }) => ({ ...c, place_id: place.id })));
    await writeScans();
    await db.query('COMMIT');

    const byField = {};
    for (const c of changes) byField[c.field] = (byField[c.field] ?? 0) + 1;
    return { stopped: null, report, rules, created: created.length, changes: changes.length, byField,
      statusChanges: changes.filter((c) => c.field === 'status').reduce((o, c) => ({ ...o, [`${c.from_value}→${c.to_value}`]: (o[`${c.from_value}→${c.to_value}`] ?? 0) + 1 }), {}) };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

/**
 * 모범음식점의 주된음식을 관리번호로 장소에 붙인다. 지정이 목록에서 빠지면 지우지 않고 valid_to 를 채운다.
 * 원본 건수 = 붙임 + 제외(이유별). model = readFeed(MODEL)
 */
export async function attachMainDish(db, model) {
  const c = model.catalog;
  await db.query('BEGIN');
  try {
    await db.query(`INSERT INTO source_catalog (source, display_name, attribution, url, license_note) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (source) DO NOTHING`, [c.source, c.display_name, c.attribution, c.url, c.license_note]);
    const { rows: places } = await db.query(
      "SELECT source_item_id AS id, place_id::text FROM place_source WHERE source LIKE 'localdata.food.%' AND source_item_id = ANY($1::text[])", [model.items.map((i) => i.licenseId)]);
    const placeOf = new Map(places.map((p) => [p.id, p.place_id]));
    const rows = model.items.filter((i) => placeOf.has(i.licenseId)).map((i) => ({
      place_id: placeOf.get(i.licenseId), attr: 'main_dish', value: i.dish, source: c.source,
      evidence: `모범음식점 지정 ${i.id.split(' ')[1]} · 관리번호 ${i.licenseId}`, valid_from: i.designatedOn }));
    const incoming = `jsonb_to_recordset($1::jsonb) AS r(place_id bigint, attr text, value text, source text, evidence text, valid_from date)`;
    const same = 'a.source = r.source AND a.attr = r.attr AND a.evidence = r.evidence AND a.value = r.value AND a.place_id = r.place_id';
    await db.query(`UPDATE place_attribute a SET checked_on = CURRENT_DATE, valid_to = NULL FROM ${incoming} WHERE ${same}`, [JSON.stringify(rows)]);
    const ended = await db.query(`UPDATE place_attribute a SET valid_to = CURRENT_DATE
      WHERE a.source = $2 AND a.valid_to IS NULL AND NOT EXISTS (SELECT 1 FROM ${incoming} WHERE ${same}) RETURNING 1`, [JSON.stringify(rows), c.source]);
    const added = await db.query(`INSERT INTO place_attribute (place_id, attr, value, source, evidence, valid_from, checked_on)
      SELECT r.place_id, r.attr, r.value, r.source, r.evidence, r.valid_from, CURRENT_DATE FROM ${incoming}
      WHERE NOT EXISTS (SELECT 1 FROM place_attribute a WHERE ${same}) RETURNING 1`, [JSON.stringify(rows)]);
    await db.query('COMMIT');
    return { 원본: model.count, 붙임: rows.length, 제외: { ...model.excluded, '적재하지 않은 곳': model.items.length - rows.length }, 새로: added.rows.length, 끝남: ended.rows.length };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}
