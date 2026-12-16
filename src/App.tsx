import { useEffect, useRef, useState } from 'react';
import { Engine } from './engine/Engine';
import type { ViewState } from './engine/config';
import { Panel } from './components/Panel';
import { updateCone } from './components/FloorPlan';
import { Landing } from './components/Landing';
import { COMPLEXES } from './data/complexes';
import { navigate, useRoute, type ComplexRoute } from './router';

export default function App() {
  // 첫 화면(영상 랜딩) → 아파트를 고르면 3D 뷰어. 뷰어는 고른 뒤에만 만들어 랜딩에서 GPU를 쓰지 않는다
  const route = useRoute();
  const known = route.page === 'complex' && COMPLEXES.some((c) => c.id === route.id);
  useEffect(() => {
    if (route.page === 'complex' && !known) navigate({ page: 'region' }, { replace: true });
  }, [route, known]);
  if (route.page !== 'complex' || !known) return <Landing picking={route.page === 'region'} />;
  return <Viewer route={route} />;
}

function Viewer({ route }: { route: ComplexRoute }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const coneRef = useRef<SVGPathElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [view, setView] = useState<ViewState | null>(null);
  const [ready, setReady] = useState(false);
  const pickDongRef = useRef<((dong: string) => void) | null>(null);

  // 엔진 생성/해제. 캔버스는 엔진마다 새로 만든다 (StrictMode 이중 마운트 대응)
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.id = 'c';
    canvas.setAttribute('aria-label', '아파트 단지 3D 화면');
    hostRef.current!.appendChild(canvas);
    const e = new Engine(canvas, {
      onChange: setView,
      onHover: (h) => {
        const tip = tipRef.current!;
        if (!h) {
          tip.style.opacity = '0';
          return;
        }
        tip.textContent = h.label;
        tip.style.transform = `translate(${h.x + 14}px,${h.y + 14}px)`;
        tip.style.opacity = '1';
      },
      onLook: (px, pz, yaw) => updateCone(coneRef.current, px, pz, yaw),
      fade: (on) =>
        new Promise((resolve) => {
          fadeRef.current!.style.opacity = on ? '1' : '0';
          setTimeout(resolve, 370);
        }),
      onReady: () => setReady(true),
      onPickDong: (d) => pickDongRef.current?.(d),
    });
    setEngine(e);
    setView({ ...e.state });
    return () => {
      e.dispose();
      canvas.remove();
      setEngine(null);
    };
  }, []);

  // 실내에서 ← → 로 지점 이동
  useEffect(() => {
    if (!engine || view?.mode !== 'int') return;
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).closest('button')) return;
      if (ev.key === 'ArrowRight') engine.goSpot(engine.state.spot + 1);
      if (ev.key === 'ArrowLeft') engine.goSpot(engine.state.spot - 1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [engine, view?.mode]);

  const ext = view?.mode !== 'int';
  return (
    <>
      {!ready && <div id="loading">3D 단지를 불러오는 중…</div>}
      <div ref={hostRef} />
      {engine && view && <Panel engine={engine} view={view} coneRef={coneRef} route={route} pickDongRef={pickDongRef} />}
      <div className="zoom">
        <button aria-label="확대" onClick={() => engine?.zoom(0.85)}>+</button>
        <button aria-label="축소" onClick={() => engine?.zoom(1.18)}>−</button>
      </div>
      <div id="hint">
        {!ext
          ? '드래그로 둘러보기 · 평면도의 점을 눌러 이동'
          : view?.backdrop === 'site'
            ? '드래그로 회전 · 휠로 확대 · 건물을 눌러 동 선택'
            : '드래그로 회전 · 휠로 확대 · 건물 창을 눌러 세대 선택'}
      </div>
      {ext && view?.backdrop === 'site' && (
        <div className="siteBadge">
          <b>근사 배치 · 외관 아님</b>
          <span>동 윤곽 © OpenStreetMap contributors</span>
        </div>
      )}
      {ext && view?.backdrop === 'empty' && <div className="siteBadge"><b>단지 배치 준비 중</b></div>}
      <div id="tip" ref={tipRef} />
      <div id="fade" ref={fadeRef} />
    </>
  );
}
