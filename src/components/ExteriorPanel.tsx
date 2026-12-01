import { useMemo } from 'react';
import type { Engine } from '../engine/Engine';
import { D, DONGS, FH, FL, LINES, TY, area, pyeong, riverClass, riverText, unitNo, type ViewState } from '../engine/config';
import { Segmented } from './Segmented';

interface Props {
  engine: Engine;
  view: ViewState;
}

const floorsDesc = Array.from({ length: FL }, (_, i) => FL - i);

export function ExteriorPanel({ engine, view }: Props) {
  const { dong, line, floor } = view;
  const scores = useMemo(() => engine.scores(dong, line), [engine, dong, line]);
  const s = scores[floor - 1];
  const t = LINES[line];
  const no = unitNo(floor, line);

  return (
    <section>
      <div className="lbl">동</div>
      <Segmented
        items={DONGS.map((d, i) => ({ key: i, label: `${d.id}동` }))}
        value={dong}
        onChange={(i) => engine.select(i, line, floor)}
      />

      <div className="lbl">라인 (호수 끝자리)</div>
      <div className="lines">
        {LINES.map((lt, i) => (
          <button key={i} aria-pressed={i === line} onClick={() => engine.select(dong, i, floor)}>
            <b>{String(i + 1).padStart(2, '0')}호 라인</b>
            <span>
              {TY[lt].name} · {Math.round(area(lt))}㎡ · 남향
            </span>
          </button>
        ))}
      </div>

      <div className="lbl">
        층
        <span className="legend">
          <span><i className="d full" />강 조망</span>
          <span><i className="d part" />일부</span>
          <span><i className="d none" />가림</span>
        </span>
      </div>
      <div className="floors">
        {floorsDesc.map((f) => {
          const r = scores[f - 1].river;
          return (
            <button key={f} aria-pressed={f === floor} aria-label={`${f}층, 강 조망 ${riverText(r)}`} onClick={() => engine.select(dong, line, f)}>
              {f}
              <i className={`d ${riverClass(r)}`} />
            </button>
          );
        })}
      </div>

      <div className="card">
        <h2>{DONGS[dong].id}동 {no}호</h2>
        <dl>
          <dt>평면</dt>
          <dd>{TY[t].name} · {TY[t].W} × {D}m</dd>
          <dt>면적</dt>
          <dd>약 {Math.round(area(t))}㎡ ({pyeong(area(t))}평)</dd>
          <dt>바닥 높이</dt>
          <dd>지상 약 {((floor - 1) * FH).toFixed(1)}m</dd>
          <dt>강 조망</dt>
          <dd>{riverText(s.river)}</dd>
          <dt>전면 개방도</dt>
          <dd>{Math.round(s.open * 100)}%</dd>
        </dl>
        <div className="bar" aria-hidden="true">
          <i style={{ width: `${Math.round(s.open * 100)}%` }} />
        </div>
      </div>

      <button className="primary" disabled={view.busy} onClick={() => engine.enter()}>
        {no}호 들어가 보기
      </button>
    </section>
  );
}
