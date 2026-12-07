import { lazy, Suspense, useState } from 'react';
import { RegionMap } from './components/RegionMap';
import { COMPLEXES, type Region } from './data/regions';

// three.js는 3D 화면에서만 필요하므로 별도 청크로 늦게 불러온다
const ComplexView = lazy(() => import('./ComplexView'));
const BuildingView = lazy(() => import('./BuildingView'));

type Screen = { kind: 'map' } | { kind: 'complex'; region: Region; complexId: string };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'map' });
  const [lastRegion, setLastRegion] = useState<string | null>(null);
  const back = () => setScreen({ kind: 'map' });

  if (screen.kind === 'map') {
    return (
      <RegionMap
        initial={lastRegion}
        onEnter={(region, complexId) => {
          setLastRegion(region.id);
          setScreen({ kind: 'complex', region, complexId });
        }}
      />
    );
  }
  const c = COMPLEXES[screen.complexId];
  return (
    <Suspense fallback={<div id="loading">3D 화면을 불러오는 중…</div>}>
      {c?.kind === 'building' ? (
        <BuildingView building={c} regionName={screen.region.name} onBack={back} />
      ) : (
        // 단지(estate)는 지금 가상 단지 하나뿐이라 id를 엔진에 넘기지 않는다. 실제 단지가 생기면 엔진 데이터 선택에 쓴다
        <ComplexView regionName={screen.region.name} onBack={back} />
      )}
    </Suspense>
  );
}
