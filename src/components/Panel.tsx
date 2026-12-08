import { useEffect, useRef, type RefObject } from 'react';
import type { Engine } from '../engine/Engine';
import type { TodKey, ViewState } from '../engine/config';
import { TOD } from '../engine/timeOfDay';
import { ExteriorPanel } from './ExteriorPanel';
import { InteriorPanel } from './InteriorPanel';
import { Segmented } from './Segmented';

interface Props {
  engine: Engine;
  view: ViewState;
  coneRef: RefObject<SVGPathElement | null>;
  onBack?: () => void;
  regionName?: string;
}

export function Panel({ engine, view, coneRef, onBack, regionName }: Props) {
  const ref = useRef<HTMLElement>(null);

  // 단지 ↔ 세대 전환 시 패널을 맨 위로
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [view.mode]);

  return (
    <aside id="panel" ref={ref}>
      <header>
        {onBack && view.mode === 'ext' && (
          <button className="back" onClick={onBack}>
            ← {regionName ? `${regionName} 지도` : '지도'}로
          </button>
        )}
        <h1 className="brand">ROOV</h1>
        <p className="sub">솔마루 리버파크(가상 단지) · 3개 동 · 지상 25층 · 예시 데이터</p>
      </header>

      {view.mode === 'ext' ? (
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
      <p className="note">평면·치수·조망은 가상 단지 기준 예시입니다.</p>
    </aside>
  );
}
