import { useEffect, useRef, useState, type RefObject } from 'react';
import { COMPLEXES, REGION } from '../data/complexes';
import type { Engine } from '../engine/Engine';
import type { TodKey, ViewState } from '../engine/config';
import { TOD } from '../engine/timeOfDay';
import { ExteriorPanel } from './ExteriorPanel';
import { InteriorPanel } from './InteriorPanel';
import { RealComplexPanel } from './RealComplexPanel';
import { PlanInteriorPanel } from './PlanInteriorPanel';
import type { PlanJSON } from '../engine/interior/plan';
import { Segmented } from './Segmented';

interface Props {
  engine: Engine;
  view: ViewState;
  coneRef: RefObject<SVGPathElement | null>;
  initialComplexId?: string;
  /** 브랜드를 누르면 첫 화면으로 */
  onHome?: () => void;
}

export function Panel({ engine, view, coneRef, initialComplexId, onHome }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [complexId, setComplexId] = useState(
    COMPLEXES.some((c) => c.id === initialComplexId) ? initialComplexId! : COMPLEXES[0].id,
  );
  const complex = COMPLEXES.find((c) => c.id === complexId)!;
  const [plan, setPlan] = useState<PlanJSON | null>(null);
  const inPlan = view.mode === 'int' && !!view.plan && !!plan;
  // 가상 세대 안에 있는 동안은 데모 단지 패널을 유지
  const demo = !inPlan && (complex.kind === 'demo' || view.mode === 'int');

  // 단지 ↔ 세대 전환 시 패널을 맨 위로
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [view.mode, complexId]);

  return (
    <aside id="panel" ref={ref}>
      <header>
        <h1 className="brand">
          {onHome ? <button className="brandBtn" onClick={onHome} aria-label="첫 화면으로">ROOV</button> : 'ROOV'}
        </h1>
        <p className="sub">{REGION} · 단지 {COMPLEXES.length}곳</p>
      </header>

      {view.mode === 'ext' && (
        <>
          <div className="lbl">단지</div>
          <div className="lines">
            {COMPLEXES.map((c) => (
              <button key={c.id} aria-pressed={c.id === complexId} onClick={() => setComplexId(c.id)}>
                <b>{c.name}</b>
                <span>{c.aka}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {inPlan ? (
        <PlanInteriorPanel engine={engine} view={view} plan={plan!} coneRef={coneRef} />
      ) : !demo ? (
        <RealComplexPanel complex={complex} engine={engine} busy={view.busy} onPlan={setPlan} />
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
      {demo && <p className="note">평면·치수·조망은 가상 단지 기준 예시입니다.</p>}
    </aside>
  );
}
