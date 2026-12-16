// 주소 ↔ 화면 상태 (docs/mvp-plan.md 9장 Q6).
//   /                                  첫 화면
//   /seoul/songpa                      송파구 단지 목록
//   /c/<단지>                          단지·동 선택
//   /c/<단지>/<동>                     호 선택
//   /c/<단지>/<동>/<호>                호 정보
//   /c/<단지>/<동>/<호>/in?spot=&tod=  세대 실내
// 더 깊이 갈 땐 push, 같은 단계 안 변경은 replace. 등기 정보는 주소에 넣지 않는다.
// 경로형 주소라 호스팅에서 모르는 경로를 index.html로 돌려줘야 한다 (vite dev/preview는 기본 동작).

import { useSyncExternalStore } from 'react';
import type { TodKey } from './engine/config';

export type Route =
  | { page: 'home' }
  | { page: 'region' }
  | {
      page: 'complex';
      id: string;
      /** 동 번호 (예: 1705, "동" 없이) */
      dong?: string;
      ho?: string;
      inside?: boolean;
      /** 실내 지점 이름 (예: 거실) */
      spot?: string;
      tod?: TodKey;
    };

export type ComplexRoute = Extract<Route, { page: 'complex' }>;

const TODS: TodKey[] = ['day', 'dusk', 'night'];
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export function parse(pathname: string, search: string): Route {
  const parts = pathname
    .slice(BASE.length)
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  if (parts[0] === 'seoul' && parts[1] === 'songpa' && parts.length === 2) return { page: 'region' };
  if (parts[0] === 'c' && parts[1]) {
    const [, id, dong, ho, inside] = parts;
    const r: ComplexRoute = { page: 'complex', id };
    if (dong) r.dong = dong;
    if (dong && ho) r.ho = ho;
    if (r.ho && inside === 'in') {
      r.inside = true;
      const q = new URLSearchParams(search);
      const spot = q.get('spot');
      const tod = q.get('tod') as TodKey | null;
      if (spot) r.spot = spot;
      if (tod && TODS.includes(tod)) r.tod = tod;
    }
    return r;
  }
  return { page: 'home' };
}

export function format(r: Route): string {
  if (r.page === 'home') return `${BASE}/`;
  if (r.page === 'region') return `${BASE}/seoul/songpa`;
  const seg = ['c', r.id, r.dong, r.dong && r.ho, r.dong && r.ho && r.inside && 'in'].filter(Boolean) as string[];
  let url = `${BASE}/${seg.map(encodeURIComponent).join('/')}`;
  if (r.dong && r.ho && r.inside) {
    const q = new URLSearchParams();
    if (r.spot) q.set('spot', r.spot);
    if (r.tod) q.set('tod', r.tod);
    const s = q.toString();
    if (s) url += `?${s}`;
  }
  return url;
}

/* ---------- 현재 주소 구독 ---------- */

const listeners = new Set<() => void>();
let current = read();

function read(): Route {
  return parse(location.pathname, location.search);
}

function update() {
  current = read();
  listeners.forEach((l) => l());
}

addEventListener('popstate', update);

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => current);
}

/** 이 앱 안에서 쌓은 기록 깊이. 0이면 뒤로가기가 사이트 밖으로 나간다 */
function depth(): number {
  return (history.state as { roov?: number } | null)?.roov ?? 0;
}

export function navigate(r: Route, opts: { replace?: boolean } = {}) {
  const url = format(r);
  if (url === location.pathname + location.search) return;
  if (opts.replace) history.replaceState({ roov: depth() }, '', url);
  else history.pushState({ roov: depth() + 1 }, '', url);
  update();
}

/** 앱 안에서 온 곳이 있으면 뒤로, 아니면 fallback으로 교체 */
export function back(fallback: Route) {
  if (depth() > 0) history.back();
  else navigate(fallback, { replace: true });
}

/** 단지 단계에서 실내 정보(in·spot·tod)를 뺀 주소 */
export function outside(r: ComplexRoute): ComplexRoute {
  return { page: 'complex', id: r.id, dong: r.dong, ho: r.ho };
}
