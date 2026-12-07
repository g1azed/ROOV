// 절차적 가구·건축 요소. 모든 가구는 앞면이 +z, 바닥 y=0 기준으로 만들고 grp()로 회전·배치한다.
import * as THREE from 'three';
import { CEIL, D, T } from '../config';
import { box, cyl, grp, leg, mesh, rb, sph } from '../geometry';
import { PI, clamp, rnd } from '../util';
import { model } from '../models';
import { getMaterials } from './materials';

type G = THREE.Object3D;
const M = () => getMaterials();
const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

/** 창·문 개구부: [시작, 끝, 창대 높이(0이면 문), 상부 높이] */
export type Gap = [number, number, number?, number?];

/**
 * 축 정렬 벽. 개구부를 비우고 문틀·창틀·멀리언·유리·창대·걸레받이까지 만든다.
 * x1===x2면 z축 방향 벽, z1===z2면 x축 방향 벽.
 */
export function wall(g: G, x1: number, z1: number, x2: number, z2: number, gaps: Gap[] = []) {
  const m = M();
  const ax = z1 === z2;
  const a0 = ax ? x1 : z1;
  const a1 = ax ? x2 : z2;
  const put = (a: number, b: number, y0: number, y1: number, mat: THREE.Material, th: number) => {
    const L = b - a;
    const c = (a + b) / 2;
    return ax ? box(g, L, y1 - y0, th, mat, c, y0, z1) : box(g, th, y1 - y0, L, mat, x1, y0, c);
  };
  const seg = (a: number, b: number, y0: number, y1: number, mat: THREE.Material = m.wall, th = T) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    put(a, b, y0, y1, mat, th);
    if (y0 === 0 && mat === m.wall) put(a, b, 0, 0.08, m.base, th + 0.024); // 걸레받이
  };
  let cur = a0;
  [...gaps]
    .sort((p, q) => p[0] - q[0])
    .forEach(([a, b, sill = 0, head = 2.1]) => {
      seg(cur, a, 0, CEIL);
      seg(a, b, 0, sill);
      seg(a, b, head, CEIL);
      if (sill > 0) {
        seg(a, b, sill, head, m.glass, 0.02);
        seg(a, b, sill - 0.03, sill, m.greige, T + 0.2); // 창대
        seg(a, b, sill, sill + 0.06, m.frame, 0.14);
        seg(a, b, head - 0.06, head, m.frame, 0.14);
        const n = Math.max(1, Math.round((b - a) / 1.4));
        for (let i = 0; i <= n; i++) {
          const p = clamp(a + ((b - a) * i) / n, a + 0.03, b - 0.03);
          seg(p - 0.03, p + 0.03, sill, head, m.frame, 0.14);
        }
      } else {
        seg(a - 0.05, a, 0, head + 0.05, m.base, T + 0.04); // 문틀
        seg(b, b + 0.05, 0, head + 0.05, m.base, T + 0.04);
        seg(a, b, head, head + 0.05, m.base, T + 0.04);
      }
      cur = b;
    });
  seg(cur, a1, 0, CEIL);
}

/** 남측 창 양옆 주름 커튼 */
export function curtains(g: G, a: number, b: number) {
  ([[a - 0.05, 0.42], [b + 0.05 - 0.42, 0.42]] as const).forEach(([x0, w]) => {
    const geo = new THREE.PlaneGeometry(w, CEIL - 0.06, 28, 1);
    const P = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < P.count; i++) P.setZ(i, Math.sin((P.getX(i) / w + 0.5) * PI * 7) * 0.035);
    geo.computeVertexNormals();
    const c = new THREE.Mesh(geo, M().curtain);
    c.position.set(x0 + w / 2, (CEIL - 0.06) / 2 + 0.02, D - 0.22);
    g.add(c);
  });
}

export function sofa(p: G, x: number, z: number, ry: number, len: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  // GLB(Codex 제작)가 있으면 그것을 쓰고, 없으면 아래 절차적 소파
  const glb = model(len > 2.2 ? 'sofa-3seat' : 'sofa-2seat');
  if (glb) {
    g.add(glb);
    return;
  }
  corners.forEach(([a, b]) => leg(g, 0.1, m.walnut, a * (len / 2 - 0.12), b * 0.34));
  rb(g, len, 0.26, 0.9, 0.04, m.fab, 0, 0.1, 0);
  rb(g, len, 0.5, 0.22, 0.07, m.fab, 0, 0.3, -0.34);
  [-1, 1].forEach((a) => rb(g, 0.2, 0.36, 0.9, 0.08, m.fab, a * (len / 2 - 0.1), 0.3, 0));
  const n = len > 2.2 ? 3 : 2;
  const cw = (len - 0.4) / n;
  for (let i = 0; i < n; i++) {
    const cx = -len / 2 + 0.2 + cw * (i + 0.5);
    rb(g, cw - 0.02, 0.16, 0.68, 0.07, m.fab2, cx, 0.36, 0.07);
    rb(g, cw - 0.05, 0.46, 0.2, 0.09, m.fab2, cx, 0.48, -0.16).rotation.x = -0.14;
  }
  rb(g, 0.44, 0.42, 0.13, 0.08, m.fabB, -len / 2 + 0.44, 0.5, -0.03).rotation.set(-0.22, 0.3, 0.1);
  rb(g, 0.4, 0.4, 0.13, 0.08, m.fabG, len / 2 - 0.42, 0.5, -0.03).rotation.set(-0.22, -0.3, -0.08);
  rb(g, 0.55, 0.03, 0.75, 0.015, m.knit, len / 2 - 0.48, 0.52, 0.12).rotation.y = 0.12;
}

export function coffeeTable(p: G, x: number, z: number, r = 0.45) {
  const m = M();
  const g = grp(p, x, z);
  cyl(g, r, 0.035, m.marble, 0, 0.36, 0);
  cyl(g, 0.05, 0.36, m.brass, 0, 0, 0);
  cyl(g, 0.22, 0.02, m.brass, 0, 0, 0);
  rb(g, 0.28, 0.04, 0.2, 0.008, m.fabB, -0.1, 0.395, 0.05).rotation.y = 0.2;
  rb(g, 0.24, 0.035, 0.18, 0.008, m.white, -0.1, 0.435, 0.05).rotation.y = 0.05;
  cyl(g, 0.05, 0.16, m.ceramic, 0.18, 0.395, -0.1);
  [0, 1, 2].forEach((i) => sph(g, 0.035, m.leaf2, 0.18 + (i - 1) * 0.03, 0.6 + i * 0.02, -0.1));
}

export function tvSet(p: G, x: number, z: number, ry: number, len: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  corners.forEach(([a, b]) => leg(g, 0.12, m.brass, a * (len / 2 - 0.08), b * 0.14));
  rb(g, len, 0.36, 0.4, 0.015, m.walnut, 0, 0.12, 0);
  for (let i = 1; i < 4; i++) box(g, 0.005, 0.32, 0.005, m.dark, -len / 2 + (len * i) / 4, 0.14, 0.2);
  rb(g, 1.52, 0.88, 0.035, 0.01, m.black, 0, 1.02, -0.17);
  box(g, 1.48, 0.84, 0.004, m.screen, 0, 1.04, -0.152);
  rb(g, 0.9, 0.06, 0.09, 0.02, m.black, 0, 0.48, -0.08);
  plant(g, len / 2 - 0.2, 0, 0.45, 0.48);
  rb(g, 0.2, 0.05, 0.15, 0.005, m.fab2, -len / 2 + 0.3, 0.48, 0);
  rb(g, 0.18, 0.04, 0.14, 0.005, m.fabG, -len / 2 + 0.3, 0.53, 0);
}

export function art(p: G, x: number, y: number, z: number, ry: number, w: number, h: number, i: number) {
  const m = M();
  const g = grp(p, x, z, ry, y);
  rb(g, w, h, 0.035, 0.004, m.black, 0, 0, 0);
  box(g, w - 0.05, h - 0.05, 0.004, m.art[i % 3], 0, 0.025, 0.018);
}

export function floorLamp(p: G, x: number, z: number) {
  const m = M();
  const g = grp(p, x, z);
  cyl(g, 0.16, 0.03, m.marble, 0, 0, 0);
  cyl(g, 0.012, 1.4, m.brass, 0, 0.03, 0);
  cyl(g, 0.21, 0.32, m.shade, 0, 1.3, 0);
}

const leafGeo = new THREE.SphereGeometry(1, 10, 6).scale(0.09, 0.012, 0.26).translate(0, 0, 0.24);
const potGeo = new THREE.CylinderGeometry(0.22, 0.16, 0.44, 20).translate(0, 0.22, 0);

export function plant(p: G, x: number, z: number, s = 1, y = 0) {
  const m = M();
  const g = grp(p, x, z, rnd() * 6, y);
  g.scale.setScalar(s);
  mesh(g, potGeo, s < 0.6 ? m.potD : m.pot, 0, 0, 0);
  cyl(g, 0.2, 0.02, m.soil, 0, 0.41, 0);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const h = 0.55 + (i / 16) * 0.75;
    const lg = new THREE.Group();
    lg.position.set(0, h, 0);
    lg.rotation.set(0, a, 0);
    g.add(lg);
    const l = new THREE.Mesh(leafGeo, i % 3 ? m.leaf : m.leaf2);
    l.rotation.x = -0.5 - rnd() * 0.5;
    lg.add(l);
    cyl(g, 0.007, h, m.leaf, Math.cos(a) * 0.03, 0.42, Math.sin(a) * 0.03);
  }
}

export function chair(p: G, x: number, z: number, ry: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  corners.forEach(([a, b]) => leg(g, 0.44, m.walnut, a * 0.18, b * 0.18));
  rb(g, 0.46, 0.04, 0.45, 0.015, m.walnut, 0, 0.43, 0);
  rb(g, 0.42, 0.045, 0.4, 0.02, m.fab2, 0, 0.47, 0.01);
  rb(g, 0.44, 0.24, 0.03, 0.012, m.walnut, 0, 0.66, -0.21).rotation.x = 0.1;
  [-1, 1].forEach((a) => cyl(g, 0.014, 0.46, m.walnut, a * 0.18, 0.44, -0.2));
}

const domeGeo = new THREE.SphereGeometry(0.22, 28, 12, 0, PI * 2, 0, PI / 2);
let domeMat: THREE.MeshStandardMaterial | null = null;

export function pendant(p: G, x: number, z: number, y = 1.6) {
  const m = M();
  domeMat ??= Object.assign(m.black.clone(), { side: THREE.DoubleSide });
  const g = grp(p, x, z);
  cyl(g, 0.004, CEIL - y - 0.2, m.black, 0, y + 0.2, 0);
  mesh(g, domeGeo, domeMat, 0, y, 0);
  sph(g, 0.05, m.led, 0, y - 0.02, 0);
}

export function diningSet(p: G, x: number, z: number, w: number, d: number) {
  const m = M();
  const g = grp(p, x, z);
  rb(g, w, 0.045, d, 0.012, m.oak, 0, 0.71, 0);
  corners.forEach(([a, b]) => leg(g, 0.71, m.walnut, a * (w / 2 - 0.1), b * (d / 2 - 0.1)));
  box(g, w * 0.8, 0.004, 0.32, m.knit, 0, 0.755, 0);
  cyl(g, 0.06, 0.2, m.ceramic, 0, 0.76, 0);
  for (let i = 0; i < 5; i++) cyl(g, 0.004, 0.25 + i * 0.04, m.walnut, (i - 2) * 0.015, 0.92, 0).rotation.z = (i - 2) * 0.2;
  const n = w > 1.2 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const cx = n === 1 ? 0 : (i - 0.5) * w * 0.5;
    ([[-1, 0], [1, PI]] as const).forEach(([s, r]) => {
      chair(p, x + cx, z + s * (d / 2 + 0.16), r);
      cyl(g, 0.13, 0.012, m.ceramic, cx, 0.755, s * (d / 2 - 0.2));
    });
  }
  pendant(p, x, z);
}

export function roundDining(p: G, x: number, z: number) {
  const m = M();
  rb(p, 0.8, 0.04, 0.8, 0.4, m.oak, x, 0.69, z);
  cyl(p, 0.05, 0.69, m.walnut, x, 0, z);
  cyl(p, 0.25, 0.02, m.walnut, x, 0, z);
  chair(p, x, z - 0.58, 0);
  chair(p, x, z + 0.58, PI);
  pendant(p, x, z);
}

const ringGeo = new THREE.TorusGeometry(0.085, 0.005, 6, 28);

export function kitchen(p: G, x: number, z: number, ry: number, len: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  const n = Math.round(len / 0.6);
  const dw = len / n;
  rb(g, len, 0.1, 0.55, 0.005, m.dark, 0, 0, 0.02);
  rb(g, len, 0.76, 0.6, 0.005, m.white, 0, 0.1, 0);
  for (let i = 0; i < n; i++) {
    const cx = -len / 2 + dw * (i + 0.5);
    rb(g, dw - 0.008, 0.72, 0.02, 0.004, m.gloss, cx, 0.12, 0.305);
    box(g, dw * 0.5, 0.012, 0.014, m.brass, cx, 0.8, 0.32);
  }
  rb(g, len + 0.03, 0.04, 0.63, 0.004, m.marble, 0, 0.86, 0);
  box(g, len, 0.6, 0.012, m.sub, 0, 0.9, -0.296);
  // 싱크·수전
  box(g, 0.62, 0.006, 0.44, m.metal, -len / 4, 0.9, 0.02);
  box(g, 0.55, 0.004, 0.38, m.dark, -len / 4, 0.903, 0.02);
  cyl(g, 0.016, 0.32, m.metal, -len / 4, 0.9, -0.23);
  box(g, 0.024, 0.024, 0.22, m.metal, -len / 4, 1.21, -0.13);
  // 인덕션
  box(g, 0.64, 0.008, 0.52, m.black, len / 4, 0.9, 0);
  corners.forEach(([a, b]) => {
    const t = mesh(g, ringGeo, m.dark, len / 4 + a * 0.15, 0.91, b * 0.12);
    t.rotation.x = PI / 2;
  });
  // 상부장·후드·간접등
  rb(g, len, 0.72, 0.34, 0.005, m.white, 0, 1.5, -0.13);
  for (let i = 0; i < n; i++) rb(g, dw - 0.008, 0.7, 0.02, 0.004, m.gloss, -len / 2 + dw * (i + 0.5), 1.51, 0.045);
  rb(g, 0.72, 0.22, 0.42, 0.01, m.metal, len / 4, 1.28, -0.08);
  box(g, len - 0.05, 0.01, 0.03, m.led, 0, 1.488, 0);
  // 소품
  rb(g, 0.38, 0.02, 0.25, 0.01, m.oak, -len / 4 - 0.55, 0.88, -0.12).rotation.y = 0.2;
  cyl(g, 0.06, 0.18, m.ceramic, len / 2 - 0.25, 0.88, -0.15);
  cyl(g, 0.05, 0.14, m.potD, len / 2 - 0.4, 0.88, -0.17);
  plant(g, -len / 2 + 0.2, -0.14, 0.32, 0.88);
}

export function fridge(p: G, x: number, z: number, ry: number, w: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  rb(g, w, 1.9, 0.68, 0.02, m.metal, 0, 0, 0);
  box(g, 0.006, 1.86, 0.01, m.dark, 0, 0.02, 0.34);
  [-1, 1].forEach((a) => rb(g, 0.025, 0.7, 0.03, 0.01, m.dark, a * 0.06, 0.9, 0.36));
}

export function bed(p: G, x: number, z: number, ry: number, w: number, l: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  corners.forEach(([a, b]) => leg(g, 0.08, m.walnut, a * (w / 2 - 0.05), b * (l / 2 - 0.08)));
  rb(g, w + 0.12, 0.24, l + 0.04, 0.04, m.fabS, 0, 0.08, 0);
  rb(g, w, 0.24, l - 0.04, 0.07, m.bed, 0, 0.3, 0);
  rb(g, w + 0.09, 0.1, l * 0.64, 0.06, m.duvet, 0, 0.48, l * 0.17);
  rb(g, w + 0.1, 0.045, 0.5, 0.02, m.knit, 0, 0.575, l / 2 - 0.36);
  const n = w > 1.2 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const cx = n === 1 ? 0 : (i - 0.5) * (w / 2 + 0.02);
    rb(g, w / n - 0.1, 0.2, 0.42, 0.09, m.bed, cx, 0.52, -l / 2 + 0.32).rotation.x = -0.38;
    rb(g, Math.min(0.46, w / n - 0.2), 0.36, 0.13, 0.07, i ? m.fabG : m.duvetB, cx, 0.58, -l / 2 + 0.52).rotation.x = -0.3;
  }
  // 채널 헤드보드
  const k = Math.round((w + 0.3) / 0.24);
  const hw = (w + 0.3) / k;
  for (let i = 0; i < k; i++) rb(g, hw - 0.012, 1.15, 0.1, 0.045, m.fabS, -(w + 0.3) / 2 + hw * (i + 0.5), 0, -l / 2 - 0.06);
}

export function nightstand(p: G, x: number, z: number, ry = 0) {
  const m = M();
  const g = grp(p, x, z, ry);
  corners.forEach(([a, b]) => leg(g, 0.1, m.walnut, a * 0.18, b * 0.15));
  rb(g, 0.46, 0.38, 0.4, 0.02, m.oak, 0, 0.1, 0);
  box(g, 0.42, 0.004, 0.004, m.dark, 0, 0.29, 0.201);
  box(g, 0.12, 0.012, 0.014, m.brass, 0, 0.36, 0.205);
  sph(g, 0.09, m.ceramic, 0, 0.57, 0);
  cyl(g, 0.012, 0.1, m.brass, 0, 0.65, 0);
  cyl(g, 0.15, 0.2, m.shade, 0, 0.72, 0);
  rb(g, 0.16, 0.03, 0.12, 0.005, m.fabB, 0.08, 0.48, 0.08);
}

export function wardrobe(p: G, x: number, z: number, ry: number, w: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  const n = Math.max(2, Math.round(w / 0.55));
  const dw = w / n;
  rb(g, w, 2.3, 0.6, 0.005, m.white, 0, 0, 0);
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + dw * (i + 0.5);
    rb(g, dw - 0.008, 2.26, 0.02, 0.004, m.door, cx, 0.02, 0.305);
    box(g, 0.014, 0.5, 0.016, m.brass, cx + (i % 2 ? -1 : 1) * (dw / 2 - 0.07), 0.85, 0.322);
  }
}

export function desk(p: G, x: number, z: number, ry: number, w: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  rb(g, w, 0.035, 0.6, 0.008, m.oak, 0, 0.72, 0);
  corners.forEach(([a, b]) => cyl(g, 0.014, 0.72, m.black, a * (w / 2 - 0.05), 0, b * 0.25));
  rb(g, 0.62, 0.36, 0.025, 0.01, m.black, 0, 0.93, -0.18);
  box(g, 0.6, 0.34, 0.003, m.screen, 0, 0.94, -0.166);
  cyl(g, 0.015, 0.18, m.black, 0, 0.755, -0.2);
  rb(g, 0.4, 0.014, 0.13, 0.005, m.white, 0, 0.755, 0.05);
  cyl(g, 0.06, 0.015, m.black, w / 2 - 0.15, 0.755, -0.15);
  cyl(g, 0.008, 0.4, m.black, w / 2 - 0.15, 0.77, -0.15);
  cyl(g, 0.06, 0.08, m.shade, w / 2 - 0.15, 1.12, -0.08);
  // 사무용 의자
  const c = grp(g, 0, 0.55, PI);
  cyl(c, 0.27, 0.02, m.black, 0, 0.06, 0);
  cyl(c, 0.025, 0.38, m.metal, 0, 0.06, 0);
  rb(c, 0.48, 0.08, 0.46, 0.035, m.fab, 0, 0.44, 0);
  rb(c, 0.46, 0.5, 0.06, 0.03, m.fab, 0, 0.58, -0.22).rotation.x = 0.08;
}

export function bookshelf(p: G, x: number, z: number, ry: number, w: number, h: number) {
  const m = M();
  const g = grp(p, x, z, ry);
  const n = Math.round(h / 0.38);
  const books = [m.fabB, m.fab2, m.fabG, m.knit, m.white];
  [-1, 1].forEach((a) => box(g, 0.025, h, 0.3, m.walnut, a * (w / 2 - 0.0125), 0, 0));
  for (let i = 0; i <= n; i++) {
    const y = (i * (h - 0.025)) / n;
    box(g, w, 0.025, 0.3, m.walnut, 0, y, 0);
    if (i === n) continue;
    let bx = -w / 2 + 0.04;
    while (bx < w / 2 - 0.12 && rnd() < 0.92) {
      const bw = 0.025 + rnd() * 0.03;
      const bh = 0.2 + rnd() * 0.1;
      box(g, bw, bh, 0.2, books[(rnd() * 5) | 0], bx + bw / 2, y + 0.025, 0);
      bx += bw + 0.003;
    }
  }
}

export interface BathSpec {
  /** 욕조 [폭, 깊이, 중심x, 중심z] */
  tub: [number, number, number, number];
  /** 세면대 [x, z, 회전] */
  vanity: [number, number, number];
  /** 변기 [x, z, 회전] */
  toilet: [number, number, number];
}

/** 타일 마감 욕실 (방 사각형 x,z,w,d 기준) */
export function bathroom(g: G, x: number, z: number, w: number, d: number, s: BathSpec) {
  const m = M();
  box(g, w - 0.12, 0.012, d - 0.12, m.tile, x + w / 2, 0, z + d / 2);
  ([[x + 0.13, z + d / 2, PI / 2, d], [x + w - 0.13, z + d / 2, -PI / 2, d], [x + w / 2, z + 0.13, 0, w], [x + w / 2, z + d - 0.13, PI, w]] as const).forEach(
    ([px, pz, r, L]) => {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.12, CEIL - 0.01), m.wallTile);
      t.position.set(px, CEIL / 2, pz);
      t.rotation.y = r;
      g.add(t);
    },
  );
  const [tw, td, tx, tz] = s.tub;
  rb(g, tw, 0.55, td, 0.04, m.ceramic, tx, 0, tz);
  rb(g, tw - 0.14, 0.02, td - 0.14, 0.03, m.water, tx, 0.52, tz);
  const v = grp(g, s.vanity[0], s.vanity[1], s.vanity[2]);
  rb(v, 0.8, 0.45, 0.48, 0.01, m.walnut, 0, 0.4, 0);
  rb(v, 0.82, 0.03, 0.5, 0.005, m.marble, 0, 0.85, 0);
  rb(v, 0.42, 0.1, 0.34, 0.05, m.ceramic, 0, 0.88, 0.02);
  cyl(v, 0.014, 0.18, m.metal, 0, 0.88, -0.2);
  box(v, 0.7, 0.8, 0.02, m.mirror, 0, 1.05, -0.235);
  box(v, 0.7, 0.02, 0.03, m.led, 0, 1.86, -0.22);
  rb(v, 0.05, 0.4, 0.25, 0.02, m.white, 0.48, 0.4, -0.1);
  const t = grp(g, s.toilet[0], s.toilet[1], s.toilet[2]);
  rb(t, 0.38, 0.4, 0.5, 0.12, m.ceramic, 0, 0, 0.05);
  rb(t, 0.4, 0.38, 0.18, 0.04, m.ceramic, 0, 0.38, -0.18);
  rb(t, 0.4, 0.03, 0.46, 0.12, m.white, 0, 0.4, 0.06);
}
