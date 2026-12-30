import type { Engine } from '../engine/Engine';
import type { ViewState } from '../engine/config';
import { clockText, dayOfYear, dayText, facingName } from '../engine/solar';

const SEASONS = [
  { label: '동지', day: dayOfYear(12, 22) },
  { label: '춘분', day: dayOfYear(3, 20) },
  { label: '하지', day: dayOfYear(6, 21) },
  { label: '추분', day: dayOfYear(9, 23) },
];

/** 실제 단지의 햇빛 날짜·시각. 태양 위치는 단지 위도·경도로 계산한다 */
export function SunPanel({ engine, view }: { engine: Engine; view: ViewState }) {
  const sun = engine.solar;
  if (!sun) return null;
  const { day, min } = view.time;
  return (
    <div className="sun">
      <div className="chips">
        {SEASONS.map((s) => (
          <button key={s.label} aria-pressed={s.day === day} onClick={() => engine.setTime({ day: s.day })}>
            {s.label}
          </button>
        ))}
      </div>
      <label>
        <span>날짜</span>
        <input type="range" min={1} max={365} value={day} aria-valuetext={dayText(day)} onChange={(e) => engine.setTime({ day: +e.target.value })} />
        <output>{dayText(day)}</output>
      </label>
      <label>
        <span>시각</span>
        <input type="range" min={300} max={1320} step={10} value={min} aria-valuetext={clockText(min)} onChange={(e) => engine.setTime({ min: +e.target.value })} />
        <output>{clockText(min)}</output>
      </label>
      <p className="note">
        {sun.altitude > -0.833 ? `태양 ${facingName(sun.azimuth).replace('향', '쪽')} ${Math.round(sun.azimuth)}°, 고도 ${Math.max(0, Math.round(sun.altitude))}°` : '해가 지평선 아래에 있습니다'}
        {` · 일출 ${clockText(sun.rise)} · 일몰 ${clockText(sun.set)}`}
      </p>
    </div>
  );
}
