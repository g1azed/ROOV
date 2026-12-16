import { useMemo } from 'react';
import type { ComplexData } from '../data/complexes';
import { pyeong } from '../engine/config';
import { navigate, type ComplexRoute } from '../router';

interface Props {
  data: ComplexData;
  /** 화면에 보여 줄 동·호 (평면이 준비된 타입만, shownDongs) */
  dongs: ComplexData['dongs'];
  route: ComplexRoute;
  busy: boolean;
  /** 이 호의 평면 JSON (개발 서버 전용). 없으면 3D 세대 준비 중 */
  planPath?: string;
  planErr: string | null;
}

const dongNo = (id: string) => id.replace('동', '');

/** 실제 단지: 공공데이터 기반 동·호 선택과 세대 정보. 고른 동·호는 주소가 기억한다. */
export function RealComplexPanel({ data, dongs, route, busy, planPath, planErr }: Props) {
  const dong = route.dong ? dongs.find((d) => dongNo(d.id) === route.dong) : undefined;
  const ho = route.ho ?? null;
  // 층(내림차순) × 라인 격자
  const grid = useMemo(() => {
    if (!dong) return [];
    const byHo = new Map(dong.units.map((u) => [u[0], u]));
    return Array.from({ length: dong.maxFloor }, (_, i) => {
      const f = dong.maxFloor - i;
      return { floor: f, cells: dong.lines.map((l) => byHo.get(`${f}${l}`) ?? null) };
    }).filter((row) => row.cells.some(Boolean));
  }, [dong]);

  const types = [...new Set(dongs.flatMap((d) => d.units.map((u) => data.types[u[2]].name)))];
  const unit = dong && ho ? dong.units.find((u) => u[0] === ho) : undefined;
  const type = unit ? data.types[unit[2]] : undefined;
  // 더 깊이 가면 push, 같은 단계 안 변경은 replace
  const pickDong = (id: string) =>
    navigate({ page: 'complex', id: route.id, dong: dongNo(id) }, { replace: !!route.dong });
  const pickHo = (h: string) => navigate({ page: 'complex', id: route.id, dong: route.dong, ho: h }, { replace: !!route.ho });
  // 실내 진입은 호 주소를 replace → 실내에서 뒤로가면 동 선택으로
  const enter = () => navigate({ ...route, inside: true }, { replace: true });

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

      <div className="lbl">
        동 <span className="legend">3D 세대가 준비된 호만 표시 ({types.join(' · ') || '없음'})</span>
      </div>
      <div className="chips dongs">
        {dongs.map((d) => (
          <button key={d.id} aria-pressed={d.id === dong?.id} onClick={() => pickDong(d.id)}>
            {d.id.replace('동', '')}
          </button>
        ))}
      </div>

      {dongs.length === 0 ? (
        <p className="note">아직 3D 세대가 준비된 호가 없습니다.</p>
      ) : !dong ? (
        <p className="note">동을 고르면 호 목록이 나옵니다.</p>
      ) : (
        <>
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
                    aria-label={`${u[0]}호, ${data.types[u[2]].name}`}
                    onClick={() => pickHo(u[0])}
                  >
                    {u[0]}
                  </button>
                ) : (
                  <span key={`${row.floor}-${i}`} />
                ),
              ),
            )}
          </div>
        </>
      )}

      {unit && type && (
        <div className="card">
          <h2>{dong!.id} {unit[0]}호</h2>
          <dl>
            <dt>평면 타입</dt>
            <dd>{type.name}</dd>
            <dt>전용면적</dt>
            <dd>{type.area.toFixed(2)}㎡ ({pyeong(type.area)}평)</dd>
            <dt>층</dt>
            <dd>{unit[1]}층 / {dong!.maxFloor}층</dd>
            <dt>같은 타입</dt>
            <dd>단지 내 {type.units}세대</dd>
            <dt>3D 세대</dt>
            <dd>{planPath ? '미리보기 (개발 서버 전용)' : '준비 중'}</dd>
          </dl>
        </div>
      )}
      {unit && planPath && (
        <button className="primary" disabled={busy} onClick={enter}>
          {unit[0]}호 들어가 보기
        </button>
      )}
      {unit && route.inside && !planPath && <p className="note">3D 세대 준비 중입니다.</p>}
      {planErr && <p className="note">평면을 불러오지 못했습니다 ({planErr})</p>}

      <p className="note">
        출처: {data.sources.map((s) => s.label).join(', ')} · {data.collectedAt} 수집.
      </p>
    </section>
  );
}
