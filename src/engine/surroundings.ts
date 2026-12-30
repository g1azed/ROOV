// 실제 단지와 주변의 근사 풍경 (scripts/data/site-context.mjs 출력).
// 건물은 실제 윤곽을 층수만큼 올린 것이고, 창·색·나무와 반경 밖 원경 건물은 만들어 낸 것이다.
// 좌표: x = 동쪽, z = 남쪽, y = 0이 단지 지면. 가상 단지의 난수 순서를 건드리지 않도록 자체 난수를 쓴다.
import * as THREE from 'three';
import { cvs, tex } from './canvas';
import { FH } from './config';
import { BOX } from './geometry';
import { labelCanvas } from './textures';
import { basic, lam } from './materials';

type Pt = [number, number];

export interface SiteData {
  version: 1;
  id: string;
  origin: { lat: number; lon: number; elevation: number };
  attribution: string[];
  near: number;
  terrain: { half: number; cell: number; n: number; y: number[] };
  site: Pt[];
  dongs: {
    id: string;
    floors: number;
    polygon: Pt[];
    /** 라인 → 앞면 가운데의 월드 좌표, 주 창이 바라보는 방위각(북 = 0°). 꺾인 동은 라인마다 방향이 다르다 */
    slots?: Record<string, { x: number; z: number; w: number; azimuth: number; flip?: boolean }>;
  }[];
  /** [높이, 지면 y, [x, z, x, z, …]] */
  buildings: [number, number, number[]][];
  roads: { w: number; major: boolean; pts: Pt[] }[];
  greens: { kind: 'wood' | 'park' | 'grass' | 'pitch'; pts: Pt[] }[];
  waters: { w?: number; pts: Pt[] }[];
}

/** 세대를 놓을 자리: 앞면(주 창) 가운데와 방향 */
export interface UnitPlace {
  x: number;
  z: number;
  azimuth: number;
}

export interface Surroundings {
  data: SiteData;
  group: THREE.Group;
  /** 동 메시 (userData.dong = 동 번호) */
  dongs: Map<string, THREE.Mesh>;
  center(dong: string): THREE.Vector3;
  place(dong: string, line: string): UnitPlace | null;
  /** 고른 동·층 강조 */
  focus(dong: string | null, floor: number | null): void;
  /** 안에 들어가 있는 동은 세대에 그림자를 드리우지 않는다 */
  setInside(dong: string | null): void;
  setGlow(v: number): void;
}

const SINK = 6; // 경사지에서 건물이 뜨지 않게 땅속으로 내리는 깊이
const BAY = 3.2;
const TILE = 8; // 외벽 텍스처 한 장의 칸 수 (가로·세로)

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const inPoly = (poly: Pt[], x: number, z: number) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
};
const bounds = (p: Pt[]) => {
  const xs = p.map((q) => q[0]);
  const zs = p.map((q) => q[1]);
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const;
};

/** 윤곽을 올린 벽·지붕을 모으는 버퍼 */
class Mass {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];

  private vert(x: number, y: number, z: number, n: readonly [number, number, number], u: number, v: number, c: THREE.Color) {
    this.pos.push(x, y, z);
    this.nor.push(...n);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
  }

  /** 반시계 방향으로 맞춘 윤곽 (벽 바깥쪽이 진행 방향 왼쪽) */
  static ring(poly: Pt[]) {
    let s = 0;
    poly.forEach(([x, z], i) => {
      const [a, b] = poly[(i + 1) % poly.length];
      s += x * b - a * z;
    });
    return s > 0 ? [...poly].reverse() : poly;
  }

  /** 벽 한 면. u는 a → b로 u0 → u1 */
  wall([ax, az]: Pt, [bx, bz]: Pt, lo: number, y0: number, y1: number, u0: number, u1: number, c: THREE.Color) {
    const L = Math.hypot(bx - ax, bz - az);
    const n = [-(bz - az) / L, 0, (bx - ax) / L] as const;
    const v0 = (lo - y0) / (FH * TILE);
    const v1 = (y1 - y0) / (FH * TILE);
    this.vert(ax, lo, az, n, u0, v0, c);
    this.vert(bx, lo, bz, n, u1, v0, c);
    this.vert(bx, y1, bz, n, u1, v1, c);
    this.vert(ax, lo, az, n, u0, v0, c);
    this.vert(bx, y1, bz, n, u1, v1, c);
    this.vert(ax, y1, az, n, u0, v1, c);
  }

  add(poly: Pt[], y0: number, y1: number, c: THREE.Color, roof: THREE.Color, sink = SINK) {
    const p = Mass.ring(poly);
    let run = 0;
    const lo = y0 - sink;
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[(i + 1) % p.length];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      this.wall(p[i], p[(i + 1) % p.length], lo, y0, y1, run / (BAY * TILE), (run + L) / (BAY * TILE), c);
      run += L;
    }
    this.roof(p, y1, roof);
  }

  /** 지붕면. poly는 ring()을 거친 윤곽 */
  roof(p: Pt[], y1: number, roof: THREE.Color) {
    const pts = p.map(([x, z]) => new THREE.Vector2(x, z));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const [a, b, d] = [p[i], p[j], p[k]];
      const cross = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      // 지붕은 벽 텍스처의 창이 없는 모서리 점을 쓴다
      for (const [x, z] of cross > 0 ? [a, d, b] : [a, b, d]) this.vert(x, y1, z, [0, 1, 0], 0.001, 0.001, roof);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3));
    g.setAttribute('normal', f(this.nor, 3));
    g.setAttribute('uv', f(this.uv, 2));
    g.setAttribute('color', f(this.col, 3));
    return g;
  }
}

/**
 * 단지 동 외벽 (근사). front: 가로 한 장 = 세대 하나(왼쪽부터 침실·거실·발코니), back: 가로 한 장 = 5.5m.
 * 창 배치는 평면 타입의 대략을 따르고 색·난간은 지어낸 것이다.
 */
function dongTex(kind: 'front' | 'back', lit: boolean) {
  const rnd = random(kind === 'front' ? 17 : 18);
  const w = kind === 'front' ? 512 : 256;
  const s = 96;
  const [c, x] = cvs(w, s * TILE);
  x.fillStyle = lit ? '#000' : '#fff';
  x.fillRect(0, 0, w, c.height);
  // [왼쪽, 폭, 위, 높이] 비율
  const wins = kind === 'front' ? [[0.06, 0.16, 0.26, 0.44], [0.34, 0.31, 0.16, 0.74], [0.72, 0.2, 0.16, 0.74]] : [[0.16, 0.24, 0.3, 0.36], [0.56, 0.32, 0.3, 0.4]];
  for (let r = 0; r < TILE; r++)
    wins.forEach(([a, b, t, h], i) => {
      const [px, py, pw, ph] = [a * w, (r + t) * s, b * w, h * s];
      if (lit) {
        if (rnd() < 0.42) {
          x.fillStyle = rnd() < 0.75 ? '#ffd9a0' : '#e9f0ff';
          x.fillRect(px, py, pw, ph);
        }
        return;
      }
      const v = 88 + rnd() * 30;
      x.fillStyle = '#5b6066';
      x.fillRect(px - 3, py - 3, pw + 6, ph + 6);
      x.fillStyle = `rgb(${v * 0.84},${v},${v * 1.14})`;
      x.fillRect(px, py, pw, ph);
      x.fillStyle = '#d9dadb';
      for (let k = 1; k < (b > 0.25 ? 3 : 2); k++) x.fillRect(px + (pw * k) / (b > 0.25 ? 3 : 2) - 1, py, 3, ph);
      if (kind === 'front' && i) {
        // 유리 난간
        x.fillStyle = 'rgba(196,212,218,.55)';
        x.fillRect(px, py + ph * 0.58, pw, ph * 0.42);
        x.fillStyle = '#eef0f0';
        x.fillRect(px, py + ph * 0.56, pw, 3);
      }
    });
  return tex(c);
}

/** 창 격자 텍스처. lit = 밤에 켜진 창 */
function wallTex(lit: boolean, rnd: () => number) {
  const s = 64;
  const [c, x] = cvs(s * TILE, s * TILE);
  x.fillStyle = lit ? '#000' : '#fff';
  x.fillRect(0, 0, c.width, c.height);
  for (let r = 0; r < TILE; r++)
    for (let k = 0; k < TILE; k++) {
      const px = k * s;
      const py = r * s;
      if (lit) {
        if (rnd() < 0.42) {
          x.fillStyle = rnd() < 0.75 ? '#ffd9a0' : '#e9f0ff';
          x.fillRect(px + 10, py + 14, 44, 32);
        }
        continue;
      }
      x.fillStyle = '#c9c9c6'; // 층 사이 띠
      x.fillRect(px, py, s, 3);
      const v = 96 + rnd() * 34;
      x.fillStyle = `rgb(${v * 0.86},${v},${v * 1.12})`;
      x.fillRect(px + 10, py + 14, 44, 32);
      x.fillStyle = '#eceae5';
      x.fillRect(px + 31, py + 14, 2, 32);
    }
  return tex(c);
}

export function buildSurroundings(data: SiteData): Surroundings {
  const rnd = random(651);
  const group = new THREE.Group();
  const T = data.terrain;
  const NEAR = data.near;
  const h = (i: number, j: number) => T.y[j * T.n + i];
  const heightAt = (x: number, z: number) => {
    const u = Math.min(T.n - 1.001, Math.max(0, (x + T.half) / T.cell));
    const v = Math.min(T.n - 1.001, Math.max(0, (z + T.half) / T.cell));
    const i = u | 0;
    const j = v | 0;
    const a = h(i, j) + (h(i + 1, j) - h(i, j)) * (u - i);
    const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * (u - i);
    return a + (b - a) * (v - j);
  };
  const slopeAt = (x: number, z: number) =>
    Math.hypot(heightAt(x + 60, z) - heightAt(x - 60, z), heightAt(x, z + 60) - heightAt(x, z - 60)) / 120;
  const hilly = (x: number, z: number) => slopeAt(x, z) > 0.13 || heightAt(x, z) > 75;

  /* ---------- 땅: 가까운 곳은 지도 텍스처, 먼 곳은 색만 ---------- */
  const R = 4096;
  const [gc, g2] = cvs(R, R);
  const k = R / (2 * NEAR);
  const X = (v: number) => (v + NEAR) * k;
  const path = (pts: Pt[], close: boolean) => {
    g2.beginPath();
    pts.forEach(([x, z], i) => (i ? g2.lineTo(X(x), X(z)) : g2.moveTo(X(x), X(z))));
    if (close) g2.closePath();
  };
  g2.fillStyle = '#b9b7ab';
  g2.fillRect(0, 0, R, R);
  for (let i = 0; i < 9000; i++) {
    // 산비탈 숲과 시가지 얼룩
    const x = (rnd() * 2 - 1) * NEAR;
    const z = (rnd() * 2 - 1) * NEAR;
    const wood = hilly(x, z);
    g2.fillStyle = wood ? ['#5b7549', '#667f52', '#526b43'][(rnd() * 3) | 0] : ['#b3b2a5', '#bfbdb2', '#a9ad97'][(rnd() * 3) | 0];
    g2.globalAlpha = wood ? 0.9 : 0.35;
    g2.beginPath();
    g2.arc(X(x), X(z), (wood ? 34 : 16) * (0.7 + rnd() * 0.6) * k, 0, 7);
    g2.fill();
  }
  g2.globalAlpha = 1;
  const GREEN = { wood: '#5d774b', park: '#8da56e', grass: '#97ab78', pitch: '#b39a78' };
  for (const kind of ['wood', 'park', 'grass', 'pitch'] as const)
    for (const g of data.greens) {
      if (g.kind !== kind) continue;
      g2.fillStyle = GREEN[kind];
      path(g.pts, true);
      g2.fill();
    }
  g2.fillStyle = '#a9b48f'; // 단지 조경
  path(data.site, true);
  g2.fill();
  g2.lineCap = g2.lineJoin = 'round';
  for (const w of data.waters) {
    path(w.pts, !w.w);
    if (w.w) {
      g2.strokeStyle = '#6d93a8';
      g2.lineWidth = w.w * k;
      g2.stroke();
    } else {
      g2.fillStyle = '#6d93a8';
      g2.fill();
    }
  }
  const stroke = (pts: Pt[], w: number, color: string, dash: number[] = []) => {
    g2.strokeStyle = color;
    g2.lineWidth = w * k;
    g2.setLineDash(dash.map((d) => d * k));
    path(pts, false);
    g2.stroke();
  };
  data.roads.forEach((r) => stroke(r.pts, r.w + (r.major ? 6 : 2), '#cbc7bc'));
  data.roads.forEach((r) => stroke(r.pts, r.w, '#63676b'));
  g2.lineCap = 'butt';
  data.roads.forEach((r) => r.major && stroke(r.pts, 0.8, '#e9d27a'));
  g2.setLineDash([]);
  const gt = tex(gc);
  gt.wrapS = gt.wrapT = THREE.ClampToEdgeWrapping;

  const near: number[] = [];
  const nearUv: number[] = [];
  const nearIx: number[] = [];
  const S = T.cell / 2;
  const nn = (2 * NEAR) / S + 1;
  for (let j = 0; j < nn; j++)
    for (let i = 0; i < nn; i++) {
      const x = -NEAR + i * S;
      const z = -NEAR + j * S;
      near.push(x, heightAt(x, z), z);
      nearUv.push(i / (nn - 1), 1 - j / (nn - 1));
      if (i && j) {
        const d = j * nn + i;
        nearIx.push(d - nn - 1, d - 1, d, d - nn - 1, d, d - nn);
      }
    }
  const surface = (p: number[], ix: number[], mat: THREE.Material, extra: [string, number[], number]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute(extra[0], new THREE.Float32BufferAttribute(extra[1], extra[2]));
    g.setIndex(ix);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  surface(near, nearIx, lam(0xc4c4c4, { map: gt }), ['uv', nearUv, 2]);

  const far: number[] = [];
  const farCol: number[] = [];
  const farIx: number[] = [];
  const c = new THREE.Color();
  for (let j = 0; j < T.n; j++)
    for (let i = 0; i < T.n; i++) {
      const x = -T.half + i * T.cell;
      const z = -T.half + j * T.cell;
      far.push(x, h(i, j), z);
      c.set(hilly(x, z) ? 0x5b7549 : 0xb1b1a4).offsetHSL(0, 0, (rnd() - 0.5) * 0.035);
      farCol.push(c.r, c.g, c.b);
      if (i && j && !(x > -NEAR && x <= NEAR && z > -NEAR && z <= NEAR)) {
        const d = j * T.n + i;
        farIx.push(d - T.n - 1, d - 1, d, d - T.n - 1, d, d - T.n);
      }
    }
  surface(far, farIx, lam(0xc4c4c4, { vertexColors: true }), ['color', farCol, 3]);

  /* ---------- 건물 ---------- */
  const wall = wallTex(false, rnd);
  const glow = wallTex(true, rnd);
  const cityMat = lam(0xd2d2d2, { map: wall, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0, vertexColors: true });
  const city = new Mass();
  const roof = new THREE.Color();
  for (const [ht, y, flat] of data.buildings) {
    const poly: Pt[] = [];
    for (let i = 0; i < flat.length; i += 2) poly.push([flat[i], flat[i + 1]]);
    if (ht > 17) c.setHSL(0.09 + rnd() * 0.03, 0.1, 0.8 + rnd() * 0.1);
    else c.setHSL(0.05 + rnd() * 0.06, 0.12 + rnd() * 0.14, 0.62 + rnd() * 0.2);
    roof.copy(c).multiplyScalar(0.72);
    city.add(poly, y, y + ht, c, roof);
  }
  const cityMesh = new THREE.Mesh(city.geometry(), cityMat);
  cityMesh.castShadow = cityMesh.receiveShadow = true;
  group.add(cityMesh);

  const dongs = new Map<string, THREE.Mesh>();
  const dongMats: THREE.MeshLambertMaterial[] = [];
  const labels = new THREE.Group();
  group.add(labels);
  const white = new THREE.Color(0xf6f3ec);
  const grey = new THREE.Color(0xb9b5ac);
  const face = (kind: 'front' | 'back') =>
    lam(0xd2d2d2, { map: dongTex(kind, false), emissive: 0xffffff, emissiveMap: dongTex(kind, true), emissiveIntensity: 0, vertexColors: true });
  const [frontMat, backMat, sideMat] = [face('front'), face('back'), lam(0xd2d2d2, { vertexColors: true })];
  const o = new THREE.Object3D();
  const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow: boolean, set: (i: number) => THREE.Color | null) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      const col = set(i);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (col) m.setColorAt(i, col);
    }
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    group.add(m);
    return m;
  };

  type Part = [number, number, number, number, number, number, number];
  const partMat = lam(0xe2dfd8);
  const dongParts = new Map<string, THREE.InstancedMesh>();
  for (const d of data.dongs) {
    /** 발코니 슬래브·세대 사이 날개벽·옥탑: [x, y, z, 길이, 높이, 두께, 회전] */
    const parts: Part[] = [];
    const p = Mass.ring(d.polygon);
    const top = d.floors * FH + 1.2;
    const slots = Object.values(d.slots ?? {});
    const dirs = [...new Set(slots.map((s) => s.azimuth))];
    // 세대가 가장 많은 쪽이 동의 앞면. 꺾인 동은 앞면이 둘이다
    const main = dirs.sort((x, y) => slots.filter((s) => s.azimuth === y).length - slots.filter((s) => s.azimuth === x).length)[0];
    const vec = (az: number): Pt => [Math.sin((az * Math.PI) / 180), -Math.cos((az * Math.PI) / 180)];
    const m = { front: new Mass(), back: new Mass(), side: new Mass() };
    p.forEach((q, i) => {
      const r = p[(i + 1) % p.length];
      const L = Math.hypot(r[0] - q[0], r[1] - q[1]);
      if (L < 0.05) return;
      const n: Pt = [-(r[1] - q[1]) / L, (r[0] - q[0]) / L];
      const dot = (az: number) => n[0] * vec(az)[0] + n[1] * vec(az)[1];
      const isFront = L > 7 && dirs.some((az) => dot(az) > 0.95);
      // 창 그림은 맨 위층까지만. 그 위 옥상 난간은 민벽
      const eave = d.floors * FH;
      m.side.wall(q, r, eave, eave, top, 0, 0, white);
      const at = (t: number): Pt => [q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t];
      if (isFront) {
        // 세대 경계에서 나눈다. 윤곽 꼭짓점이 경계와 다른 동도 창·날개벽이 세대에 맞게
        const cuts = [0, L];
        for (const s of slots) {
          const [dx, dz] = [s.x - q[0], s.z - q[1]];
          if (dot(s.azimuth) < 0.95 || Math.abs(dx * n[0] + dz * n[1]) > 2) continue;
          const c = (dx * (r[0] - q[0]) + dz * (r[1] - q[1])) / L;
          for (const e of [c - s.w / 2, c + s.w / 2]) if (cuts.every((v) => Math.abs(v - e) > 1.5) && e > 0 && e < L) cuts.push(e);
        }
        cuts.sort((x, y) => x - y);
        const [mx, mz] = at(0.5);
        const rot = Math.atan2(-(r[1] - q[1]), r[0] - q[0]);
        const wing = (t: number) => {
          const [x, z] = at(t);
          parts.push([x + n[0] * 0.2, 0, z + n[1] * 0.2, 0.25, eave, 0.4, rot]);
        };
        cuts.slice(1).forEach((end, c) => {
          const w = end - cuts[c];
          const k = Math.max(1, Math.round(w / 10.8));
          const [t0, t1] = [cuts[c] / L, end / L];
          const [cx, cz] = at((t0 + t1) / 2);
          const near = slots.reduce((x, y) => (Math.hypot(y.x - cx, y.z - cz) < Math.hypot(x.x - cx, x.z - cz) ? y : x));
          if (w > 6) m.front.wall(at(t0), at(t1), -1, 0, eave, near.flip ? k : 0, near.flip ? 0 : k, white);
          else m.side.wall(at(t0), at(t1), -1, 0, eave, 0, 0, white);
          for (let j = 0; j < k; j++) wing(t0 + ((t1 - t0) * j) / k);
        });
        wing(1);
        for (let f = 1; f <= d.floors; f++) parts.push([mx + n[0] * 0.2, f * FH - 0.2, mz + n[1] * 0.2, L, 0.2, 0.4, rot]);
      } else if (L > 2.5 && main !== undefined && dot(main) < -0.95) {
        // 짧은 벽에는 창 하나만 (텍스처의 왼쪽 절반), 긴 벽은 5.5m마다 창 둘
        m.back.wall(q, r, -1, 0, eave, 0, L < 4.4 ? 0.54 : Math.round(L / 5.5), white);
      } else m.side.wall(q, r, -1, 0, eave, 0, 0, white);
    });
    m.side.roof(p, top, grey);
    const all = new Mass();
    const g = new THREE.BufferGeometry();
    let start = 0;
    (['front', 'back', 'side'] as const).forEach((key, i) => {
      for (const v of ['pos', 'nor', 'uv', 'col'] as const) all[v] = all[v].concat(m[key][v]);
      const n = m[key].pos.length / 3;
      g.addGroup(start, n, i);
      start += n;
    });
    const geo = all.geometry();
    g.groups.forEach((x) => geo.addGroup(x.start, x.count, x.materialIndex));
    const mats = [frontMat, backMat, sideMat].map((x) => x.clone());
    dongMats.push(mats[0], mats[1]);
    const mesh = new THREE.Mesh(geo, mats);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.dong = d.id;
    dongs.set(d.id, mesh);
    group.add(mesh);

    // 옥탑: 계단실마다 하나 (앞면에서 9m 안쪽, 라인 사이)
    const [x0, x1, z0, z1] = bounds(d.polygon);
    if (main !== undefined) {
      const [fx, fz] = vec(main);
      const row = slots.filter((s) => s.azimuth === main);
      for (const s of row) {
        // 반전 안 된 세대는 왼쪽(앞면을 아래로 볼 때)이 계단실
        if (s.flip && row.some((t) => !t.flip && Math.hypot(t.x - s.x, t.z - s.z) < 13)) continue;
        const side = (s.flip ? 1 : -1) * (s.w / 2);
        const x = s.x - fx * 9 - fz * side;
        const z = s.z - fz * 9 + fx * side;
        if (inPoly(d.polygon, x, z)) parts.push([x, top - 0.1, z, 6, 4.2, 4.4, Math.atan2(-fx, -fz)]);
      }
    }
    dongParts.set(
      d.id,
      instanced(BOX, partMat, parts.length, true, (i) => {
        const [x, y, z, w, ht, dp, rot] = parts[i];
        o.position.set(x, y, z);
        o.scale.set(w, ht, dp);
        o.rotation.set(0, rot, 0);
        return null;
      }),
    );
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(labelCanvas(d.id)), fog: false }));
    sp.scale.set(17, 8.5, 1);
    sp.position.set((x0 + x1) / 2, top + 11, (z0 + z1) / 2);
    labels.add(sp);
  }

  // 수집 반경 밖 원경 (위치·크기를 지어낸 건물. 지평선이 비어 보이지 않을 정도만)
  const farB: [number, number, number, number, number][] = [];
  for (let i = 0; i < 9000 && farB.length < 2600; i++) {
    const x = (rnd() * 2 - 1) * 5600;
    const z = (rnd() * 2 - 1) * 5600;
    if (Math.max(Math.abs(x), Math.abs(z)) < NEAR + 30 || hilly(x, z)) continue;
    farB.push([x, z, 14 + rnd() * 34, rnd() < 0.35 ? 35 + rnd() * 40 : 7 + rnd() * 14, 12 + rnd() * 14]);
  }
  instanced(BOX, lam(0xd2d2d2), farB.length, false, (i) => {
    const [x, z, w, ht, d] = farB[i];
    o.position.set(x, heightAt(x, z) - SINK, z);
    o.scale.set(w, ht + SINK, d);
    o.rotation.y = rnd() * 3;
    return c.setHSL(0.09, 0.08, 0.72 + rnd() * 0.16);
  });

  /* ---------- 나무 ---------- */
  const trees: [number, number, number][] = [];
  const scatter = (poly: Pt[], per: number, max: number, ok: (x: number, z: number) => boolean, size: number) => {
    const [x0, x1, z0, z1] = bounds(poly);
    const n = Math.min(max, ((x1 - x0) * (z1 - z0)) / per);
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * (x1 - x0);
      const z = z0 + rnd() * (z1 - z0);
      if (Math.abs(x) < NEAR && Math.abs(z) < NEAR && inPoly(poly, x, z) && ok(x, z)) trees.push([x, z, size * (0.7 + rnd() * 0.6)]);
    }
  };
  const boxes = data.dongs.map((d) => bounds(d.polygon));
  const clear = (x: number, z: number) => boxes.every(([a, b, e, f]) => x < a - 3 || x > b + 3 || z < e - 3 || z > f + 3);
  scatter(data.site, 70, 900, (x, z) => clear(x, z) || !data.dongs.some((d) => d.polygon.some(([a, b]) => Math.hypot(a - x, b - z) < 9) || inPoly(d.polygon, x, z)), 0.85);
  const own = trees.length;
  for (const g of data.greens) {
    if (g.kind === 'wood') scatter(g.pts, 160, 900, () => true, 1.25);
    else if (g.kind === 'park') scatter(g.pts, 260, 260, () => true, 1);
  }
  for (let i = 0; i < 9000 && trees.length < 7000; i++) {
    const x = (rnd() * 2 - 1) * NEAR;
    const z = (rnd() * 2 - 1) * NEAR;
    if (hilly(x, z)) trees.push([x, z, 1.1 + rnd() * 0.6]);
  }
  const crown = new THREE.IcosahedronGeometry(2.6, 1).scale(1, 1.25, 1).translate(0, 5, 0);
  const trunk = new THREE.CylinderGeometry(0.18, 0.25, 2.6, 6).translate(0, 1.3, 0);
  const put = ([x, z, s]: [number, number, number]) => {
    o.position.set(x, heightAt(x, z), z);
    o.scale.set(s, s, s);
    o.rotation.y = rnd() * 6;
  };
  const leaf = lam(0xffffff);
  const green = () => c.setHSL(0.24 + rnd() * 0.07, 0.32, 0.27 + rnd() * 0.1);
  instanced(crown, leaf, own, true, (i) => (put(trees[i]), green()));
  instanced(trunk, lam(0x6b5442), own, true, (i) => (put(trees[i]), null));
  instanced(crown, leaf, trees.length - own, false, (i) => (put(trees[own + i]), green()));

  /* ---------- 강조 ---------- */
  const band = new THREE.Mesh(new THREE.BufferGeometry(), basic(0x1f5eff, { transparent: true, opacity: 0.55, depthWrite: false }));
  band.visible = false;
  band.renderOrder = 2;
  group.add(band);

  const find = (id: string) => data.dongs.find((d) => d.id === id);
  return {
    data,
    group,
    dongs,
    center(id) {
      const d = find(id);
      if (!d) return new THREE.Vector3(0, 25, 0);
      const [a, b, e, f] = bounds(d.polygon);
      return new THREE.Vector3((a + b) / 2, (d.floors * FH) / 2, (e + f) / 2);
    },
    place(id, line) {
      const s = find(id)?.slots?.[line];
      return s ? { x: s.x, z: s.z, azimuth: s.azimuth } : null;
    },
    focus(id, floor) {
      dongs.forEach((m, key) => (m.material as THREE.MeshLambertMaterial[]).forEach((x) => x.color.setHex(key === id ? 0x9db6ff : 0xd2d2d2)));
      band.visible = false;
      const d = id ? find(id) : undefined;
      if (!d || !floor) return;
      const [a, b, e, f] = bounds(d.polygon);
      const [cx, cz] = [(a + b) / 2, (e + f) / 2];
      const grow = d.polygon.map(([x, z]): Pt => [cx + (x - cx) * 1.012, cz + (z - cz) * 1.012]);
      const m = new Mass();
      m.add(grow, (floor - 1) * FH + 0.15, floor * FH - 0.15, white, white, 0);
      band.geometry.dispose();
      band.geometry = m.geometry();
      band.visible = true;
    },
    setInside(id) {
      dongs.forEach((m, key) => (m.castShadow = key !== id));
      // 자기 동의 슬래브·날개벽이 창 앞을 가리지 않게 숨긴다
      dongParts.forEach((m, key) => (m.visible = key !== id));
      labels.visible = !id; // 창밖에는 동 번호를 띄우지 않는다
    },
    setGlow(v) {
      cityMat.emissiveIntensity = v * 0.8;
      dongMats.forEach((m) => (m.emissiveIntensity = v * 0.8));
    },
  };
}
