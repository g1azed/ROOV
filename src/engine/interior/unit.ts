import * as THREE from 'three';
import { CEIL, D, TY, type UnitType } from '../config';
import { tex } from '../canvas';
import { box, cyl, rb } from '../geometry';
import { std } from '../materials';
import { floorCanvas } from '../textures';
import { PI, reseed } from '../util';
import { curtains, wall } from './furniture';
import { LAYOUTS } from './layouts';
import { getMaterials } from './materials';

export interface UnitModel {
  group: THREE.Group;
  lights: THREE.PointLight[];
  /** 세대 바운딩 크기 [x, z] (m) */
  size: [number, number];
  /** 라이트맵을 쓰는 재질 (GLB 세대). 시간대마다 세기를 바꾼다 */
  lightMapped?: THREE.MeshStandardMaterial[];
}

let floorC: HTMLCanvasElement | null = null;
/** 바닥 재질은 타입별로 한 번만 만든다 (반복 수가 세대 폭에 따라 달라서 타입마다 하나) */
const floorMats: Partial<Record<UnitType, THREE.MeshStandardMaterial>> = {};

/** 세대 하나를 통째로 만든다. 그룹 원점 = 세대 북서쪽 바닥 모서리 */
export function buildUnit(t: UnitType): UnitModel {
  const m = getMaterials();
  const L = LAYOUTS[t];
  const W = TY[t].W;
  const g = new THREE.Group();
  const lights: THREE.PointLight[] = [];
  reseed(101); // 소품 배치가 매번 같도록

  floorC ??= floorCanvas();
  floorMats[t] ??= std(0xffffff, 0.42, { map: tex(floorC, W / 2.6, D / 2.6) });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMats[t]);
  fl.rotation.x = -PI / 2;
  fl.position.set(W / 2, 0.004, D / 2);
  g.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(W, D), m.ceil);
  ce.rotation.x = PI / 2;
  ce.position.set(W / 2, CEIL, D / 2);
  g.add(ce);
  box(g, W - 0.24, 0.012, 0.2, m.pelmet, W / 2, CEIL - 0.012, D - 0.2); // 커튼박스

  // 외벽
  wall(g, 0, D - 0.06, W, D - 0.06, TY[t].south.map(([a, b]) => [a, b, 0.3, 2.3]));
  wall(g, 0, 0.06, W, 0.06, [[L.door[0], L.door[1], 0, 2.1], ...L.northWindows.map(([a, b]): [number, number, number, number] => [a, b, 1.1, 2.1])]);
  const dc = (L.door[0] + L.door[1]) / 2;
  rb(g, 0.9, 2.08, 0.06, 0.01, m.entryDoor, dc, 0, 0.1);
  rb(g, 0.03, 0.3, 0.04, 0.01, m.metal, dc + 0.32, 0.9, 0.15);
  wall(g, 0.06, 0, 0.06, D);
  wall(g, W - 0.06, 0, W - 0.06, D);
  // 내벽·커튼·가구
  L.walls.forEach(([a, b, c, d, gp]) => wall(g, a, b, c, d, gp));
  TY[t].south.forEach(([a, b]) => curtains(g, a, b));
  L.furnish(g);

  // 다운라이트 + 실내 조명
  L.lights.forEach(([x, z]) => {
    const l = new THREE.PointLight(0xffd2a0, 1, 7, 1.6);
    l.position.set(x, 2.15, z);
    g.add(l);
    lights.push(l);
    [-0.5, 0.5].forEach((dx) => {
      cyl(g, 0.05, 0.008, m.led, x + dx, CEIL - 0.008, z);
      cyl(g, 0.065, 0.006, m.metal, x + dx, CEIL - 0.006, z);
    });
  });

  const noShadow = new Set<THREE.Material>([m.glass, m.shade, m.led]);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.receiveShadow = true;
      o.castShadow = !noShadow.has(o.material as THREE.Material);
    }
  });
  return { group: g, lights, size: [W, D] };
}

/** 세대 그룹 해제 (공유 지오메트리·재질은 남긴다) */
export function disposeUnit(u: UnitModel) {
  u.group.removeFromParent();
  u.group.traverse((o) => {
    if (o instanceof THREE.Mesh && (o.geometry.type === 'PlaneGeometry' || o.geometry.type === 'ShapeGeometry')) o.geometry.dispose();
  });
}
