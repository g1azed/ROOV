import { useEffect, useMemo, useState } from 'react';
import { DEV_PLANS, loadComplex, loadPlan, type ComplexData, type ComplexEntry } from '../data/complexes';
import type { Engine } from '../engine/Engine';
import type { PlanJSON } from '../engine/interior/plan';
import { pyeong } from '../engine/config';

interface Props {
  complex: ComplexEntry;
  engine: Engine;
  busy: boolean;
  onPlan(plan: PlanJSON): void;
}

/** 세대에 들어갔다 나와도 고른 동·호를 유지 */
const lastSel = new Map<string, { dongIdx: number; ho: string | null }>();

/** 실제 단지: 공공데이터 기반 동·호 선택과 세대 정보. 3D 세대는 평면도 이용 허락 후에 붙는다. */
export function RealComplexPanel({ complex, engine, busy, onPlan }: Props) {
  const [data, setData] = useState<ComplexData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dongIdx, setDongIdx] = useState(lastSel.get(complex.id)?.dongIdx ?? 0);
  const [ho, setHo] = useState<string | null>(lastSel.get(complex.id)?.ho ?? null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  useEffect(() => {
    lastSel.set(complex.id, { dongIdx, ho });
  }, [complex.id, dongIdx, ho]);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    loadComplex(complex)
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [complex]);

  const dong = data?.dongs[dongIdx];
  // 층(내림차순) × 라인 격자
  const grid = useMemo(() => {
    if (!dong) return [];
    const byHo = new Map(dong.units.map((u) => [u[0], u]));
    return Array.from({ length: dong.maxFloor }, (_, i) => {
      const f = dong.maxFloor - i;
      return { floor: f, cells: dong.lines.map((l) => byHo.get(`${f}${l}`) ?? null) };
    });
  }, [dong]);

  if (error) return <p className="note">단지 데이터를 불러오지 못했습니다 ({error})</p>;
  if (!data || !dong) return <p className="note">단지 데이터를 불러오는 중…</p>;

  const unit = ho ? dong.units.find((u) => u[0] === ho) : undefined;
  const type = unit ? data.types[unit[2]] : undefined;
  const is3d = type ? data.mvpTypes.includes(type.name) : false;
  const planPath = type ? DEV_PLANS[complex.id]?.[type.name] : undefined;
  const enter = async () => {
    if (!planPath || !unit) return;
    setPlanErr(null);
    try {
      const plan = await loadPlan(planPath);
      onPlan(plan);
      await engine.enterPlan(plan, { label: `${dong.id} ${unit[0]}호`, maxFloor: dong.maxFloor }, unit[1]);
    } catch (e) {
      setPlanErr((e as Error).message);
    }
  };

  return (
    <section>
      <div className="card">
        <h2>{data.name}</h2>
        <dl>
          <dt>단지명</dt>
          <dd>{data.aka}</dd>
          <dt>위치</dt>
          <dd>{data.address}</dd>
          <dt>세대수</dt>
          <dd>{data.households.toLocaleString()}세대 · {data.dongs.length}개 동</dd>
          {data.moveIn && (
            <>
              <dt>입주</dt>
              <dd>{data.moveIn.replace('-', '년 ')}월</dd>
            </>
          )}
          {data.builder && (
            <>
              <dt>시공</dt>
              <dd>{data.builder}</dd>
            </>
          )}
        </dl>
      </div>

      <div className="lbl">동</div>
      <div className="chips dongs">
        {data.dongs.map((d, i) => (
          <button
            key={d.id}
            aria-pressed={i === dongIdx}
            onClick={() => {
              setDongIdx(i);
              setHo(null);
            }}
          >
            {d.id.replace('동', '')}
          </button>
        ))}
      </div>

      <div className="lbl">
        호 <span className="legend">{dong.id} · {dong.units.length}세대</span>
      </div>
      <div className="hoGrid" style={{ gridTemplateColumns: `repeat(${dong.lines.length}, minmax(0, 1fr))` }}>
        {grid.flatMap((row) =>
          row.cells.map((u, i) =>
            u ? (
              <button
                key={u[0]}
                aria-pressed={u[0] === ho}
                className={data.mvpTypes.includes(data.types[u[2]].name) ? 'mvp' : undefined}
                aria-label={`${u[0]}호, ${data.types[u[2]].name}`}
                onClick={() => setHo(u[0])}
              >
                {u[0]}
              </button>
            ) : (
              <span key={`${row.floor}-${i}`} />
            ),
          ),
        )}
      </div>
      <p className="note"><i className="d mvpDot" /> 3D 세대 제작 대상 타입 ({data.mvpTypes.join(' · ')})</p>

      {unit && type && (
        <div className="card">
          <h2>{dong.id} {unit[0]}호</h2>
          <dl>
            <dt>평면 타입</dt>
            <dd>{type.name}</dd>
            <dt>전용면적</dt>
            <dd>{type.area.toFixed(2)}㎡ ({pyeong(type.area)}평)</dd>
            <dt>층</dt>
            <dd>{unit[1]}층 / {dong.maxFloor}층</dd>
            <dt>같은 타입</dt>
            <dd>단지 내 {type.units}세대</dd>
            <dt>3D 세대</dt>
            <dd>{planPath ? '미리보기 (개발 서버 전용)' : is3d ? '제작 중 (평면도 이용 허락 대기)' : '준비 중'}</dd>
          </dl>
        </div>
      )}
      {unit && planPath && (
        <button className="primary" disabled={busy} onClick={enter}>
          {unit[0]}호 들어가 보기
        </button>
      )}
      {planErr && <p className="note">평면을 불러오지 못했습니다 ({planErr})</p>}

      <p className="note">
        출처: {data.sources.map((s) => s.label).join(', ')} · {data.collectedAt} 수집. 뒤의 3D 화면은 가상 데모 단지입니다.
      </p>
    </section>
  );
}
