// GLB 에셋 로더. 에셋은 Codex가 assets-src/<name>/build.py로 만들어 public/models/<name>.glb에 둔다 (AGENTS.md).
// 규격: 단위 m, 원점 = 바닥 접지면 중심, 앞면 +z. 그래서 grp(parent, x, z, rotY)에 그대로 붙이면 된다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { stdMats } from './materials';

/** 미리 불러올 에셋 이름. 새 GLB를 쓰려면 여기에 추가한다. */
const MODEL_NAMES = ['sofa-3seat', 'sofa-2seat'] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

const cache = new Map<ModelName, THREE.Object3D>();
let ready: Promise<void> | null = null;

/** 모든 에셋을 한 번만 불러온다. 실패한 에셋은 건너뛰고 절차적 가구로 대체된다. */
export function loadModels() {
  ready ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(
      MODEL_NAMES.map(async (name) => {
        try {
          const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
          gltf.scene.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            // 시간대별 환경맵 세기 일괄 조절 대상에 넣는다
            ms.forEach((m) => m instanceof THREE.MeshStandardMaterial && !stdMats.includes(m) && stdMats.push(m));
          });
          cache.set(name, gltf.scene);
        } catch (e) {
          console.warn(`[models] ${name}.glb 로드 실패, 절차적 모델 사용`, e);
        }
      }),
    );
  })();
  return ready;
}

/** 불러온 에셋의 복제본 (지오메트리·재질 공유). 아직 없으면 null. */
export function model(name: ModelName): THREE.Object3D | null {
  return cache.get(name)?.clone() ?? null;
}
