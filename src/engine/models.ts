// GLB 에셋 로더. 에셋 규격은 asset-spec.md. Codex가 assets-src/<id>/build.py로 만들어 public/models/{props,units,site}/에 두고
// public/models/manifest.json에 등록한다. 엔진은 manifest만 읽어 모델을 찾는다.
// 소품 규격: 단위 m, 원점 = 바닥 접지면 중심, 앞면 +z. 그래서 grp(parent, x, z, rotY)에 그대로 붙이면 된다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { stdMats } from './materials';

export type ModelType = 'unit' | 'prop' | 'site';

/** manifest.json의 항목 (asset-spec.md 7장) */
export interface ModelEntry {
  id: string;
  type: ModelType;
  name: string;
  /** BASE_URL 기준 상대 경로 */
  src: string;
  plan?: string;
  spawn?: string;
  rooms?: { id: string; name: string; area: number }[];
  stats?: { triangles: number; bytes: number };
  updatedAt?: string;
}

interface Manifest {
  version: number;
  units: 'm';
  models: ModelEntry[];
}

const cache = new Map<string, THREE.Object3D>();
let entries: ModelEntry[] = [];
let ready: Promise<void> | null = null;

async function fetchManifest(): Promise<ModelEntry[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}models/manifest.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const m = (await res.json()) as Manifest;
  if (m.version !== 1 || !Array.isArray(m.models)) throw new Error(`지원하지 않는 manifest (version ${m.version})`);
  return m.models;
}

/** manifest와 소품(prop) 에셋을 한 번만 불러온다. 실패한 에셋은 건너뛰고 절차적 가구로 대체된다. */
export function loadModels() {
  ready ??= (async () => {
    try {
      entries = await fetchManifest();
    } catch (e) {
      console.warn('[models] manifest.json 로드 실패, 절차적 모델만 사용', e);
      return;
    }
    const loader = new GLTFLoader();
    await Promise.all(
      entries
        .filter((e) => e.type === 'prop')
        .map(async ({ id: name, src }) => {
          try {
            const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}${src}`);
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

/** manifest에 등록된 모델 목록 (loadModels 이후). type으로 거를 수 있다. */
export function modelEntries(type?: ModelType): readonly ModelEntry[] {
  return type ? entries.filter((e) => e.type === type) : entries;
}

/** 불러온 소품의 복제본 (지오메트리·재질 공유). manifest에 없거나 로드 실패면 null. */
export function model(name: string): THREE.Object3D | null {
  return cache.get(name)?.clone() ?? null;
}
