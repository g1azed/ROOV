import * as THREE from 'three';
import { BW, D, DONGS, FH, FL, LX } from './config';
import { tex } from './canvas';
import { BOX, SPH, rgeo } from './geometry';
import { C, basic, lam, std } from './materials';
import { backTex, cityTex, facadeTex, labelCanvas, lawnCanvas, paverCanvas } from './textures';
import { PI, rnd } from './util';

export interface Exterior {
  /** 가상 데모 단지 전체 (실제 단지를 볼 때는 숨긴다) */
  root: THREE.Group;
  /** 동 본체 메시 (세대 선택 레이캐스트 대상) */
  buildings: THREE.Mesh[];
  /** 조망 분석 시 시선을 가리는 물체 */
  blockers: THREE.Object3D[];
  /** 야간 창문 조명 세기를 조절할 재질 */
  facadeMats: THREE.MeshLambertMaterial[];
  cityMat: THREE.MeshLambertMaterial;
}

export function buildExterior(scene: THREE.Scene): Exterior {
  const S = new THREE.Group();
  scene.add(S);
  const lawn = lawnCanvas();
  const paver = paverCanvas();

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), lam(0xffffff, { map: tex(lawn, 260, 260) }));
  ground.rotation.x = -PI / 2;
  ground.receiveShadow = true;
  S.add(ground);

  const flat = (w: number, d: number, mat: THREE.Material, x: number, z: number, y = 0.03) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    S.add(m);
    return m;
  };
  const roadM = lam(0x55595e);
  const paveM = lam(0xffffff, { map: tex(paver, 60, 48) });
  const pathM = lam(0xffffff, { map: tex(paver, 3, 40) });
  const laneM = lam(0xf2f0e8);
  flat(150, 120, lam(0xffffff, { map: tex(lawn, 30, 24) }), -2, 5, 0.04);
  flat(1400, 12, roadM, 0, 72, 0.05);
  for (let x = -700; x < 700; x += 8) flat(3, 0.18, laneM, x, 72, 0.06);
  flat(3000, 92, std(0x3f6f93, 0.15), 0, 126, 0.06); // 강
  flat(12, 600, roadM, -110, -230, 0.05);
  flat(12, 600, roadM, 110, -230, 0.05);
  ([[-60, 5, 6, 120], [60, 5, 6, 120], [-2, 64, 150, 6], [-2, -54, 150, 6]] as const).forEach(([x, z, w, d]) => flat(w, d, pathM, x, z, 0.05));
  DONGS.forEach((d) => flat(BW + 12, D + 10, paveM, d.x, d.z + 2, 0.045));

  /* 아파트 동 */
  const facMat = lam(0xffffff, { map: facadeTex(false), emissive: 0xffffff, emissiveMap: facadeTex(true), emissiveIntensity: 0 });
  const backMat = lam(0xffffff, { map: backTex(false), emissive: 0xffffff, emissiveMap: backTex(true), emissiveIntensity: 0 });
  const sideMat = lam(0xe4e0d8);
  const roofMat = lam(0xb7b2a9);
  const trimMat = lam(0xf4f2ee);
  const buildings: THREE.Mesh[] = [];
  const ledges: [number, number, number][] = [];
  const fins: [number, number][] = [];
  DONGS.forEach((d, i) => {
    const g = new THREE.BoxGeometry(BW, FL * FH, D).translate(0, (FL * FH) / 2, 0);
    // BoxGeometry 재질 순서: +x, -x, +y, -y, +z(남측), -z(북측)
    const m = new THREE.Mesh(g, [sideMat, sideMat, roofMat, roofMat, facMat, backMat]);
    m.position.set(d.x, 0, d.z);
    m.userData.dong = i;
    m.castShadow = m.receiveShadow = true;
    S.add(m);
    buildings.push(m);
    const cap = new THREE.Mesh(BOX, trimMat);
    cap.scale.set(BW + 0.8, 1.4, D + 0.8);
    cap.position.set(d.x, FL * FH, d.z);
    cap.castShadow = true;
    S.add(cap);
    const tower = new THREE.Mesh(BOX, sideMat);
    tower.scale.set(7, 4.5, 5);
    tower.position.set(d.x, FL * FH + 1.4, d.z - 0.6);
    tower.castShadow = true;
    S.add(tower);
    for (let f = 1; f <= FL; f++) ledges.push([d.x, f * FH - 0.12, d.z + D / 2 + 0.3]);
    [0, ...LX.slice(1), BW].forEach((lx) => fins.push([d.x - BW / 2 + lx, d.z + D / 2 + 0.3]));
    const st = tex(labelCanvas(String(d.id)));
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, fog: false }));
    sp.scale.set(15, 7.5, 1);
    sp.position.set(d.x, FL * FH + 12, d.z);
    S.add(sp);
  });
  const o = new THREE.Object3D();
  const ledgeM = new THREE.InstancedMesh(BOX, trimMat, ledges.length);
  ledges.forEach(([x, y, z], i) => {
    o.position.set(x, y, z);
    o.scale.set(BW + 0.4, 0.2, 0.6);
    o.updateMatrix();
    ledgeM.setMatrixAt(i, o.matrix);
  });
  const finM = new THREE.InstancedMesh(BOX, trimMat, fins.length);
  fins.forEach(([x, z], i) => {
    o.position.set(x, 0, z);
    o.scale.set(0.3, FL * FH, 0.6);
    o.updateMatrix();
    finM.setMatrixAt(i, o.matrix);
  });
  ledgeM.castShadow = ledgeM.receiveShadow = finM.castShadow = finM.receiveShadow = true;
  S.add(ledgeM, finM);

  /* 주변 도시 */
  const cityMat = lam(0xffffff, { map: cityTex(false), emissive: 0xffffff, emissiveMap: cityTex(true), emissiveIntensity: 0 });
  const cityList: [number, number, number, number, number][] = [];
  for (let i = 0; i < 900 && cityList.length < 260; i++) {
    const x = (rnd() - 0.5) * 1300;
    const z = (rnd() - 0.5) * 1300;
    if (Math.abs(x) < 118 && z > -95 && z < 78) continue; // 단지
    if (z > 66 && z < 182) continue; // 도로·강
    const south = z > 182;
    const w = 14 + rnd() * 26;
    const dd = 12 + rnd() * 22;
    const h = south ? (z > 360 ? 6 + rnd() * 14 : 10 + rnd() * 34) : 8 + rnd() * (rnd() < 0.3 ? 70 : 38);
    cityList.push([x, z, w, h, dd]);
  }
  const city = new THREE.InstancedMesh(BOX, cityMat, cityList.length);
  const col = new THREE.Color();
  cityList.forEach(([x, z, w, h, dd], i) => {
    o.position.set(x, 0, z);
    o.scale.set(w, h, dd);
    o.rotation.y = rnd() < 0.2 ? 0.4 : 0;
    o.updateMatrix();
    city.setMatrixAt(i, o.matrix);
    city.setColorAt(i, col.setHSL(0.08 + rnd() * 0.06, 0.08, 0.72 + rnd() * 0.18));
  });
  o.rotation.set(0, 0, 0);
  city.castShadow = city.receiveShadow = true;
  S.add(city);

  /* 나무 */
  const treeGeo = new THREE.IcosahedronGeometry(2.6, 1).scale(1, 1.25, 1).translate(0, 5, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 2.6, 6).translate(0, 1.3, 0);
  const trees: [number, number, number][] = [];
  const nearB = (x: number, z: number, m: number) => DONGS.some((d) => Math.abs(x - d.x) < BW / 2 + m && Math.abs(z - d.z) < D / 2 + m);
  for (let i = 0; i < 600 && trees.length < 170; i++) {
    const x = -72 + rnd() * 140;
    const z = -56 + rnd() * 118;
    if (!nearB(x, z, 6)) trees.push([x, z, 0.75 + rnd() * 0.6]);
  }
  for (let x = -420; x <= 420; x += 11) trees.push([x + rnd() * 3, 80 + rnd() * 2, 1 + rnd() * 0.3]);
  const treeM = new THREE.InstancedMesh(treeGeo, lam(0xffffff), trees.length);
  const trunkM = new THREE.InstancedMesh(trunkGeo, lam(0x6b5442), trees.length);
  trees.forEach(([x, z, s], i) => {
    o.position.set(x, 0, z);
    o.scale.set(s, s, s);
    o.rotation.y = rnd() * 6;
    o.updateMatrix();
    treeM.setMatrixAt(i, o.matrix);
    trunkM.setMatrixAt(i, o.matrix);
    treeM.setColorAt(i, col.setHSL(0.24 + rnd() * 0.07, 0.35, 0.28 + rnd() * 0.1));
  });
  treeM.castShadow = trunkM.castShadow = true;
  S.add(treeM, trunkM);

  /* 차량 */
  const cars: [number, number][] = [];
  for (let i = 0; i < 46; i++) cars.push([(rnd() - 0.5) * 900, rnd() < 0.5 ? 69.6 : 74.4]);
  const carM = new THREE.InstancedMesh(rgeo(4.4, 1.45, 1.85, 0.4), std(0xffffff, 0.35, { metalness: 0.4 }), cars.length);
  const pal = [0xf2f2f0, 0x1d1f22, 0xa9aeb3, 0x2c3e5a, 0x7b1e22, 0xd8d4cc];
  o.rotation.set(0, 0, 0);
  o.scale.set(1, 1, 1);
  cars.forEach(([x, z], i) => {
    o.position.set(x, 0.8, z);
    o.updateMatrix();
    carM.setMatrixAt(i, o.matrix);
    carM.setColorAt(i, C(pal[i % pal.length]));
  });
  carM.castShadow = true;
  S.add(carM);

  /* 원경 산 */
  ([[-420, 560, 220, 80, 110], [-90, 600, 260, 120, 120], [240, 540, 200, 70, 100], [520, 620, 240, 95, 120], [-300, -640, 260, 90, 110], [160, -700, 300, 110, 130], [-700, 0, 120, 60, 260]] as const).forEach(
    ([x, z, sx, sy, sz]) => {
      const h = new THREE.Mesh(SPH, lam(0x667f60));
      h.scale.set(sx, sy, sz);
      h.position.set(x, -8, z);
      S.add(h);
    },
  );

  return { root: S, buildings, blockers: [...buildings, city, treeM], facadeMats: [facMat, backMat], cityMat };
}

/** 선택/호버 세대를 입면 위에 표시하는 평면 */
export function makeHighlight(color: number, opacity: number) {
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(color, { transparent: true, opacity, depthWrite: false }));
}
