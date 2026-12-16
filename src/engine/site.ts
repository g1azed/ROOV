// 실제 단지 근사 배치 매스 (docs/mvp-plan.md 9장 Q2). 동 윤곽을 층수만큼 올린 흰 박스이고 외관이 아니다.
// GLB 규칙 (assets-src/site-mass): 원점 = 단지 중심, x = 동쪽, z = 남쪽, 층고 2.9m, 동 노드 이름 `dong_<번호>`.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** 매스 GLB의 층고 (m) */
export const SITE_FH = 2.9;

const SEL = new THREE.Color(0x9fb8ff);
const ACCENT = 0x1f5eff;

export interface SiteDong {
  id: string;
  node: THREE.Object3D;
  meshes: THREE.Mesh[];
  /** 원래 재질 (강조를 풀 때 되돌림) */
  mats: THREE.Material[];
  box: THREE.Box3;
  floors: number;
}

export interface Site {
  group: THREE.Group;
  dongs: Map<string, SiteDong>;
  /** 레이캐스트 대상 (동 메시) */
  pickables: THREE.Mesh[];
  /** 단지 전체 경계 */
  box: THREE.Box3;
  /** 고른 동·층 강조 */
  focus(dong: string | null, floor: number | null): void;
  /** 마우스가 올라간 동 */
  hover(dong: string | null): void;
  dispose(): void;
}

const cache = new Map<string, Promise<THREE.Group>>();

export async function loadSite(src: string): Promise<Site> {
  let p = cache.get(src);
  if (!p) {
    p = new GLTFLoader().loadAsync(src).then((g) => g.scene);
    p.catch(() => cache.delete(src));
    cache.set(src, p);
  }
  const group = (await p).clone();
  group.updateMatrixWorld(true);

  const dongs = new Map<string, SiteDong>();
  const pickables: THREE.Mesh[] = [];
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = o.name !== 'site_ground' && !o.parent?.name.startsWith('site_ground');
      o.receiveShadow = true;
    }
    const m = /^dong_(\d+)$/.exec(o.name);
    if (!m) return;
    const meshes: THREE.Mesh[] = [];
    o.traverse((c) => c instanceof THREE.Mesh && meshes.push(c));
    meshes.forEach((c) => (c.userData.dong = m[1]));
    pickables.push(...meshes);
    const box = new THREE.Box3().setFromObject(o);
    dongs.set(m[1], { id: m[1], node: o, meshes, mats: meshes.map((c) => c.material as THREE.Material), box, floors: Math.round(box.max.y / SITE_FH) });
  });

  // 강조용 재질: 고른 동은 푸른 기, 마우스가 올라간 동은 살짝 밝게
  const selMats = new Map<THREE.Material, THREE.Material>();
  const tint = (m: THREE.Material, c: THREE.Color) => {
    let t = selMats.get(m);
    if (!t) {
      t = m.clone();
      if ('color' in t && t.color instanceof THREE.Color) t.color.multiply(c);
      selMats.set(m, t);
    }
    return t;
  };

  // 층 강조: 고른 동의 메시를 한 층 높이로 눌러 반투명 띠로 겹친다
  const band = new THREE.Group();
  const bandMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.55, depthWrite: false });
  group.add(band);

  let sel: string | null = null;
  let hov: string | null = null;
  const paint = () => {
    dongs.forEach((d) =>
      d.meshes.forEach((c, i) => {
        c.material = d.id === sel ? tint(d.mats[i], SEL) : d.id === hov ? tint(d.mats[i], new THREE.Color(0xe8eeff)) : d.mats[i];
      }),
    );
  };

  const box = new THREE.Box3();
  dongs.forEach((d) => box.union(d.box));

  return {
    group,
    dongs,
    pickables,
    box,
    focus(dong, floor) {
      sel = dong && dongs.has(dong) ? dong : null;
      paint();
      band.children.forEach((m) => (m as THREE.Mesh).geometry.dispose());
      band.clear();
      const d = sel ? dongs.get(sel)! : null;
      if (!d || !floor) return;
      const sy = SITE_FH - 0.3; // 한 층 높이에서 위아래 0.15씩 띄움
      for (const c of d.meshes) {
        // 단지 좌표로 구운 복사본을 원점 기준으로 옮겨 한 층 높이로 누른다
        const g = (c.geometry as THREE.BufferGeometry).clone().applyMatrix4(c.matrixWorld);
        g.computeBoundingBox();
        const bb = g.boundingBox!;
        // 이 메시가 그 층까지 올라가지 않으면(저층 날개 등) 건너뛴다
        if (bb.max.y < floor * SITE_FH - 0.1) {
          g.dispose();
          continue;
        }
        const ctr = bb.getCenter(new THREE.Vector3());
        const h = bb.max.y - bb.min.y;
        g.translate(-ctr.x, -bb.min.y, -ctr.z);
        const m = new THREE.Mesh(g, bandMat);
        const k = 1.015; // 바깥으로 조금 키워 매스 면 위에 보이게
        m.position.set(ctr.x, (floor - 1) * SITE_FH + 0.15, ctr.z);
        m.scale.set(k, sy / h, k);
        m.renderOrder = 2;
        band.add(m);
      }
    },
    hover(dong) {
      if (dong === hov) return;
      hov = dong;
      paint();
    },
    dispose() {
      group.removeFromParent();
      selMats.forEach((m) => m.dispose());
      bandMat.dispose();
    },
  };
}
