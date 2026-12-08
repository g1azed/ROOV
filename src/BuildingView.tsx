import { useEffect, useRef, useState } from 'react';
import { BuildingViewer } from './engine/BuildingViewer';
import type { TodKey } from './engine/config';
import { TOD } from './engine/timeOfDay';
import type { ComplexBuilding } from './data/regions';
import { Segmented } from './components/Segmented';

interface Props {
  building: ComplexBuilding;
  regionName?: string;
  onBack: () => void;
}

// 단일 건물 화면 (랜드마크 GLB). App이 lazy로 불러온다 — three는 ComplexView와 같은 별도 청크
export default function BuildingView({ building, regionName, onBack }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<BuildingViewer | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tod, setTod] = useState<TodKey>('day');
  const [hl, setHl] = useState(false);

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.id = 'c';
    canvas.setAttribute('aria-label', `${building.name} 3D 건물`);
    hostRef.current!.appendChild(canvas);
    const v = new BuildingViewer(canvas, {
      model: building.model,
      highlightMaterial: building.highlight?.material,
      onReady: () => setStatus('ready'),
      onError: (e) => {
        console.warn(`[building] ${building.model}.glb 로드 실패`, e);
        setStatus('error');
      },
    });
    setViewer(v);
    return () => {
      v.dispose();
      canvas.remove();
      setViewer(null);
    };
  }, [building]);

  return (
    <>
      {status === 'loading' && <div id="loading">{building.name} 모델을 불러오는 중…</div>}
      <div ref={hostRef} />
      <aside id="panel">
        <header>
          <button className="back" onClick={onBack}>
            ← {regionName ? `${regionName} 지도` : '지도'}로
          </button>
          <h1 className="brand">ROOV</h1>
          <p className="sub">{regionName ? `${regionName} · ` : ''}실제 건물 외관 모델</p>
        </header>
        <div className="card">
          <h2>{building.name}</h2>
          <dl>
            {building.facts.map(([k, v]) => (
              <div key={k} style={{ display: 'contents' }}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        {status === 'error' && <p className="note">모델 파일을 불러오지 못했습니다 (public/models/{building.model}.glb).</p>}
        {building.highlight && (
          <button className="ghost" aria-pressed={hl} onClick={() => { setHl(!hl); viewer?.setHighlight(!hl); }}>
            {hl ? '강조 끄기' : building.highlight.label}
          </button>
        )}
        <div className="lbl">시간대</div>
        <Segmented
          items={(Object.keys(TOD) as TodKey[]).map((k) => ({ key: k, label: TOD[k].label }))}
          value={tod}
          onChange={(k) => { setTod(k); viewer?.setTod(k); }}
        />
        <p className="note">형태는 공개된 외관을 참고해 단순화한 절차적 모델입니다. 실제 설계도면이 아닙니다.</p>
      </aside>
      <div className="zoom">
        <button aria-label="확대" onClick={() => viewer?.zoom(0.85)}>+</button>
        <button aria-label="축소" onClick={() => viewer?.zoom(1.18)}>−</button>
      </div>
      <div id="hint">드래그로 회전 · 휠로 확대</div>
    </>
  );
}
