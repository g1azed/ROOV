import type { RefObject } from 'react';
import type { Engine } from '../engine/Engine';
import { DONGS, FL, LINES, TY, area, pyeong, riverText, unitNo, type ViewState } from '../engine/config';
import { LAYOUTS, roomAt } from '../engine/interior/layouts';
import { FloorPlan } from './FloorPlan';

interface Props {
  engine: Engine;
  view: ViewState;
  coneRef: RefObject<SVGPathElement | null>;
}

export function InteriorPanel({ engine, view, coneRef }: Props) {
  const t = LINES[view.line];
  const layout = LAYOUTS[t];
  const spot = layout.spots[view.spot];
  const room = roomAt(layout, spot.x, spot.z);
  const s = engine.scores(view.dong, view.line)[view.floor - 1];

  return (
    <section>
      <p className="uTitle">
        {DONGS[view.dong].id}동 {unitNo(view.floor, view.line)}호
      </p>
      <p className="sub">
        {TY[t].name} · 약 {Math.round(area(t))}㎡ ({pyeong(area(t))}평) · 강 조망 {riverText(s.river)}
      </p>

      <div className="lbl">같은 라인 다른 층 뷰 비교</div>
      <div className="floorSw">
        <button className="ghost" disabled={view.floor <= 1 || view.busy} onClick={() => engine.changeFloor(-1)}>▼ 아래층</button>
        <span id="fNow">{view.floor}층</span>
        <button className="ghost" disabled={view.floor >= FL || view.busy} onClick={() => engine.changeFloor(1)}>위층 ▲</button>
      </div>

      <div className="lbl">공간 이동</div>
      <div className="chips">
        {layout.spots.map((p, i) => (
          <button key={p.n} aria-pressed={i === view.spot} onClick={() => engine.goSpot(i)}>
            {p.n}
          </button>
        ))}
      </div>

      <FloorPlan type={t} spot={view.spot} activeRoom={room} onSpot={(i) => engine.goSpot(i)} coneRef={coneRef} />

      <div className="room">
        <b>{room.n}</b>
        <span>
          {room.w} × {room.d}m · {(room.w * room.d).toFixed(1)}㎡ ({pyeong(room.w * room.d)}평)
        </span>
      </div>
      <button className="ghost" disabled={view.busy} onClick={() => engine.exit()}>← 단지로 나가기</button>
    </section>
  );
}
