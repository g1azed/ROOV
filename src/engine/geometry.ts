import * as THREE from 'three';
import { clamp } from './util';

type Parent = THREE.Object3D;
type Mat = THREE.Material;

/** 바닥(y=0) 기준 단위 박스·실린더 */
export const BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
export const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 24).translate(0, 0.5, 0);
export const SPH = new THREE.SphereGeometry(1, 20, 14);
const LEG = new THREE.CylinderGeometry(0.022, 0.014, 1, 12).translate(0, 0.5, 0);

const rgCache = new Map<string, THREE.BufferGeometry>();

/**
 * 모서리가 둥근 박스. 박스 분할 정점을 안쪽 박스로 클램프한 뒤 반지름 r만큼 밀어내고,
 * 노멀을 해석적으로 지정해서 면 사이 이음매가 생기지 않는다. 크기별로 캐시한다.
 */
export function rgeo(w: number, h: number, d: number, r: number) {
  r = Math.min(r, w * 0.49, h * 0.49, d * 0.49);
  const key = [w, h, d, r].map((v) => v.toFixed(3)).join('|');
  const hit = rgCache.get(key);
  if (hit) return hit;
  const n = 8;
  const z = 3; // 양쪽 라운드 구간 분할 수
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const P = g.attributes.position as THREE.BufferAttribute;
  const N = g.attributes.normal as THREE.BufferAttribute;
  const hs = [w / 2, h / 2, d / 2];
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  const map = (t: number, hh: number) => {
    const u = Math.round((t + 0.5) * n * 1000) / 1000;
    if (u <= z) return -hh + r * (u / z);
    if (u >= n - z) return hh - r * ((n - u) / z);
    return -hh + r + 2 * (hh - r) * ((u - z) / (n - 2 * z));
  };
  for (let i = 0; i < P.count; i++) {
    for (let a = 0; a < 3; a++) {
      p[a] = map(P.getComponent(i, a), hs[a]);
      q[a] = clamp(p[a], -(hs[a] - r), hs[a] - r);
    }
    const dx = p[0] - q[0];
    const dy = p[1] - q[1];
    const dz = p[2] - q[2];
    const L = Math.hypot(dx, dy, dz);
    if (L > 1e-6) {
      P.setXYZ(i, q[0] + (dx / L) * r, q[1] + (dy / L) * r, q[2] + (dz / L) * r);
      N.setXYZ(i, dx / L, dy / L, dz / L);
    } else P.setXYZ(i, p[0], p[1], p[2]);
  }
  rgCache.set(key, g);
  return g;
}

// 배치 헬퍼: (x, z)는 중심, y는 바닥 높이
export function mesh(g: Parent, geo: THREE.BufferGeometry, m: Mat, x: number, y: number, z: number) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
}
export function box(g: Parent, w: number, h: number, d: number, m: Mat, x: number, y: number, z: number) {
  const o = mesh(g, BOX, m, x, y, z);
  o.scale.set(w, h, d);
  return o;
}
export function rb(g: Parent, w: number, h: number, d: number, r: number, m: Mat, x: number, y: number, z: number) {
  return mesh(g, rgeo(w, h, d, r), m, x, y + h / 2, z);
}
export function cyl(g: Parent, r: number, h: number, m: Mat, x: number, y: number, z: number) {
  const o = mesh(g, CYL, m, x, y, z);
  o.scale.set(r * 2, h, r * 2);
  return o;
}
export function sph(g: Parent, r: number, m: Mat, x: number, y: number, z: number) {
  const o = mesh(g, SPH, m, x, y, z);
  o.scale.set(r, r, r);
  return o;
}
/** 가구 단위 그룹. 가구는 앞면이 +z를 보도록 만들고 ry로 돌린다 */
export function grp(p: Parent, x: number, z: number, ry = 0, y = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  p.add(g);
  return g;
}
export function leg(g: Parent, h: number, m: Mat, x: number, z: number, y = 0) {
  const o = mesh(g, LEG, m, x, y, z);
  o.scale.set(1, h, 1);
  return o;
}
