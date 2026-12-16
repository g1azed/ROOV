// 세대 GLB (asset-spec.md 2·3·4장) → UnitModel. 원점 = 세대 북서쪽 바닥 모서리, 주 창 = +z라 절차적 세대와 같은 자리에 놓인다.
// 라이트맵은 GLB 밖의 별도 PNG(낮 한 장, Non-Color)를 두 번째 UV(TEXCOORD_1 → uv1)에 붙인다.
// 실제 평면도로 만든 GLB는 이용 허락 전까지 개발 서버에서만 읽는다 (src/data/complexes.ts DEV_UNITS).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { stdMats } from '../materials';
import { roomLights, type PlanJSON } from './plan';
import type { UnitModel } from './unit';

export interface UnitGlbSrc {
  glb: string;
  lightmap?: string;
}

/** 불러온 원본 (지오메트리·재질·라이트맵 공유). 세대에 들어갈 때마다 복제한다 */
const cache = new Map<string, Promise<{ scene: THREE.Group; mats: THREE.MeshStandardMaterial[] }>>();

function loadSource(src: UnitGlbSrc) {
  let p = cache.get(src.glb);
  if (!p) {
    p = (async () => {
      const [gltf, lm] = await Promise.all([
        new GLTFLoader().loadAsync(src.glb),
        src.lightmap ? new THREE.TextureLoader().loadAsync(src.lightmap) : null,
      ]);
      if (lm) {
        lm.flipY = false; // glTF UV 규칙
        lm.channel = 1; // TEXCOORD_1
        lm.colorSpace = THREE.NoColorSpace;
      }
      const mats = new Set<THREE.MeshStandardMaterial>();
      gltf.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const m = o.material as THREE.MeshStandardMaterial;
        const glass = m.transparent;
        o.castShadow = !glass;
        o.receiveShadow = true;
        if (!(m instanceof THREE.MeshStandardMaterial)) return;
        if (lm && !glass && o.geometry.getAttribute('uv1')) {
          m.lightMap = lm;
          mats.add(m);
        }
        // 시간대별 환경맵 세기 일괄 조절 대상
        if (!stdMats.includes(m)) stdMats.push(m);
      });
      return { scene: gltf.scene, mats: [...mats] };
    })();
    p.catch(() => cache.delete(src.glb));
    cache.set(src.glb, p);
  }
  return p;
}

/** GLB 세대 + 방마다 실시간 조명(밤·노을용) */
export async function loadUnitGlb(src: UnitGlbSrc, plan: PlanJSON): Promise<UnitModel> {
  const { scene, mats } = await loadSource(src);
  const g = new THREE.Group();
  g.add(scene.clone());
  const lights = roomLights(plan, g, plan.ceilingHeight);
  return { group: g, lights, size: plan.extent, lightMapped: mats };
}
