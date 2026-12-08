import type { RefObject } from 'react';
import type { Spot } from '../engine/interior/layouts';
import { polyArea, roomCenter, type PlanJSON, type PlanRoom } from '../engine/interior/plan';

interface Props {
  plan: PlanJSON;
  spots: Spot[];
  spot: number;
  activeRoom: PlanRoom | null;
  onSpot(i: number): void;
  coneRef: RefObject<SVGPathElement | null>;
}

/** 실제 평면(평면 JSON) 평면도. 주 창이 아래. 시야 부채꼴은 updateCone이 갱신 */
export function PlanFloorPlan({ plan, spots, spot, activeRoom, onSpot, coneRef }: Props) {
  const [W, H] = plan.extent;
  return (
    <svg id="plan" viewBox={`-.3 -.3 ${W + 0.6} ${H + 1}`} role="img" aria-label={`${plan.name} 평면도`}>
      {plan.rooms.map((r) => {
        const [cx, cz] = roomCenter(r);
        const big = polyArea(r.polygon) > 3;
        return (
          <g key={r.id}>
            <polygon className={`pr${r === activeRoom ? ' on' : ''}`} points={r.polygon.map((p) => p.join(',')).join(' ')} />
            {big && <text className="pt" x={cx} y={cz}>{r.name}</text>}
          </g>
        );
      })}
      {plan.openings
        .filter((o) => o.type !== 'open')
        .map((o, i) => {
          const [[x1, z1], [x2, z2]] = o.wall;
          const L = Math.hypot(x2 - x1, z2 - z1) || 1;
          const ux = (x2 - x1) / L, uz = (z2 - z1) / L;
          return (
            <line
              key={i}
              className={o.type === 'window' ? 'win' : 'door'}
              x1={x1 + ux * o.offset} y1={z1 + uz * o.offset}
              x2={x1 + ux * (o.offset + o.width)} y2={z1 + uz * (o.offset + o.width)}
            />
          );
        })}
      <path id="cone" ref={coneRef} />
      {spots.map((p, i) => (
        <circle key={p.n} className={`dot${i === spot ? ' on' : ''}`} cx={p.x} cy={p.z} r={i === spot ? 0.26 : 0.2} onClick={() => onSpot(i)}>
          <title>{p.n}</title>
        </circle>
      ))}
    </svg>
  );
}
