import { lazy, Suspense, useState } from 'react';
import { RegionMap } from './components/RegionMap';
import type { Region } from './data/regions';

// three.js 엔진은 단지 화면에서만 필요하므로 별도 청크로 늦게 불러온다
const ComplexView = lazy(() => import('./ComplexView'));

type Screen = { kind: 'map' } | { kind: 'complex'; region: Region; complexId: string };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'map' });
  const [lastRegion, setLastRegion] = useState<string | null>(null);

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
  // complexId는 지금 가상 단지 하나뿐이라 엔진에 넘기지 않는다. 실제 단지가 생기면 엔진 데이터 선택에 쓴다
  return (
    <Suspense fallback={<div id="loading">3D 단지를 불러오는 중…</div>}>
      <ComplexView regionName={screen.region.name} onBack={() => setScreen({ kind: 'map' })} />
    </Suspense>
  );
}
