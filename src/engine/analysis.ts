import * as THREE from 'three';
import { D, FL, LINES, TY, type ViewScore } from './config';

const rc = new THREE.Raycaster();
const RIVER_Z = 128;

/**
 * 세대 창 앞에서 레이를 쏴서 층별 조망을 계산한다.
 * - open: 남쪽 ±54° 수평 레이 11개 중 170m 안에 막히지 않은 비율
 * - river: 강 수면 7개 지점까지 시선이 트인 비율
 */
export function computeScores(
  blockers: THREE.Object3D[],
  origin: (floor: number) => THREE.Vector3,
  line: number,
): ViewScore[] {
  const W = TY[LINES[line]].W;
  const out: ViewScore[] = [];
  const dir = new THREE.Vector3();
  const target = new THREE.Vector3();
  for (let f = 1; f <= FL; f++) {
    const o = origin(f).add(new THREE.Vector3(W / 2, 1.4, D + 0.7));
    let open = 0;
    let river = 0;
    for (let i = 0; i < 11; i++) {
      const a = -0.95 + (1.9 * i) / 10;
      rc.set(o, dir.set(Math.sin(a), 0, Math.cos(a)));
      rc.far = 170;
      if (!rc.intersectObjects(blockers, false).length) open++;
    }
    for (let j = 0; j < 7; j++) {
      target.set(o.x + (j - 3) * 45, 0.5, RIVER_Z);
      dir.subVectors(target, o);
      const len = dir.length();
      rc.set(o, dir.normalize());
      rc.far = len - 3;
      if (!rc.intersectObjects(blockers, false).length) river++;
    }
    out.push({ open: open / 11, river: river / 7 });
  }
  return out;
}
