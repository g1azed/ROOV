import type { RefObject } from 'react';
import type { Engine } from '../engine/Engine';
import type { ViewState } from '../engine/config';
import { pyeong } from '../engine/config';
import { facingName } from '../engine/solar';
import { inside, polyArea, type PlanJSON } from '../engine/interior/plan';
import { PlanFloorPlan } from './PlanFloorPlan';

interface Props {
  engine: Engine;
  view: ViewState;
  plan: PlanJSON;
  coneRef: RefObject<SVGPathElement | null>;
  /** 화면 제목 (예: 1705동 1802호). 층을 바꾸면 호도 바뀐다 */
  label: string;
  onExit(): void;
}

/** 실제 평면 세대 내부 패널 (평면 JSON 미리보기) */
export function PlanInteriorPanel({ engine, view, plan, coneRef, label, onExit }: Props) {
  const pv = view.plan!;
  const spots = engine.spots;
  const s = spots[view.spot];
  const room = s ? plan.rooms.find((r) => !r.id.startsWith('ps') && inside(r.polygon, s.x, s.z)) ?? null : null;

  return (
    <section>
      <p className="uTitle">{label}</p>
      <p className="sub">{plan.name} · 빈 집 · 평면도 치수 기반 미리보기</p>
      {pv.azimuth !== undefined && <p className="sub">주 창 {facingName(pv.azimuth)} (방위 {Math.round(pv.azimuth)}°)</p>}

      <div className="lbl">같은 라인 다른 층</div>
      <div className="floorSw">
        <button className="ghost" disabled={view.floor <= 1 || view.busy} onClick={() => engine.changeFloor(-1)}>▼ 아래층</button>
        <span id="fNow">{view.floor}층</span>
        <button className="ghost" disabled={view.floor >= pv.maxFloor || view.busy} onClick={() => engine.changeFloor(1)}>위층 ▲</button>
      </div>

      <div className="lbl">공간 이동</div>
      <div className="chips">
        {spots.map((p, i) => (
          <button key={p.n} aria-pressed={i === view.spot} onClick={() => engine.goSpot(i)}>
            {p.n}
          </button>
        ))}
      </div>

      <PlanFloorPlan plan={plan} spots={spots} spot={view.spot} activeRoom={room} onSpot={(i) => engine.goSpot(i)} coneRef={coneRef} />

      {room && (
        <div className="room">
          <b>{room.name}</b>
          <span>
            약 {polyArea(room.polygon).toFixed(1)}㎡ ({pyeong(polyArea(room.polygon))}평){room.estimated ? ' · 치수 추정' : ''}
          </span>
        </div>
      )}
      <p className="note">
        {plan.reviewStatus === 'pending' ? '평면 치수 검수 전입니다. ' : ''}{view.backdrop === 'site' ? '창밖은 실제 건물 위치·층수로 만든 근사 풍경이며 실제 조망과 다를 수 있습니다.' : '창밖 풍경은 준비 중입니다.'} 가구는 아직 없습니다.
      </p>
      <button className="ghost" disabled={view.busy} onClick={onExit}>← 단지로 나가기</button>
    </section>
  );
}
