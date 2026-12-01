// 세대 평면 데이터. 로컬 좌표: x = 동쪽(m), z = 남쪽(m), z = D(8.4)가 남측 창.
import type * as THREE from 'three';
import { D, type Span, type UnitType } from '../config';
import { PI } from '../util';
import type { Gap } from './furniture';
import {
  art,
  bathroom,
  bed,
  bookshelf,
  coffeeTable,
  desk,
  diningSet,
  floorLamp,
  fridge,
  kitchen,
  nightstand,
  plant,
  roundDining,
  sofa,
  tvSet,
  wardrobe,
} from './furniture';
import { box, rb } from '../geometry';
import { getMaterials } from './materials';

export interface Room {
  n: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface Spot {
  /** 지점 이름 (UI 칩) */
  n: string;
  x: number;
  z: number;
  /** 바라볼 지점 */
  lx: number;
  lz: number;
  /** 시선 상하 각도(rad) */
  p?: number;
}

export interface Layout {
  rooms: Room[];
  /** 내부 칸막이 벽 [x1, z1, x2, z2, 개구부] */
  walls: [number, number, number, number, Gap[]][];
  /** 현관문 구간 (북측 벽) */
  door: Span;
  /** 북측 창 구간 */
  northWindows: Span[];
  spots: Spot[];
  /** 천장 조명 위치 [x, z] */
  lights: [number, number][];
  furnish(g: THREE.Object3D): void;
}

export const LAYOUTS: Record<UnitType, Layout> = {
  A: {
    rooms: [
      { n: '거실', x: 0, z: 3.8, w: 5.9, d: 4.6 },
      { n: '주방·식당', x: 0, z: 0, w: 5.9, d: 3.8 },
      { n: '안방', x: 5.9, z: 3.8, w: 4.6, d: 4.6 },
      { n: '작은방', x: 5.9, z: 0, w: 2.6, d: 3.8 },
      { n: '욕실', x: 8.5, z: 0, w: 2, d: 3.8 },
    ],
    walls: [
      [5.9, 0, 5.9, D, [[2.6, 3.5], [4.1, 5]]],
      [5.9, 3.8, 10.5, 3.8, [[8.9, 9.8]]],
      [8.5, 0, 8.5, 3.8, []],
    ],
    door: [4.6, 5.5],
    northWindows: [[6.3, 8.1]],
    spots: [
      { n: '현관', x: 5.05, z: 0.75, lx: 2.5, lz: 7 },
      { n: '주방', x: 3.2, z: 3.5, lx: 1.8, lz: 0 },
      { n: '거실', x: 5.3, z: 4.3, lx: 0.5, lz: 8.4 },
      { n: '창가', x: 2.2, z: 7.7, lx: 2.2, lz: 30, p: -0.04 },
      { n: '안방', x: 6.4, z: 4.5, lx: 10.5, lz: 8.2 },
      { n: '작은방', x: 6.3, z: 3.2, lx: 8, lz: 0.4 },
      { n: '욕실', x: 9.35, z: 3.3, lx: 9.5, lz: 0 },
    ],
    lights: [[2.9, 6.1], [2.4, 2.3], [8.2, 6.1], [7.2, 1.9], [9.5, 1.9], [5.1, 1]],
    furnish(g) {
      const m = getMaterials();
      // 거실
      box(g, 2.6, 0.012, 3.1, m.rug, 1.8, 0, 6.3);
      sofa(g, 0.6, 6.3, PI / 2, 2.5);
      coffeeTable(g, 1.85, 6.3);
      art(g, 0.14, 1.2, 6.3, PI / 2, 1, 1.25, 0);
      box(g, 0.02, 2.32, 3, m.walnut, 5.83, 0, 6.6);
      tvSet(g, 5.6, 6.6, -PI / 2, 2);
      floorLamp(g, 0.42, 8);
      plant(g, 5.3, 7.9, 1.05);
      plant(g, 0.45, 4.3, 0.8);
      // 주방·식당
      kitchen(g, 1.85, 0.43, 0, 3.5);
      fridge(g, 4, 0.47, 0, 0.82);
      diningSet(g, 2.4, 2.35, 1.6, 0.9);
      // 현관
      box(g, 1.4, 0.015, 1.2, m.bigTile, 5.15, 0, 0.66);
      rb(g, 0.38, 2.1, 1.1, 0.005, m.door, 5.64, 0, 1.9);
      box(g, 0.004, 1.6, 0.5, m.mirror, 5.44, 0.3, 1.62);
      // 안방
      bed(g, 9.3, 6.3, -PI / 2, 1.6, 2.1);
      nightstand(g, 10.18, 5.1, -PI / 2);
      nightstand(g, 10.18, 7.5, -PI / 2);
      wardrobe(g, 7.45, 4.18, 0, 2.5);
      box(g, 1.9, 0.012, 2.7, m.rug2, 8.35, 0, 6.3);
      plant(g, 6.3, 7.95, 0.85);
      art(g, 10.36, 1.45, 6.3, -PI / 2, 0.8, 0.55, 1);
      // 작은방
      desk(g, 6.65, 0.45, 0, 1.2);
      bed(g, 7.88, 1.27, 0, 0.95, 2);
      bookshelf(g, 6.1, 2.1, PI / 2, 0.8, 1.6);
      // 욕실
      bathroom(g, 8.5, 0, 2, 3.8, { tub: [1.78, 0.75, 9.5, 0.5], vanity: [10.1, 2.5, -PI / 2], toilet: [8.82, 2.85, PI / 2] });
    },
  },
  B: {
    rooms: [
      { n: '거실', x: 0, z: 3.8, w: 4.3, d: 4.6 },
      { n: '주방·식당', x: 0, z: 0, w: 2.4, d: 3.8 },
      { n: '욕실', x: 2.4, z: 0, w: 1.9, d: 2.4 },
      { n: '작은방', x: 4.3, z: 0, w: 3.2, d: 3.8 },
      { n: '안방', x: 4.3, z: 3.8, w: 3.2, d: 4.6 },
    ],
    walls: [
      [2.4, 0, 2.4, 2.4, [[1.4, 2.2]]],
      [2.4, 2.4, 4.3, 2.4, []],
      [4.3, 0, 4.3, D, [[2.7, 3.6], [4.1, 5]]],
      [4.3, 3.8, 7.5, 3.8, []],
    ],
    door: [1.3, 2.2],
    northWindows: [[4.7, 7]],
    spots: [
      { n: '현관', x: 1.75, z: 0.75, lx: 2.6, lz: 8 },
      { n: '주방', x: 1.7, z: 3.3, lx: 0, lz: 1 },
      { n: '거실', x: 3.6, z: 4.3, lx: 0.3, lz: 8.2 },
      { n: '창가', x: 1.5, z: 7.7, lx: 1.5, lz: 30, p: -0.04 },
      { n: '안방', x: 4.8, z: 4.5, lx: 7.5, lz: 8.2 },
      { n: '작은방', x: 4.8, z: 3.2, lx: 6.9, lz: 0.4 },
      { n: '욕실', x: 2.85, z: 1.8, lx: 4.3, lz: 0.6 },
    ],
    lights: [[2.1, 6.2], [1.3, 2], [5.9, 6.1], [5.9, 1.9], [3.35, 1.2]],
    furnish(g) {
      const m = getMaterials();
      // 거실
      box(g, 2.3, 0.012, 2.9, m.rug, 2.15, 0, 6.6);
      sofa(g, 3.79, 6.6, -PI / 2, 2.1);
      coffeeTable(g, 2.55, 6.6, 0.4);
      art(g, 4.2, 1.2, 6.6, -PI / 2, 0.9, 1.1, 2);
      box(g, 0.02, 2.32, 2.8, m.walnut, 0.13, 0, 6.6);
      tvSet(g, 0.36, 6.6, PI / 2, 1.8);
      floorLamp(g, 0.42, 8.05);
      plant(g, 3.9, 8, 0.95);
      roundDining(g, 1.3, 4.6);
      // 주방·현관
      kitchen(g, 0.43, 1.6, PI / 2, 2.9);
      fridge(g, 0.95, 0.47, 0, 0.62);
      box(g, 0.9, 0.015, 1, m.bigTile, 1.75, 0, 0.56);
      rb(g, 0.38, 2.1, 1.1, 0.005, m.door, 2.15, 0, 0.7);
      // 욕실
      bathroom(g, 2.4, 0, 1.9, 2.4, { tub: [1.7, 0.72, 3.35, 0.47], vanity: [4.0, 1.65, -PI / 2], toilet: [2.9, 2.05, PI] });
      // 작은방
      desk(g, 5.15, 0.45, 0, 1.2);
      bed(g, 6.9, 1.27, 0, 0.95, 2);
      plant(g, 7.1, 3.4, 0.7);
      // 안방
      bed(g, 6.36, 6.4, -PI / 2, 1.5, 2);
      nightstand(g, 7.2, 5.3, -PI / 2);
      nightstand(g, 7.2, 7.5, -PI / 2);
      wardrobe(g, 5.9, 4.18, 0, 2.6);
      box(g, 1.7, 0.012, 2.3, m.rug2, 5.55, 0, 6.4);
      art(g, 7.36, 1.45, 6.4, -PI / 2, 0.7, 0.5, 1);
    },
  },
};

/** 지점이 속한 방 (없으면 가장 가까운 방) */
export function roomAt(layout: Layout, px: number, pz: number): Room {
  const inside = layout.rooms.find((r) => px >= r.x && px <= r.x + r.w && pz >= r.z && pz <= r.z + r.d);
  if (inside) return inside;
  const dist = (r: Room) => Math.hypot(px - (r.x + r.w / 2), pz - (r.z + r.d / 2));
  return layout.rooms.reduce((a, b) => (dist(a) < dist(b) ? a : b));
}
