import { useEffect, useRef, useState, type RefObject } from 'react';
import { COMPLEXES, DEV_PLANS, REGION, loadComplex, loadPlan, loadSite, type ComplexData } from '../data/complexes';
import type { Engine } from '../engine/Engine';
import type { TodKey, ViewState } from '../engine/config';
import type { SiteData } from '../engine/surroundings';
import { TOD } from '../engine/timeOfDay';
import { ExteriorPanel } from './ExteriorPanel';
import { InteriorPanel } from './InteriorPanel';
import { RealComplexPanel } from './RealComplexPanel';
import { PlanInteriorPanel } from './PlanInteriorPanel';
import { mirrorPlan, type PlanJSON } from '../engine/interior/plan';
import { SunPanel } from './SunPanel';
import { Segmented } from './Segmented';
import { navigate, outside, type ComplexRoute } from '../router';

interface Props {
  engine: Engine;
  view: ViewState;
  coneRef: RefObject<SVGPathElement | null>;
  route: ComplexRoute;
}

const dongNo = (id: string) => id.replace('동', '');

export function Panel({ engine, view, coneRef, route }: Props) {
  const ref = useRef<HTMLElement>(null);
  const complex = COMPLEXES.find((c) => c.id === route.id)!;
  const [plan, setPlan] = useState<PlanJSON | null>(null);
  const inPlan = view.mode === 'int' && !!view.plan && !!plan;
  // 가상 세대 안에 있는 동안은 데모 단지 패널을 유지
  const demo = !inPlan && (complex.kind === 'demo' || view.mode === 'int');

  /* ---------- 실제 단지 데이터 ---------- */
  const [data, setData] = useState<ComplexData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    if (complex.kind !== 'real') return;
    loadComplex(complex)
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [complex]);

  /* ---------- 배경: 가상 단지 / 실제 단지 근사 풍경 ---------- */
  // undefined = 받는 중, null = 풍경 데이터 없음
  const [site, setSite] = useState<SiteData | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    setSite(undefined);
    if (complex.kind === 'real') loadSite(complex.id).then((s) => alive && setSite(s));
    return () => {
      alive = false;
    };
  }, [complex]);
  const backdrop = complex.kind === 'demo' ? 'demo' : site?.id === complex.id ? site : 'empty';
  useEffect(() => {
    if (view.mode === 'ext' && !view.busy) engine.setBackdrop(backdrop);
  }, [engine, backdrop, view.mode, view.busy]);

  const dong = data && route.dong ? data.dongs.find((d) => dongNo(d.id) === route.dong) : undefined;
  const unit = dong && route.ho ? dong.units.find((u) => u[0] === route.ho) : undefined;
  const type = data && unit ? data.types[unit[2]] : undefined;
  const planPath = type ? DEV_PLANS[complex.id]?.[type.name] : undefined;
  const mirrored = !!type && !!unit && !!dong?.mirror?.[type.name]?.includes(unit[0].slice(-2));

  useEffect(() => {
    if (view.mode === 'ext' && view.backdrop === 'site') engine.focusSite(dong ? dongNo(dong.id) : null, unit?.[1] ?? null);
  }, [engine, view.mode, view.backdrop, dong, unit]);

  // 주소에 없는 동·호는 한 단계 위로
  useEffect(() => {
    if (!data) return;
    if (route.dong && !dong) navigate({ page: 'complex', id: route.id }, { replace: true });
    else if (route.ho && !unit) navigate({ page: 'complex', id: route.id, dong: route.dong }, { replace: true });
  }, [data, dong, unit, route]);

  /* ---------- 주소 → 엔진: 세대 들어가기·나오기 ---------- */
  const [planErr, setPlanErr] = useState<string | null>(null);
  const entering = useRef(false);
  const routeRef = useRef(route);
  routeRef.current = route;
  const wantIn = !!route.inside && !!planPath && !!unit && !!dong;
  useEffect(() => {
    if (view.busy || entering.current) return;
    if (wantIn && view.mode === 'ext') {
      // 풍경을 다 받고 배경이 바뀐 뒤에 들어간다
      if (site === undefined || view.backdrop !== (site ? 'site' : 'empty')) return;
      entering.current = true;
      setPlanErr(null);
      const r = routeRef.current;
      loadPlan(planPath!)
        .then(async (src) => {
          const p = mirrored ? mirrorPlan(src) : src;
          setPlan(p);
          if (r.tod) engine.setTod(r.tod);
          await engine.enterPlan(p, { label: '', maxFloor: dong!.maxFloor }, unit![1], { dong: dongNo(dong!.id), line: unit![0].slice(-2) }, r.spot);
        })
        .catch((e: Error) => {
          setPlanErr(e.message);
          navigate(outside(routeRef.current), { replace: true });
        })
        .finally(() => (entering.current = false));
    } else if (!route.inside && view.mode === 'int' && view.plan) {
      engine.exit();
    }
  }, [wantIn, route.inside, view.mode, view.busy, view.plan, view.backdrop, site, planPath, mirrored, dong, unit, engine]);

  /* ---------- 엔진 → 주소: 실내에서 바꾼 층·지점·시간대 (replace) ---------- */
  useEffect(() => {
    if (!inPlan || view.busy || !route.inside || !dong || !route.ho) return;
    // 같은 라인 다른 층 = 다른 호
    const cur = dong.units.find((u) => u[0] === route.ho);
    const line = cur ? route.ho.slice(String(cur[1]).length) : '';
    const ho = dong.units.find((u) => u[1] === view.floor && u[0].slice(String(u[1]).length) === line)?.[0] ?? route.ho;
    const spot = engine.spots[view.spot]?.n;
    if (ho !== route.ho || spot !== route.spot || view.tod !== route.tod)
      navigate({ ...route, ho, spot, tod: view.tod }, { replace: true });
  }, [inPlan, view.busy, view.floor, view.spot, view.tod, route, dong, engine]);

  // 단지 ↔ 세대 전환 시 패널을 맨 위로
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [view.mode, complex.id]);

  return (
    <aside id="panel" ref={ref}>
      <header>
        <h1 className="brand">
          <button className="brandBtn" onClick={() => navigate({ page: 'home' })} aria-label="첫 화면으로">ROOV</button>
        </h1>
        <p className="sub">{REGION} · 단지 {COMPLEXES.length}곳</p>
      </header>

      {view.mode === 'ext' && (
        <>
          <div className="lbl">단지</div>
          <div className="lines">
            {COMPLEXES.map((c) => (
              <button
                key={c.id}
                aria-pressed={c.id === complex.id}
                onClick={() => navigate({ page: 'complex', id: c.id }, { replace: true })}
              >
                <b>{c.name}</b>
                <span>{c.aka}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {inPlan ? (
        <PlanInteriorPanel
          engine={engine}
          view={view}
          plan={plan!}
          coneRef={coneRef}
          label={`${dong?.id ?? ''} ${route.ho ?? ''}호`}
          onExit={() => navigate(outside(route), { replace: true })}
        />
      ) : !demo ? (
        error ? (
          <p className="note">단지 데이터를 불러오지 못했습니다 ({error})</p>
        ) : !data ? (
          <p className="note">단지 데이터를 불러오는 중…</p>
        ) : (
          <RealComplexPanel
            data={data}
            route={route}
            busy={view.busy || entering.current}
            backdrop={view.backdrop}
            planPath={planPath}
            planErr={planErr}
          />
        )
      ) : view.mode === 'ext' ? (
        <ExteriorPanel engine={engine} view={view} />
      ) : (
        <InteriorPanel engine={engine} view={view} coneRef={coneRef} />
      )}

      <div className="lbl">시간대</div>
      <Segmented
        items={(Object.keys(TOD) as TodKey[]).map((k) => ({ key: k, label: TOD[k].label }))}
        value={view.tod}
        onChange={(k) => engine.setTod(k)}
      />
      {!demo && view.backdrop === 'site' && <SunPanel engine={engine} view={view} />}
      {demo && <p className="note">평면·치수·조망은 가상 단지 기준 예시입니다.</p>}
    </aside>
  );
}
