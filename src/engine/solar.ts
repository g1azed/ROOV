// 위도·경도·시각으로 태양의 방위각·고도를 구한다 (NOAA 근사식, 오차 약 0.1°).
const RAD = Math.PI / 180;

export interface SunPosition {
  /** 북 = 0°, 동 = 90° */
  azimuth: number;
  /** 지평선 = 0° */
  altitude: number;
}

export function sunPosition(lat: number, lon: number, date: Date): SunPosition {
  const jc = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525;
  const L = (280.46646 + jc * (36000.76983 + jc * 0.0003032)) % 360;
  const M = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
  const e = 0.016708634 - jc * 0.000042037;
  const C =
    Math.sin(M * RAD) * (1.914602 - jc * 0.004817) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * jc) + Math.sin(3 * M * RAD) * 0.000289;
  const lam = (L + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * jc) * RAD)) * RAD;
  const eps = (23.439291 - 0.0130042 * jc + 0.00256 * Math.cos((125.04 - 1934.136 * jc) * RAD)) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const y = Math.tan(eps / 2) ** 2;
  const eot =
    (4 / RAD) *
    (y * Math.sin(2 * L * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L * RAD) - 0.5 * y * y * Math.sin(4 * L * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
  const utc = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const ha = ((((utc + eot + 4 * lon) / 4 - 180 + 540) % 360) - 180) * RAD;
  const p = lat * RAD;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(ha));
  return { azimuth: ((az / RAD) + 360) % 360, altitude: alt / RAD };
}

/** 방위각·고도 → 월드 방향 (x = 동쪽, y = 위, z = 남쪽) */
export function sunVector({ azimuth, altitude }: SunPosition): [number, number, number] {
  const a = azimuth * RAD;
  const h = altitude * RAD;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}

const WIND = ['북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동', '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서'];
/** 235.5 → "남서향" */
export const facingName = (azimuth: number) => `${WIND[Math.round((((azimuth % 360) + 360) % 360) / 22.5) % 16]}향`;

/** 날짜·시각 (한국 표준시). day = 1월 1일부터의 날수(1~365), min = 자정부터의 분 */
export interface SunTime {
  day: number;
  min: number;
}

/** 해마다 거의 같아서 평년 한 해로 고정한다 */
const YEAR = 2026;
export const sunDate = ({ day, min }: SunTime) => new Date(Date.UTC(YEAR, 0, day, 0, min) - 9 * 3600e3);
export const dayOfYear = (month: number, date: number) => Math.round((Date.UTC(YEAR, month - 1, date) - Date.UTC(YEAR, 0, 0)) / 86400e3);
export const dayText = (day: number) => {
  const d = new Date(Date.UTC(YEAR, 0, day));
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
};
export const clockText = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min) % 60).padStart(2, '0')}`;

/** 해 뜨는·지는 시각(분). 지평선 -0.833° 기준이라 산·건물에 가리는 것은 넣지 않는다 */
export function sunRiseSet(lat: number, lon: number, day: number): { rise: number; set: number } {
  const alt = (min: number) => sunPosition(lat, lon, sunDate({ day, min })).altitude + 0.833;
  const cross = (lo: number, hi: number) => {
    const up = alt(hi) > 0;
    for (let i = 0; i < 12; i++) {
      const m = (lo + hi) / 2;
      if (alt(m) > 0 === up) hi = m;
      else lo = m;
    }
    return Math.round(hi);
  };
  return { rise: cross(0, 750), set: cross(750, 1439) };
}
