// 평면 JSON(asset-spec.md 6장) → 세대 3D. GLB가 나오기 전 검수·미리보기용 절차적 세대 (빈 집).
// 실제 평면도에서 나온 JSON은 이용 허락 전까지 개발 서버에서만 읽는다 (src/data/complexes.ts).
import * as THREE from 'three';
import { CEIL } from '../config';
import { tex } from '../canvas';
import { cyl } from '../geometry';
import { std } from '../materials';
import { floorCanvas } from '../textures';
import { PI } from '../util';
import { wall, type Gap } from './furniture';
import type { Spot } from './layouts';
import { getMaterials } from './materials';
import type { UnitModel } from './unit';

type Pt = [number, number];

export interface PlanRoom {
  id: string;
  name: string;
  polygon: Pt[];
  estimated?: boolean;
  service?: boolean;
}

export interface PlanOpening {
  type: 'door' | 'window' | 'open';
  room: string;
  wall: [Pt, Pt];
  offset: number;
  width: number;
  height: number;
  sill?: number;
  estimated?: boolean;
  note?: string;
}

export interface PlanJSON {
  id: string;
  name: string;
  ceilingHeight?: number;
  wallThickness?: number;
  extent: Pt;
  rooms: PlanRoom[];
  openings: PlanOpening[];
  reviewStatus?: string;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** 좌우 반전 평면 (x → W − x). offset은 벽 시작점 기준이라 그대로 둔다 */
export function mirrorPlan(plan: PlanJSON): PlanJSON {
  const flip = ([x, z]: Pt): Pt => [r2(plan.extent[0] - x), z];
  return {
    ...plan,
    rooms: plan.rooms.map((r) => ({ ...r, polygon: r.polygon.map(flip) })),
    openings: plan.openings.map((o) => ({ ...o, wall: [flip(o.wall[0]), flip(o.wall[1])] })),
  };
}

/** 개구부의 축·위치·구간 */
function span(o: PlanOpening) {
  const [[x1, z1], [x2, z2]] = o.wall;
  const ax = Math.abs(z1 - z2) < 1e-6; // x축 방향 벽
  const a0 = ax ? x1 : z1;
  const dir = Math.sign((ax ? x2 : z2) - a0) || 1;
  const p = a0 + dir * o.offset;
  const q = a0 + dir * (o.offset + o.width);
  return { ax, c: r2(ax ? z1 : x1), a: r2(Math.min(p, q)), b: r2(Math.max(p, q)) };
}

export function bbox(poly: Pt[]) {
  const xs = poly.map((p) => p[0]);
  const zs = poly.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

export function inside(poly: Pt[], x: number, z: number) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
}

export function polyArea(poly: Pt[]) {
  let s = 0;
  poly.forEach(([x1, z1], i) => {
    const [x2, z2] = poly[(i + 1) % poly.length];
    s += x1 * z2 - x2 * z1;
  });
  return Math.abs(s) / 2;
}

/** 방 안쪽의 대표점 (바운딩 박스 중심이 밖이면 꼭짓점 평균 쪽으로) */
export function roomCenter(r: PlanRoom): Pt {
  const b = bbox(r.polygon);
  const c: Pt = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  if (inside(r.polygon, c[0], c[1])) return c;
  const n = r.polygon.length;
  return [r.polygon.reduce((s, p) => s + p[0], 0) / n, r.polygon.reduce((s, p) => s + p[1], 0) / n];
}

/** 모든 방 테두리를 축별 직선으로 모아 벽 구간을 만들고, open 구간은 비운다 */
function wallSegments(plan: PlanJSON) {
  const lines = new Map<string, { ax: boolean; c: number; edges: [number, number][]; cuts: number[] }>();
  const line = (ax: boolean, c: number) => {
    const k = `${ax ? 'x' : 'z'}${c}`;
    let l = lines.get(k);
    if (!l) lines.set(k, (l = { ax, c, edges: [], cuts: [] }));
    return l;
  };
  for (const r of plan.rooms) {
    r.polygon.forEach(([x1, z1], i) => {
      const [x2, z2] = r.polygon[(i + 1) % r.polygon.length];
      const ax = Math.abs(z1 - z2) < 1e-6;
      if (!ax && Math.abs(x1 - x2) > 1e-6) return; // 사선 벽은 아직 없음
      const l = line(ax, r2(ax ? z1 : x1));
      const a = r2(Math.min(ax ? x1 : z1, ax ? x2 : z2));
      const b = r2(Math.max(ax ? x1 : z1, ax ? x2 : z2));
      l.edges.push([a, b]);
      l.cuts.push(a, b);
    });
  }
  const opens = plan.openings.filter((o) => o.type === 'open').map(span);
  const out: { ax: boolean; c: number; a: number; b: number }[] = [];
  for (const l of lines.values()) {
    const os = opens.filter((o) => o.ax === l.ax && o.c === l.c);
    const cuts = [...new Set([...l.cuts, ...os.flatMap((o) => [o.a, o.b])])].sort((p, q) => p - q);
    let cur: [number, number] | null = null;
    for (let i = 0; i < cuts.length - 1; i++) {
      const m = (cuts[i] + cuts[i + 1]) / 2;
      const solid = l.edges.some(([a, b]) => m > a && m < b) && !os.some((o) => m > o.a && m < o.b);
      if (solid && cur && Math.abs(cur[1] - cuts[i]) < 1e-6) cur[1] = cuts[i + 1];
      else if (solid) {
        if (cur) out.push({ ax: l.ax, c: l.c, a: cur[0], b: cur[1] });
        cur = [cuts[i], cuts[i + 1]];
      } else if (cur) {
        out.push({ ax: l.ax, c: l.c, a: cur[0], b: cur[1] });
        cur = null;
      }
    }
    if (cur) out.push({ ax: l.ax, c: l.c, a: cur[0], b: cur[1] });
  }
  return out;
}

const LABEL: Record<string, string> = {
  entrance: '현관', living: '거실', kitchen: '주방', master: '안방', dress: '드레스룸', bath2: '욕실2',
  bed1: '침실1', bed2: '침실2', bath1: '욕실1', balcony: '발코니', laundry: '세탁실',
};
const SPOT_ORDER = ['entrance', 'living', 'kitchen', 'master', 'dress', 'bath2', 'bed1', 'bed2', 'bath1', 'balcony', 'laundry'];

/** 방마다 서 있을 지점. 창이 있으면 방 가운데서 창을 보고, 없으면 문 안쪽에서 방 안을 본다 */
export function planSpots(plan: PlanJSON): Spot[] {
  const spots: Spot[] = [];
  for (const id of SPOT_ORDER) {
    const r = plan.rooms.find((x) => x.id === id);
    if (!r) continue;
    const [cx, cz] = roomCenter(r);
    const mine = plan.openings.filter((o) => o.room === id);
    const win = mine.filter((o) => o.type === 'window').sort((a, b) => b.width - a.width)[0];
    const door = mine.find((o) => o.type === 'door');
    const mid = (o: PlanOpening): Pt => {
      const s = span(o);
      const m = (s.a + s.b) / 2;
      return s.ax ? [m, s.c] : [s.c, m];
    };
    if (id === 'entrance' && door) {
      const [dx, dz] = mid(door);
      const lv = plan.rooms.find((x) => x.id === 'living');
      const [lx, lz] = lv ? roomCenter(lv) : [cx, cz + 3];
      spots.push({ n: LABEL[id], x: dx, z: dz + 0.7, lx, lz });
    } else if (win) {
      const [wx, wz] = mid(win);
      spots.push({ n: LABEL[id], x: cx, z: cz, lx: wx, lz: wz });
      if (id === 'living') spots.push({ n: '거실 창가', x: wx, z: wz - 1.1, lx: wx, lz: wz + 30, p: -0.04 });
    } else if (door) {
      const [dx, dz] = mid(door);
      const k = 0.55 / (Math.hypot(cx - dx, cz - dz) || 1);
      const px = dx + (cx - dx) * k;
      const pz = dz + (cz - dz) * k;
      spots.push({ n: LABEL[id], x: px, z: pz, lx: 2 * cx - px, lz: 2 * cz - pz });
    } else spots.push({ n: LABEL[id], x: cx, z: cz, lx: cx, lz: cz + 1 });
  }
  return spots;
}

let woodMat: THREE.MeshStandardMaterial | null = null;
const WET = new Set(['bath1', 'bath2']);
const HARD = new Set(['entrance', 'balcony', 'shelter', 'laundry', 'ac']);

/** 평면 JSON으로 빈 세대를 만든다. 그룹 원점 = 평면 좌표 (0, 0) */
export function buildPlanUnit(plan: PlanJSON): UnitModel {
  const m = getMaterials();
  const g = new THREE.Group();
  const lights: THREE.PointLight[] = [];
  woodMat ??= std(0xffffff, 0.42, { map: tex(floorCanvas(), 1 / 2.6, 1 / 2.6) });

  // 바닥·천장 (방마다 다각형)
  for (const r of plan.rooms) {
    if (r.id.startsWith('ps')) continue;
    const shape = (flip: number) => new THREE.Shape(r.polygon.map(([x, z]) => new THREE.Vector2(x, flip * z)));
    const fm = WET.has(r.id) ? m.tile : HARD.has(r.id) ? m.bigTile : woodMat;
    const fl = new THREE.Mesh(new THREE.ShapeGeometry(shape(-1)), fm);
    fl.rotation.x = -PI / 2;
    fl.position.y = 0.004;
    g.add(fl);
    const ce = new THREE.Mesh(new THREE.ShapeGeometry(shape(1)), m.ceil);
    ce.rotation.x = PI / 2;
    ce.position.y = CEIL;
    g.add(ce);
  }

  // 벽 + 문·창 개구부
  const gaps = plan.openings
    .filter((o) => o.type !== 'open')
    .map((o) => {
      const s = span(o);
      const sill = o.type === 'door' ? 0 : Math.max(0.05, o.sill ?? 0.9);
      const head = Math.min(CEIL - 0.05, o.type === 'door' ? o.height : sill + o.height);
      return { ...s, gap: [s.a, s.b, sill, head] as Gap };
    });
  for (const s of wallSegments(plan)) {
    const gs = gaps.filter((p) => p.ax === s.ax && p.c === s.c && p.a >= s.a - 0.01 && p.b <= s.b + 0.01).map((p) => p.gap);
    if (s.ax) wall(g, s.a, s.c, s.b, s.c, gs);
    else wall(g, s.c, s.a, s.c, s.b, gs);
  }

  // 조명: 사람이 머무는 방마다 하나
  for (const r of plan.rooms) {
    if (r.id.startsWith('ps') || r.id === 'ac' || polyArea(r.polygon) < 2.2) continue;
    const [x, z] = roomCenter(r);
    const l = new THREE.PointLight(0xffd2a0, 1, 7, 1.6);
    l.position.set(x, 2.15, z);
    g.add(l);
    lights.push(l);
    cyl(g, 0.06, 0.008, m.led, x, CEIL - 0.008, z);
  }

  const noShadow = new Set<THREE.Material>([m.glass, m.led]);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.receiveShadow = true;
      o.castShadow = !noShadow.has(o.material as THREE.Material);
    }
  });
  return { group: g, lights, size: plan.extent };
}
