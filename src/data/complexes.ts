// 단지 목록. 실제 단지 데이터는 scripts/data/export-complex.mjs가 public/data/complexes/<id>.json으로 내보낸다.
// 평면도에서 나온 값은 여기에 넣지 않는다 (이용 허락 전, docs/mvp-plan.md 6장).

import type { SiteData } from '../engine/surroundings';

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
    /** 원본 평면과 좌우가 반대인 라인 (타입 이름 → 라인). 없으면 확인 전이거나 반전 없음 */
    mirror?: Record<string, string[]>;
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
  ? {
      'wirye-a1-5': Object.fromEntries(
        ['66A', '75A', '84A'].map((t) => [t, `/asset-pipeline/private/wirye-a1-5/plans/wirye-a1-5-${t.toLowerCase()}.json`]),
      ),
    }
  : {};

/** 실제 단지·주변 근사 풍경 (site-context.mjs 출력). 브이월드 이용 조건 확인 전이라 개발 서버에서만 읽는다 */
const DEV_SITES: Record<string, string> = import.meta.env.DEV
  ? { 'wirye-a1-5': '/asset-pipeline/private/wirye-a1-5/site/site-context.json' }
  : {};

const sites = new Map<string, Promise<SiteData | null>>();

/** 풍경 데이터가 없으면 null (화면은 "단지 배치 준비 중") */
export function loadSite(id: string): Promise<SiteData | null> {
  const path = DEV_SITES[id];
  if (!path) return Promise.resolve(null);
  let p = sites.get(id);
  if (!p) {
    p = fetch(path)
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? (r.json() as Promise<SiteData>) : null))
      .catch(() => null);
    sites.set(id, p);
  }
  return p;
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
