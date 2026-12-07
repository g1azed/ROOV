import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { COMPLEXES, loadRegions, type Region } from '../data/regions';

// 첫 화면: 실제 지도 위에서 구역(자치구)을 고른다.
// Leaflet + OpenStreetMap 타일. API 키 없이 동작하고, 경계 데이터도 OSM(ODbL)에서 가져왔다.
// 지도 객체는 명령형으로 다루고 React는 패널·선택 상태만 가진다 (엔진과 같은 원칙).

interface Props {
  /** 단지를 골랐을 때. App이 3D 단지 화면으로 전환한다 */
  onEnter: (region: Region, complexId: string) => void;
  /** 이전에 고른 구역 (지도로 돌아왔을 때 유지) */
  initial?: string | null;
}

const STYLE = {
  idle: { color: '#1f5eff', weight: 2, fillColor: '#1f5eff', fillOpacity: 0.08 },
  hover: { color: '#1f5eff', weight: 3, fillColor: '#1f5eff', fillOpacity: 0.2 },
  on: { color: '#1f5eff', weight: 3.5, fillColor: '#1f5eff', fillOpacity: 0.28 },
} satisfies Record<string, L.PathOptions>;

/** 패널을 피한 지도 여백. 넓은 화면은 왼쪽 패널, 700px 이하는 하단 시트(높이 50vh) */
const fitPad = (): L.FitBoundsOptions =>
  innerWidth > 700
    ? { paddingTopLeft: [380, 40], paddingBottomRight: [40, 40] }
    : { paddingTopLeft: [16, 16], paddingBottomRight: [16, innerHeight * 0.5 + 16] };

export function RegionMap({ onEnter, initial = null }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef(new Map<string, L.Polygon>());
  const mapRef = useRef<L.Map | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selected, setSelected] = useState<string | null>(initial);
  const [hovered, setHovered] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const enterRef = useRef(onEnter);
  enterRef.current = onEnter;

  // 지도 생성/해제
  useEffect(() => {
    const map = L.map(hostRef.current!, {
      center: [37.505, 127.11],
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    mapRef.current = map;

    let alive = true;
    const layers = layersRef.current;
    loadRegions()
      .then(({ regions, attribution }) => {
        if (!alive) return;
        attribution.forEach((a) => map.attributionControl.addAttribution(`경계: ${a}`));
        const bounds = L.latLngBounds([]);
        for (const r of regions) {
          const layer = L.geoJSON(r.feature).getLayers()[0] as L.Polygon;
          layer.setStyle(STYLE.idle);
          layer.on({
            mouseover: () => setHovered(r.id),
            mouseout: () => setHovered((h) => (h === r.id ? null : h)),
            click: () => setSelected(r.id),
          });
          layer.bindTooltip(r.name, { sticky: true, direction: 'top', className: 'mapTip' });
          layer.addTo(map);
          layers.set(r.id, layer);
          bounds.extend(layer.getBounds());
          // 위치가 있는 단지는 지도에 점으로 표시. 누르면 바로 그 단지로 들어간다
          for (const cid of r.complexes) {
            const c = COMPLEXES[cid];
            if (!c?.location) continue;
            L.circleMarker(c.location, { pane: 'markerPane', radius: 8, color: '#fff', weight: 2.5, fillColor: '#1f5eff', fillOpacity: 1 })
              .bindTooltip(c.name, { direction: 'top', offset: [0, -8], className: 'mapTip' })
              .on('click', () => enterRef.current(r, cid))
              .addTo(map);
          }
        }
        if (bounds.isValid()) map.fitBounds(bounds, fitPad());
        setRegions(regions);
      })
      .catch((e: unknown) => alive && setError(String(e)));

    return () => {
      alive = false;
      layers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 선택·호버 상태를 지도 스타일에 반영
  useEffect(() => {
    for (const [id, layer] of layersRef.current) {
      layer.setStyle(id === selected ? STYLE.on : id === hovered ? STYLE.hover : STYLE.idle);
      if (id === selected || id === hovered) layer.bringToFront();
    }
  }, [regions, selected, hovered]);

  const region = regions.find((r) => r.id === selected) ?? null;

  const focus = (r: Region) => {
    setSelected(r.id);
    const layer = layersRef.current.get(r.id);
    if (layer) mapRef.current?.flyToBounds(layer.getBounds(), { ...fitPad(), duration: 0.6 });
  };

  return (
    <>
      <div id="map" ref={hostRef} role="application" aria-label="구역 선택 지도" />
      <aside id="panel">
        <header>
          <h1 className="brand">ROOV</h1>
          <p className="sub">지도에서 구역을 골라 단지로 들어갑니다</p>
        </header>

        <div className="lbl">서울특별시 · 자치구</div>
        {error && <p className="note">경계 데이터를 불러오지 못했습니다: {error}</p>}
        {!error && regions.length === 0 && <p className="note">구역을 불러오는 중…</p>}
        <div className="lines">
          {regions.map((r) => (
            <button
              key={r.id}
              aria-pressed={r.id === selected}
              onClick={() => focus(r)}
              onMouseEnter={() => setHovered(r.id)}
              onMouseLeave={() => setHovered((h) => (h === r.id ? null : h))}
            >
              {r.name}
              <span>단지 {r.complexes.length}곳</span>
            </button>
          ))}
        </div>

        {region ? (
          <section>
            <div className="lbl">{region.name}의 단지</div>
            {region.complexes.map((cid) => {
              const c = COMPLEXES[cid];
              if (!c) return null;
              return (
                <div className="card" key={cid}>
                  <h2>{c.name}</h2>
                  <p className="note" style={{ margin: 0 }}>{c.summary}</p>
                  <button className="primary" style={{ width: '100%', marginTop: 12 }} onClick={() => onEnter(region, cid)}>
                    {c.kind === 'building' ? '3D 건물 둘러보기' : '3D 단지 둘러보기'}
                  </button>
                </div>
              );
            })}
          </section>
        ) : (
          regions.length > 0 && <p className="note">지도에서 경계를 누르거나 목록에서 구를 고르세요.</p>
        )}

        <p className="note" style={{ marginTop: 'auto' }}>
          지금은 송파구만 열려 있습니다. 솔마루 리버파크는 가상 단지(예시 데이터), 시그니엘 서울은 실제 건물을 단순화한 모델입니다.
        </p>
      </aside>
    </>
  );
}
