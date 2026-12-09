// 주소 ↔ 화면 단계 (docs/mvp-plan.md 9장 Q6).
//   /                                   서울 지도 (M1)
//   /seoul/songpa                       송파구 단지 (M2)
//   /c/<단지>                           단지 · 동 선택 (M3)
//   /c/<단지>/<동>                      호 선택 (M4)
//   /c/<단지>/<동>/<호>                 호 선택 + 호 카드 (M4)
//   /c/<단지>/<동>/<호>/in?spot=&tod=   세대 실내 (M5)
// 더 깊이 가면 push, 같은 단계 안 변경은 replace. 실내 진입은 호 주소를 replace해서
// 실내에서 뒤로가기 = 동 선택. 라이브러리 없이 History API만 쓴다.
import { useSyncExternalStore } from 'react';
import type { TodKey } from './engine/config';

export interface Route {
  region?: 'songpa';
  complex?: string;
  /** 동 번호 (예: '1705', '동' 없이) */
  dong?: string;
  /** 호 (예: '1802') */
  ho?: string;
  inside?: boolean;
  spot?: number;
  tod?: TodKey;
}

const TODS: TodKey[] = ['day', 'dusk', 'night'];
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export function parse(pathname: string, search: string): Route {
  const path = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  const seg = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (seg[0] === 'seoul' && seg[1] === 'songpa') return { region: 'songpa' };
  if (seg[0] !== 'c' || !seg[1]) return {};
  const r: Route = { region: 'songpa', complex: seg[1] };
  if (seg[2]) r.dong = seg[2];
  if (seg[2] && seg[3]) r.ho = seg[3];
  if (r.ho && seg[4] === 'in') {
    r.inside = true;
    const q = new URLSearchParams(search);
    const spot = Number(q.get('spot'));
    if (q.get('spot') && Number.isInteger(spot) && spot >= 0) r.spot = spot;
    const tod = q.get('tod') as TodKey | null;
    if (tod && TODS.includes(tod)) r.tod = tod;
  }
  return r;
}

export function href(r: Route): string {
  let p = '/';
  if (r.complex) {
    p = `/c/${encodeURIComponent(r.complex)}`;
    if (r.dong) {
      p += `/${encodeURIComponent(r.dong)}`;
      if (r.ho) {
        p += `/${encodeURIComponent(r.ho)}`;
        if (r.inside) {
          p += '/in';
          const q = new URLSearchParams();
          if (r.spot !== undefined) q.set('spot', String(r.spot));
          if (r.tod) q.set('tod', r.tod);
          const s = q.toString();
          if (s) p += `?${s}`;
        }
      }
    }
  } else if (r.region) p = `/seoul/${r.region}`;
  return BASE + p;
}

/** 화면 단계: 0 서울 · 1 구 · 2 단지 · 3 동 · 4 호 · 5 실내 */
export function depth(r: Route): number {
  return r.inside ? 5 : r.ho ? 4 : r.dong ? 3 : r.complex ? 2 : r.region ? 1 : 0;
}

/* ---------- 현재 주소 구독 ---------- */

let cur = parse(location.pathname, location.search);
const subs = new Set<() => void>();
const notify = () => {
  cur = parse(location.pathname, location.search);
  subs.forEach((f) => f());
};
addEventListener('popstate', notify);

// 앱 안에서 쌓은 기록인지 알기 위한 순번 (0 = 외부에서 바로 들어온 첫 항목)
const seq = (): number => (history.state as { roov?: number } | null)?.roov ?? 0;
if ((history.state as { roov?: number } | null)?.roov === undefined) history.replaceState({ roov: 0 }, '');

export function useRoute(): Route {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => cur,
  );
}

export function currentRoute(): Route {
  return cur;
}

/**
 * 이동. 기본은 단계 규칙대로: 더 깊으면 push, 같은 단계면 replace, 얕으면 push (상단 경로로 올라감).
 * replace를 넘기면 그 값을 따른다.
 */
export function go(r: Route, opts: { replace?: boolean } = {}) {
  const url = href(r);
  if (url === location.pathname + location.search) return;
  const replace = opts.replace ?? depth(r) === depth(cur);
  if (replace) history.replaceState({ roov: seq() }, '', url);
  else history.pushState({ roov: seq() + 1 }, '', url);
  notify();
}

/**
 * 한 단계 전으로. 앱 안에서 쌓인 기록이 있으면 브라우저 뒤로가기와 같게 동작하고,
 * 주소로 바로 들어온 경우엔 parent를 replace한다.
 */
export function back(parent: Route) {
  if (seq() > 0) history.back();
  else go(parent, { replace: true });
}

/** 실내 → 동 선택 (Q6) */
export const dongOf = (r: Route): Route => ({ region: r.region, complex: r.complex, dong: r.dong });
