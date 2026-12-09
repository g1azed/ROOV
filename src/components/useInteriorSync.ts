import { useEffect, useRef, useState } from 'react';
import { DEV_PLANS, loadPlan, type ComplexData } from '../data/complexes';
import type { Engine } from '../engine/Engine';
import type { ViewState } from '../engine/config';
import type { PlanJSON } from '../engine/interior/plan';
import { currentRoute, go, type Route } from '../router';
import { dongById } from './useComplexData';

/**
 * 주소의 /in ↔ 엔진 실내 상태를 맞춘다.
 * - 주소가 실내인데 엔진이 밖이면: 평면 JSON을 읽어 enterPlan, 주소의 spot·tod 적용
 * - 주소가 실내가 아닌데 엔진이 안이면: exit
 * - 실내에서 층·공간·시간대가 바뀌면: 주소를 replace (층이 바뀌면 호도 바뀐다)
 */
export function useInteriorSync(engine: Engine, view: ViewState, route: Route, data: ComplexData | null) {
  const [plan, setPlan] = useState<PlanJSON | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = useRef(false);

  const dong = data ? dongById(data, route.dong) : undefined;
  const unit = dong && route.ho ? dong.units.find((u) => u[0] === route.ho) : undefined;
  const type = data && unit ? data.types[unit[2]] : undefined;
  const planPath = type && route.complex ? DEV_PLANS[route.complex]?.[type.name] : undefined;
  const wantIn = !!(route.inside && unit);

  // 들어가기
  useEffect(() => {
    if (!wantIn || !dong || !unit || view.busy || view.mode === 'int' || loading.current) return;
    if (!planPath) {
      setError(null);
      return;
    }
    const target = route;
    loading.current = true;
    setError(null);
    loadPlan(planPath)
      .then(async (p) => {
        const r = currentRoute();
        if (!r.inside || r.complex !== target.complex || r.ho !== target.ho) return;
        setPlan(p);
        await engine.enterPlan(p, { label: `${dong.id} ${unit[0]}호`, maxFloor: dong.maxFloor }, unit[1]);
        if (target.tod) engine.setTod(target.tod);
        if (target.spot !== undefined) engine.goSpot(target.spot, true);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => {
        loading.current = false;
      });
    // route는 target으로만 쓰므로 의존성에서 뺀다 (spot·tod replace로 다시 들어가지 않게)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantIn, planPath, dong, unit, view.busy, view.mode, engine]);

  // 나가기: 실제 세대는 주소가 실내가 아니면, 데모 세대는 데모 단지를 벗어나면
  useEffect(() => {
    if (view.mode !== 'int' || view.busy) return;
    if (view.plan ? !route.inside : route.complex !== 'demo') void engine.exit();
  }, [view.mode, view.busy, view.plan, route.inside, route.complex, engine]);

  // 실내 상태 → 주소 (replace)
  useEffect(() => {
    if (!route.inside || !route.ho || view.mode !== 'int' || !view.plan || view.busy || !dong) return;
    const h = route.ho;
    const line = dong.lines.find((l) => h.endsWith(l) && /^\d+$/.test(h.slice(0, -l.length)));
    if (!line) return;
    const ho = `${view.floor}${line}`;
    go({ ...route, ho, spot: view.spot, tod: view.tod }, { replace: true });
  }, [route, view.mode, view.plan, view.busy, view.floor, view.spot, view.tod, dong]);

  return { plan: view.plan ? plan : null, planPath, error };
}
