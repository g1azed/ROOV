import type { RefObject } from 'react';
import { D, TY, type UnitType } from '../engine/config';
import { LAYOUTS, type Room } from '../engine/interior/layouts';

interface Props {
  type: UnitType;
  spot: number;
  activeRoom: Room;
  onSpot(i: number): void;
  coneRef: RefObject<SVGPathElement | null>;
}

const CONE_R = 1.7;
const CONE_HALF = 0.5;
let last = '';

/** 매 프레임 엔진이 호출: 리렌더 없이 시야 부채꼴만 갱신 */
export function updateCone(el: SVGPathElement | null, px: number, pz: number, yaw: number) {
  if (!el) return;
  const p = (a: number) => `${(px - Math.sin(a) * CONE_R).toFixed(2)} ${(pz - Math.cos(a) * CONE_R).toFixed(2)}`;
  const d = `M${px.toFixed(2)} ${pz.toFixed(2)}L${p(yaw - CONE_HALF)}L${p(yaw + CONE_HALF)}Z`;
  if (d !== last || !el.getAttribute('d')) {
    el.setAttribute('d', d);
    last = d;
  }
}

/** 세대 평면도. 남측(창)이 아래 */
export function FloorPlan({ type, spot, activeRoom, onSpot, coneRef }: Props) {
  const L = LAYOUTS[type];
  const W = TY[type].W;
  const dc = (L.door[0] + L.door[1]) / 2;
  return (
    <svg id="plan" viewBox={`-.3 -.5 ${W + 0.6} ${D + 1.3}`} role="img" aria-label="세대 평면도">
      {L.rooms.map((r) => (
        <g key={r.n}>
          <rect className={`pr${r === activeRoom ? ' on' : ''}`} x={r.x} y={r.z} width={r.w} height={r.d} />
          <text className="pt" x={r.x + r.w / 2} y={r.z + r.d / 2 - 0.05}>{r.n}</text>
          <text className="pd" x={r.x + r.w / 2} y={r.z + r.d / 2 + 0.36}>{r.w}×{r.d}m</text>
        </g>
      ))}
      <rect className="po" x={0} y={0} width={W} height={D} />
      {TY[type].south.map(([a, b]) => (
        <line key={a} className="win" x1={a} y1={D} x2={b} y2={D} />
      ))}
      <line className="door" x1={L.door[0]} y1={0} x2={L.door[1]} y2={0} />
      <path id="cone" ref={coneRef} />
      {L.spots.map((p, i) => (
        <circle key={p.n} className={`dot${i === spot ? ' on' : ''}`} cx={p.x} cy={p.z} r={i === spot ? 0.2 : 0.16} onClick={() => onSpot(i)}>
          <title>{p.n}</title>
        </circle>
      ))}
      <text className="pd" x={W / 2} y={D + 0.62}>남측 창 · 조망 방향 ↓</text>
      <text className="pd" x={dc} y={-0.12}>현관</text>
    </svg>
  );
}
