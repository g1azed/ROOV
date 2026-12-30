#!/usr/bin/env node
// 실제 단지와 주변 건물·도로·녹지·지형을 받아 근사 풍경용 JSON으로 만든다 (docs/mvp-plan.md 3단계).
// 사용: node scripts/data/site-context.mjs <complexId> [--cached]   (--cached: 받아 둔 원본으로 다시 변환만)
// 입력: data/complexes.json의 osmSiteWay(단지 경계), facade(동별 창 방향·라인 순서). 키는 .env의 VWORLD_KEY
// 출력: asset-pipeline/private/<id>/site/site-context.json (gitignore. 브이월드 이용 조건 확인 전이라 개발 서버 전용)
//       원본은 data/raw/<id>/site/
// 출처: 건물 윤곽·층수 = 브이월드(도로명주소건물), 도로·녹지·물 = © OpenStreetMap contributors (ODbL),
//       지형 = Terrain Tiles (AWS Open Data, SRTM 등)
// 좌표: 원점 = 단지 경계 꼭짓점 평균, 단위 m, x = 동쪽, z = 남쪽, y = 0이 단지 지면.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NEAR = 1600; // 건물·도로를 그리는 반경 (사각형 반변)
const FAR = 6400; // 지형 반경
const CELL = 80; // 지형 격자
const ZOOM = 13;

const id = process.argv[2];
const cached = process.argv.includes('--cached');
const c = JSON.parse(readFileSync(join(ROOT, 'data/complexes.json'), 'utf8'))[id];
if (!c?.osmSiteWay) throw new Error(`data/complexes.json의 '${id}'에 osmSiteWay가 없습니다`);
const rawDir = join(ROOT, 'data/raw', id, 'site');
mkdirSync(rawDir, { recursive: true });

const env = Object.fromEntries(
  (existsSync(join(ROOT, '.env')) ? readFileSync(join(ROOT, '.env'), 'utf8') : '')
    .split('\n')
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
);

/** 일시 오류는 다시 시도. 오류 문구에 키가 섞이지 않게 주소는 싣지 않는다 */
async function get(name, url, opts = {}, as = 'json') {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return as === 'json' ? await r.json() : Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i >= 4) throw new Error(`${name} 받기 실패: ${e.name} ${e.message}`);
      await new Promise((res) => setTimeout(res, 1500 * i));
    }
  }
}
async function raw(file, load) {
  const p = join(rawDir, file);
  if (cached && existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  const v = await load();
  writeFileSync(p, JSON.stringify(v));
  return v;
}

/* ---------- OSM: 단지 경계, 도로, 녹지, 물 ---------- */
const area = `around.s:${NEAR + 100}`;
const osm = await raw('osm.json', async () => {
  const q = `[out:json][timeout:50];way(${c.osmSiteWay})->.s;.s out geom;(
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service)(_link)?$"](${area});
way["waterway"](${area});way["natural"~"wood|water"](${area});way["landuse"~"forest|grass"](${area});
way["leisure"~"park|pitch|golf_course"](${area});
relation["natural"~"wood|water"](${area});relation["landuse"="forest"](${area});relation["leisure"="park"](${area}););out tags geom;`;
  const r = await get('OSM', 'https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'osm-data-script/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: q }),
  });
  return r.elements;
});
const site = osm.find((e) => e.id === c.osmSiteWay);
const mean = (k) => site.geometry.reduce((s, p) => s + p[k], 0) / site.geometry.length;
const lat0 = mean('lat');
const lon0 = mean('lon');
const KZ = (Math.PI / 180) * 6378137;
const KX = KZ * Math.cos((lat0 * Math.PI) / 180);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const xz = (lon, lat) => [(lon - lon0) * KX, -(lat - lat0) * KZ];
const line = (g) => g.map((p) => xz(p.lon, p.lat).map(r1));
const near = (pts, m = NEAR) => pts.some(([x, z]) => Math.abs(x) < m && Math.abs(z) < m);

const W = { motorway: 22, trunk: 22, primary: 20, secondary: 15, tertiary: 11, residential: 7, unclassified: 7, living_street: 6, service: 4.5 };
const roads = [];
const greens = [];
const waters = [];
for (const e of osm) {
  if (e === site) continue;
  const t = e.tags ?? {};
  const rings = e.type === 'relation' ? (e.members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry) : [e.geometry ?? []];
  for (const g of rings) {
    const pts = line(g);
    if (pts.length < 2 || !near(pts)) continue;
    const closed = Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1;
    if (t.highway) {
      if (t.tunnel === 'yes') continue;
      const k = t.highway.replace('_link', '');
      roads.push({ w: t.highway.endsWith('_link') ? 7 : W[k], major: W[k] >= 11, pts });
    } else if (t.waterway) waters.push({ w: t.waterway === 'river' ? 30 : 5, pts });
    else if (closed) {
      if (t.natural === 'water') waters.push({ pts });
      else greens.push({ kind: t.natural === 'wood' || t.landuse === 'forest' ? 'wood' : t.leisure === 'pitch' ? 'pitch' : t.leisure ? 'park' : 'grass', pts });
    }
  }
}
roads.sort((a, b) => a.w - b.w);

/* ---------- 지형 ---------- */
/** 8비트 RGB(A) PNG 풀기 (지형 타일 전용, 인터레이스 없음) */
function png(buf) {
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const n = buf[25] === 6 ? 4 : 3;
  if (buf[24] !== 8 || (buf[25] !== 2 && buf[25] !== 6)) throw new Error('지원하지 않는 PNG');
  const idat = [];
  for (let p = 8; p < buf.length; ) {
    const len = buf.readUInt32BE(p);
    if (buf.toString('latin1', p + 4, p + 8) === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    p += len + 12;
  }
  const d = inflateSync(Buffer.concat(idat));
  const st = w * n;
  const out = Buffer.alloc(st * h);
  for (let y = 0; y < h; y++) {
    const f = d[y * (st + 1)];
    for (let i = 0; i < st; i++) {
      const a = i >= n ? out[y * st + i - n] : 0;
      const b = y ? out[(y - 1) * st + i] : 0;
      const q = y && i >= n ? out[(y - 1) * st + i - n] : 0;
      const pa = Math.abs(b - q);
      const pb = Math.abs(a - q);
      const pc = Math.abs(a + b - 2 * q);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : q][f];
      out[y * st + i] = d[y * (st + 1) + 1 + i] + pred;
    }
  }
  return { w, n, out };
}
const mx = (lon) => ((lon + 180) / 360) * 2 ** ZOOM;
const my = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** ZOOM;
const N = (2 * FAR) / CELL + 1;
const dem = await raw('dem.json', async () => {
  const tiles = new Map();
  const [x0, x1] = [mx(lon0 - FAR / KX), mx(lon0 + FAR / KX)].map(Math.floor);
  const [y0, y1] = [my(lat0 + FAR / KZ), my(lat0 - FAR / KZ)].map(Math.floor);
  const jobs = [];
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      jobs.push(get('지형 타일', `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${x}/${y}.png`, {}, 'buf').then((b) => tiles.set(`${x}/${y}`, png(b))));
  await Promise.all(jobs);
  const at = (lon, lat) => {
    const [tx, ty] = [mx(lon), my(lat)];
    const t = tiles.get(`${Math.floor(tx)}/${Math.floor(ty)}`);
    const i = (Math.floor((ty % 1) * t.w) * t.w + Math.floor((tx % 1) * t.w)) * t.n;
    return t.out[i] * 256 + t.out[i + 1] + t.out[i + 2] / 256 - 32768;
  };
  const g = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      // 격자 한 칸 안의 평균 (건물·나무가 섞인 표면 고도의 잡음을 줄인다)
      let s = 0;
      for (const a of [-30, -10, 10, 30]) for (const b of [-30, -10, 10, 30]) s += at(lon0 + (-FAR + i * CELL + a) / KX, lat0 - (-FAR + j * CELL + b) / KZ);
      g.push(r1(s / 16));
    }
  return g;
});
const blur = (g) =>
  g.map((_, k) => {
    const i = k % N;
    const j = (k / N) | 0;
    let s = 0;
    let n = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) if (i + a >= 0 && i + a < N && j + b >= 0 && j + b < N) (s += g[(j + b) * N + i + a]), n++;
    return s / n;
  });
// 시가지(낮은 곳)는 건물 높이가 섞여 있어 더 부드럽게, 산은 능선을 살린다
let soft = dem;
for (let i = 0; i < 3; i++) soft = blur(soft);
const mix = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));
const base = dem.map((v, k) => mix(soft[k], v, (soft[k] - 70) / 50));
const mid = (N - 1) / 2;
const y0 = base[mid * N + mid];
// 단지 터는 평평하게 (가장자리로 갈수록 원래 지형)
const ground = base.map((v, k) => {
  const d = Math.hypot((k % N) - mid, ((k / N) | 0) - mid) * CELL;
  return r1((v - y0) * Math.min(1, Math.max(0, (d - 250) / 170)));
});
const heightAt = (x, z) => {
  const u = Math.min(N - 1.001, Math.max(0, (x + FAR) / CELL));
  const v = Math.min(N - 1.001, Math.max(0, (z + FAR) / CELL));
  const [i, j] = [u | 0, v | 0];
  const g = (a, b) => ground[(j + b) * N + i + a];
  return mix(mix(g(0, 0), g(1, 0), u - i), mix(g(0, 1), g(1, 1), u - i), v - j);
};

/* ---------- 브이월드: 건물 윤곽·층수 ---------- */
const feats = await raw('vworld-buildings.json', async () => {
  if (!env.VWORLD_KEY) throw new Error('.env에 VWORLD_KEY가 없습니다');
  const [dx, dy] = [(NEAR - 50) / KX, (NEAR - 50) / KZ]; // 한 번에 10km²까지
  const page = async (n) => {
    const q = new URLSearchParams({
      service: 'data', version: '2.0', request: 'GetFeature', format: 'json', size: '1000', page: String(n), data: 'LT_C_SPBD',
      geomFilter: `BOX(${lon0 - dx},${lat0 - dy},${lon0 + dx},${lat0 + dy})`, crs: 'EPSG:4326', key: env.VWORLD_KEY,
    });
    const { response: r } = await get('브이월드', `https://api.vworld.kr/req/data?${q}`);
    if (r.status !== 'OK') throw new Error(`브이월드 ${r.status}: ${r.error?.text ?? ''}`);
    return r;
  };
  const a = await page(1);
  const rest = await Promise.all(Array.from({ length: Number(a.page.total) - 1 }, (_, i) => page(i + 2)));
  const all = [a, ...rest].flatMap((r) => r.result.featureCollection.features);
  if (all.length !== Number(a.record.total)) throw new Error(`건물 수 불일치 ${all.length}/${a.record.total}`);
  return all;
});
const ringOf = (coords) => {
  const pts = coords.map(([lon, lat]) => xz(lon, lat).map(r2));
  pts.pop();
  return pts;
};
const height = (f) => r1(f >= 6 ? f * 2.9 + 1.2 : f * 3.3 + 0.6);
const dongs = [];
const buildings = [];
for (const f of feats) {
  const p = f.properties;
  const floors = Number(p.gro_flo_co) || 1;
  const mine = p.buld_nm === c.vworldName && /^\d+동$/.test(p.buld_nm_dc ?? '');
  for (const poly of f.geometry.coordinates) {
    const pts = ringOf(poly[0]);
    if (pts.length < 3) continue;
    if (mine) dongs.push({ id: p.buld_nm_dc.replace('동', ''), floors, polygon: pts });
    else {
      const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
      const cz = pts.reduce((s, q) => s + q[1], 0) / pts.length;
      buildings.push([height(floors), r1(heightAt(cx, cz)), pts.flat().map(r1)]);
    }
  }
}
dongs.sort((a, b) => a.id.localeCompare(b.id));

/* ---------- 윤곽이 부정확한 동은 OSM으로 바꾼다 ---------- */
const outlines = Object.entries(c.outlineFromOsm ?? {});
if (outlines.length) {
  const ways = await raw('osm-outlines.json', async () => {
    const r = await get('OSM 윤곽', 'https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'User-Agent': 'osm-data-script/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: `[out:json][timeout:30];way(id:${outlines.map((o) => o[1]).join(',')});out geom;` }),
    });
    return r.elements;
  });
  for (const [name, way] of outlines) {
    const w = ways.find((e) => e.id === way);
    const d = dongs.find((e) => `${e.id}동` === name);
    if (!w || !d) throw new Error(`${name}: OSM 윤곽 ${way}을 찾지 못했습니다`);
    d.polygon = ringOf(w.geometry.map((p) => [p.lon, p.lat]));
  }
}

/** 평면이 좌우 반전된 라인 (외벽 창 배치에도 쓴다) */
const flipped = (dong, ln) => Object.values(c.mirrorLines ?? {}).some((m) => m[`${dong}동`]?.includes(ln));

/* ---------- 세대 자리: 동 앞면에서 라인별 칸을 찾는다 ---------- */
for (const d of dongs) {
  for (const fc of c.facade?.[`${d.id}동`] ?? []) {
    // 창을 아래로 두고 위에서 본 방향: X = 오른쪽, Z = 창이 바라보는 쪽
    const view = (az) => {
      const a = (az * Math.PI) / 180;
      const X = [-Math.cos(a), -Math.sin(a)];
      const Z = [Math.sin(a), -Math.cos(a)];
      return { X, Z, pts: d.polygon.map((p) => [p[0] * X[0] + p[1] * X[1], p[0] * Z[0] + p[1] * Z[1]]) };
    };
    // 배치도에서 읽은 대략의 방향을 가장 긴 앞면 변으로 다듬는다
    let az = fc.azimuth;
    for (let i = 0; i < 4; i++) {
      const { pts } = view(az);
      const max = Math.max(...pts.map((p) => p[1]));
      let best = 0;
      let tilt = 0;
      pts.forEach((p, k) => {
        const q = pts[(k + 1) % pts.length];
        const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
        const l = Math.hypot(dx, dz);
        if (Math.min(p[1], q[1]) > max - 3 && Math.abs(dz) < Math.abs(dx) * 0.15 && l > best) {
          best = l;
          tilt = Math.atan2(dx < 0 ? -dz : dz, Math.abs(dx));
        }
      });
      az += (tilt * 180) / Math.PI;
    }
    if (Math.abs(az - fc.azimuth) > 6) throw new Error(`${d.id}동 창 방향이 배치도(${fc.azimuth}°)와 다릅니다: ${az.toFixed(1)}°`);
    const { X, Z, pts } = view(az);
    const max = Math.max(...pts.map((p) => p[1]));
    const front = pts.filter((p) => p[1] > max - 3).map((p) => p[0]);
    /** 그 자리에서 가장 앞으로 나온 면 */
    const faceAt = (x) => {
      let z = -Infinity;
      pts.forEach((p, k) => {
        const q = pts[(k + 1) % pts.length];
        if (p[0] > x !== q[0] > x) z = Math.max(z, p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1]));
      });
      return z;
    };
    const dir = fc.from === 'left' ? 1 : -1;
    let x = fc.from === 'left' ? Math.min(...pts.map((p) => p[0])) : Math.max(...pts.map((p) => p[0]));
    let gap = 10.8;
    fc.lines.forEach((ln, i) => {
      // 세대 경계에 꼭짓점이 있으면 거기에, 없으면 옆 세대와 같은 폭으로
      const want = x + dir * gap;
      const near = front.reduce((m, v) => (Math.abs(v - want) < Math.abs(m - want) ? v : m), Infinity);
      const next = Math.abs(near - want) < (i ? 0.85 : 2) ? near : want;
      gap = Math.abs(next - x);
      const m = (x + next) / 2;
      const z = faceAt(m);
      // 앞면 가운데의 월드 좌표
      (d.slots ??= {})[ln] = { x: r2(m * X[0] + z * Z[0]), z: r2(m * X[1] + z * Z[1]), w: r2(gap), azimuth: r1(az), flip: flipped(d.id, ln) };
      x = next;
    });
  }
}

const out = {
  version: 1,
  id,
  origin: { lat: Math.round(lat0 * 1e6) / 1e6, lon: Math.round(lon0 * 1e6) / 1e6, elevation: r1(y0) },
  attribution: ['건물: 브이월드(공간정보 오픈플랫폼)', '도로·녹지: © OpenStreetMap contributors', '지형: Terrain Tiles (SRTM)'],
  collectedAt: new Date().toISOString().slice(0, 10),
  near: NEAR,
  terrain: { half: FAR, cell: CELL, n: N, y: ground },
  site: line(site.geometry),
  dongs,
  buildings,
  roads,
  greens,
  waters,
};
const dir = join(ROOT, 'asset-pipeline/private', id, 'site');
mkdirSync(dir, { recursive: true });
const text = JSON.stringify(out);
writeFileSync(join(dir, 'site-context.json'), text);

// 검산: 건축물대장 층수와 대조
const reg = JSON.parse(readFileSync(join(ROOT, 'public/data/complexes', `${id}.json`), 'utf8'));
const bad = reg.dongs.filter((r) => dongs.find((d) => `${d.id}동` === r.id)?.floors !== r.maxFloor).map((r) => r.id);
console.log(`단지 동 ${dongs.length}개 (대장 층수와 다른 동: ${bad.join(', ') || '없음'}), 주변 건물 ${buildings.length}개, 도로 ${roads.length}, 녹지 ${greens.length}, 물 ${waters.length}`);
console.log(`원점 ${out.origin.lat}, ${out.origin.lon} (해발 ${out.origin.elevation}m), 지형 ${Math.min(...ground)}~${Math.max(...ground)}m, ${(text.length / 1e6).toFixed(1)}MB`);
for (const d of dongs) if (d.slots) console.log(`${d.id}동`, Object.entries(d.slots).sort().map(([l, s]) => `${l}: ${s.azimuth}° 폭 ${s.w}`).join(', '));
