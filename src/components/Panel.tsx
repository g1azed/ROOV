import { useEffect, useRef, useState, type RefObject } from 'react';
import { COMPLEXES, REGION } from '../data/complexes';
import type { Engine } from '../engine/Engine';
import type { TodKey, ViewState } from '../engine/config';
import { TOD } from '../engine/timeOfDay';
import { back, dongOf, go, parentOf, useRoute, type Route } from '../router';
import { Breadcrumb } from './Breadcrumb';
import { ExteriorPanel } from './ExteriorPanel';
import { InteriorPanel } from './InteriorPanel';
import { RealComplexPanel } from './RealComplexPanel';
import { PlanInteriorPanel } from './PlanInteriorPanel';
import { Segmented } from './Segmented';
import { dongById, useComplexData } from './useComplexData';
import { useInteriorSync } from './useInteriorSync';

interface Props {
  engine: Engine;
  view: ViewState;
  coneRef: RefObject<SVGPathElement | null>;
}

export function Panel({ engine, view, coneRef }: Props) {
  const ref = useRef<HTMLElement>(null);
  const route = useRoute();
  const entry = route.complex ? COMPLEXES.find((c) => c.id === route.complex) : undefined;
  const { data, error } = useComplexData(entry);
  const { plan, planPath, error: planErr } = useInteriorSync(engine, view, route, data);

  // 없는 단지·동·호 주소는 한 단계씩 올라간다 (replace)
  useEffect(() => {
    if (route.complex && !entry) return go({ region: 'songpa' }, { replace: true });
    if (!data) return;
    const dong = dongById(data, route.dong);
    if (route.dong && !dong) return go({ region: route.region, complex: route.complex }, { replace: true });
    // 실내에서 층을 바꾸면 그 층에 없는 호가 될 수 있어 실내는 건너뛴다
    if (route.ho && !route.inside && dong && !dong.units.some((u) => u[0] === route.ho)) go(dongOf(route), { replace: true });
  }, [route, entry, data]);

  // 단계가 바뀌면 패널을 맨 위로
  const stage = `${route.region}/${route.complex}/${route.dong}/${!!route.inside}/${view.mode}`;
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [stage]);

  const parent = parentOf(route);
  const inPlan = !!(route.inside && view.mode === 'int' && view.plan && plan);
  const demo = entry?.kind === 'demo';
  // 데모 세대 실내는 주소에 없어서 뒤로가기 = 데모 단지 외관
  const demoInside = demo && view.mode === 'int';

  // 모바일 바텀시트 높이 (Q5): 호 선택은 9/10(full), 그 외는 내용 높이·최대 6/10(mid). peek = 접힘
  const tall = !!route.dong && !route.inside;
  const [sheet, setSheet] = useState<SheetSize>(tall ? 'full' : 'mid');
  useEffect(() => setSheet(tall ? 'full' : 'mid'), [stage, tall]);

  return (
    <div id="side">
      <header id="topbar" className={parent ? 'hasBack' : undefined}>
        {parent && (
          <button
            className="back"
            aria-label={demoInside ? '뒤로: 단지' : `뒤로: ${parentLabel(parent, entry?.name)}`}
            disabled={view.busy}
            onClick={() => (demoInside ? void engine.exit() : back(parent))}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <h1 className="brand">ROOV</h1>
        <Breadcrumb route={route} entry={entry} />
      </header>

      <aside id="panel" ref={ref} data-sheet={sheet} aria-label="단지·세대 정보">
        <SheetHandle size={sheet} tall={tall} onChange={setSheet} />

        {!route.region ? (
          <SeoulLanding />
        ) : !entry ? (
          <ComplexList />
        ) : demo ? (
          view.mode === 'ext' ? (
            <ExteriorPanel engine={engine} view={view} />
          ) : (
            <InteriorPanel engine={engine} view={view} coneRef={coneRef} />
          )
        ) : route.inside ? (
          inPlan ? (
            <PlanInteriorPanel
              engine={engine}
              view={view}
              plan={plan!}
              coneRef={coneRef}
              title={`${route.dong}동 ${route.ho}호`}
              onExit={() => back()}
            />
          ) : (
            <InsidePending route={route} ready={!!data} hasPlan={!!planPath} error={planErr ?? error} />
          )
        ) : (
          <RealComplexPanel complex={entry} data={data} error={error} route={route} />
        )}

        {(demo || inPlan) && (
          <>
            <div className="lbl">시간대</div>
            <Segmented
              items={(Object.keys(TOD) as TodKey[]).map((k) => ({ key: k, label: TOD[k].label }))}
              value={view.tod}
              onChange={(k) => engine.setTod(k)}
            />
          </>
        )}
        {demo && <p className="note">평면·치수·조망은 가상 단지 기준 예시입니다.</p>}
      </aside>
    </div>
  );
}

type SheetSize = 'peek' | 'mid' | 'full';

/** 모바일 시트 손잡이: 위·아래로 끌거나 눌러서 크기 변경. 데스크톱에선 CSS로 숨김 */
function SheetHandle({ size, tall, onChange }: { size: SheetSize; tall: boolean; onChange(s: SheetSize): void }) {
  const y0 = useRef<number | null>(null);
  const order: SheetSize[] = tall ? ['peek', 'mid', 'full'] : ['peek', 'mid'];
  const step = (dir: number) => {
    if (dir === 0) return onChange(size === 'peek' ? order[order.length - 1] : 'peek');
    const i = Math.max(0, order.indexOf(size));
    onChange(order[Math.min(order.length - 1, Math.max(0, i + dir))]);
  };
  return (
    <button
      className="handle"
      aria-label={size === 'peek' ? '패널 펼치기' : '패널 접기'}
      aria-expanded={size !== 'peek'}
      onPointerDown={(e) => {
        y0.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e) => {
        if (y0.current === null) return;
        const dy = e.clientY - y0.current;
        y0.current = null;
        step(dy > 30 ? -1 : dy < -30 ? 1 : 0);
      }}
      onPointerCancel={() => (y0.current = null)}
      onClick={(e) => {
        // 키보드(Enter·Space)는 pointer 이벤트가 없다
        if (e.detail === 0) step(0);
      }}
    >
      <i />
    </button>
  );
}

function parentLabel(r: Route, complexName?: string) {
  if (r.dong) return `${r.dong}동`;
  if (r.complex) return complexName ?? '단지';
  if (r.region) return '송파구';
  return '서울';
}

/** M1 자리. 네이버 지도는 TODO 3번에서 붙인다 */
function SeoulLanding() {
  return (
    <section>
      <p className="uTitle">어느 동네를 볼까요?</p>
      <p className="sub">현장에 가기 전에 단지와 세대를 둘러보세요</p>
      <div className="lines one">
        <button onClick={() => go({ region: 'songpa' })}>
          <b>송파구</b>
          <span>단지 {COMPLEXES.length}곳 →</span>
        </button>
      </div>
      <p className="note">다른 구는 준비 중이에요</p>
    </section>
  );
}

/** M2 자리. 지도 핀은 TODO 4번 */
function ComplexList() {
  return (
    <section>
      <div className="lbl">
        {REGION} 단지 <span className="legend">{COMPLEXES.length}곳</span>
      </div>
      <div className="lines one">
        {COMPLEXES.map((c) => (
          <button key={c.id} className={c.kind === 'demo' ? 'demo' : undefined} onClick={() => go({ region: 'songpa', complex: c.id })}>
            <b>{c.name}</b>
            <span>{c.kind === 'demo' ? '가상 3D 데모' : c.aka}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function InsidePending({ route, ready, hasPlan, error }: { route: Route; ready: boolean; hasPlan: boolean; error: string | null }) {
  const msg = error ? `세대를 불러오지 못했습니다 (${error})` : !ready || hasPlan ? '세대에 들어가는 중…' : '3D 세대 준비 중입니다.';
  return (
    <section>
      <p className="uTitle">
        {route.dong}동 {route.ho}호
      </p>
      <p className="note">{msg}</p>
      {ready && (!hasPlan || error) && (
        <button className="ghost" onClick={() => back()}>
          ← 동 선택으로
        </button>
      )}
    </section>
  );
}
