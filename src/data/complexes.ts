// 단지 목록. 실제 단지 데이터는 scripts/data/export-complex.mjs가 public/data/complexes/<id>.json으로 내보낸다.
// 평면도에서 나온 값은 여기에 넣지 않는다 (이용 허락 전, docs/mvp-plan.md 6장).

export interface ComplexEntry {
  id: string;
  name: string;
  aka?: string;
  /** demo: 가상 3D 단지, real: 공공데이터 기반 실제 단지 */
  kind: 'demo' | 'real';
  region: string;
  /** real일 때 BASE_URL 기준 데이터 경로 */
  data?: string;
}

export const REGION = '서울 송파구';

export const COMPLEXES: ComplexEntry[] = [
  { id: 'wirye-a1-5', name: '포레나송파', aka: '위례포레샤인17단지', kind: 'real', region: REGION, data: 'data/complexes/wirye-a1-5.json' },
  { id: 'demo', name: '솔마루 리버파크', aka: '가상 단지 · 3D 데모', kind: 'demo', region: REGION },
];

/** public/data/complexes/<id>.json (export-complex.mjs 출력) */
export interface ComplexData {
  version: 1;
  id: string;
  name: string;
  aka?: string;
  region: string;
  address: string;
  households: number;
  moveIn?: string;
  builder?: string;
  types: { name: string; area: number; units: number }[];
  /** 3D 세대를 만들 타입 이름 */
  mvpTypes: string[];
  dongs: {
    id: string;
    lines: string[];
    maxFloor: number;
    /** [호, 층, types 인덱스] */
    units: [string, number, number][];
  }[];
  sources: { label: string; note: string }[];
  collectedAt: string;
}

const cache = new Map<string, Promise<ComplexData>>();

export function loadComplex(c: ComplexEntry): Promise<ComplexData> {
  if (!c.data) return Promise.reject(new Error(`${c.id}: 데이터 없음`));
  let p = cache.get(c.id);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}${c.data}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<ComplexData>;
    });
    p.catch(() => cache.delete(c.id));
    cache.set(c.id, p);
  }
  return p;
}

/**
 * 평면도에서 만든 평면 JSON (asset-pipeline/private/, gitignore).
 * 평면도 이용 허락 전이라 개발 서버에서만 읽는다. 프로덕션 빌드에선 빈 객체가 되어 경로도 번들에 남지 않는다.
 */
export const DEV_PLANS: Record<string, Record<string, string>> = import.meta.env.DEV
  ? { 'wirye-a1-5': { '84A': '/asset-pipeline/private/wirye-a1-5/plans/wirye-a1-5-84a.json' } }
  : {};

/**
 * 평면 JSON으로 만든 세대 GLB와 라이트맵 (asset-pipeline/private/, gitignore). DEV_PLANS와 같은 이유로 개발 서버 전용.
 * 없거나 로드에 실패하면 평면 JSON으로 만든 절차적 세대를 보여 준다.
 */
export const DEV_UNITS: Record<string, Record<string, { glb: string; lightmap?: string }>> = import.meta.env.DEV
  ? {
      'wirye-a1-5': {
        '84A': {
          glb: '/asset-pipeline/private/wirye-a1-5/units/wirye-a1-5-84a-empty/wirye-a1-5-84a-empty.glb',
          lightmap: '/asset-pipeline/private/wirye-a1-5/units/wirye-a1-5-84a-empty/wirye-a1-5-84a-empty.lightmap.png',
        },
      },
    }
  : {};

/**
 * 실제 단지 근사 배치 매스 GLB (scripts/data/site-osm.mjs → assets-src/site-mass). 동 윤곽은 OpenStreetMap(ODbL).
 * 출처 표시 방식을 정하기 전이라 asset-pipeline/private/에 두고 개발 서버에서만 읽는다. 없으면 "단지 배치 준비 중".
 */
export const DEV_SITES: Record<string, string> = import.meta.env.DEV
  ? { 'wirye-a1-5': '/asset-pipeline/private/wirye-a1-5/site/wirye-a1-5-site-mass/wirye-a1-5-site-mass.glb' }
  : {};

/** 호 번호에서 라인 (호 = 층 + 라인, 예: 2302 → 02) */
export const lineOf = (u: ComplexData['dongs'][number]['units'][number]) => u[0].slice(String(u[1]).length);

/**
 * 화면에 보여 줄 동·호: 평면이 준비된 타입(DEV_PLANS)의 호만 남기고, 그런 호가 없는 라인·동은 뺀다.
 * 평면 타입을 DEV_PLANS에 추가하면 그 호도 자동으로 나타난다.
 */
export function shownDongs(d: ComplexData): ComplexData['dongs'] {
  const types = new Set(Object.keys(DEV_PLANS[d.id] ?? {}));
  return d.dongs
    .map((dg) => {
      const units = dg.units.filter((u) => types.has(d.types[u[2]].name));
      return { ...dg, units, lines: dg.lines.filter((l) => units.some((u) => lineOf(u) === l)) };
    })
    .filter((dg) => dg.units.length > 0);
}

export async function loadPlan(path: string) {
  const r = await fetch(path);
  // 파일이 없으면 Vite가 404 대신 index.html을 돌려준다 (SPA 폴백)
  const isJson = (r.headers.get('content-type') ?? '').includes('json');
  if (r.status === 404 || (r.ok && !isJson)) {
    throw new Error(`평면 파일이 없습니다. ${path.replace(/^\//, '')} 에 넣어 주세요 (gitignore라 clone에는 포함되지 않음)`);
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as import('../engine/interior/plan').PlanJSON;
}
