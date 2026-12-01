import * as THREE from 'three';

// ColorManagement가 켜져 있어 hex(sRGB)는 자동으로 선형 변환된다.
export const C = (h: number) => new THREE.Color(h);

/** 환경맵 세기를 시간대별로 일괄 조절하기 위해 Standard 재질을 모아둔다 */
export const stdMats: THREE.MeshStandardMaterial[] = [];

export const lam = (c: number, o: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ ...o, color: c });

export const std = (c: number, roughness = 0.7, o: THREE.MeshStandardMaterialParameters = {}) => {
  const m = new THREE.MeshStandardMaterial({ roughness, metalness: 0, ...o, color: c });
  stdMats.push(m);
  return m;
};

export const basic = (c: number, o: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ ...o, color: c });
