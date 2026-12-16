import type { TodKey } from './config';

export interface TodPreset {
  label: string;
  /** 하늘 위/지평선/지면 색 */
  top: number;
  bot: number;
  gnd: number;
  fog: number;
  sun: number;
  sunIntensity: number;
  /** 태양 방향 (단지 기준 벡터) */
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** 외관 창문·도시 야간 조명 */
  windowGlow: number;
  /** 실내 천장 조명 */
  lamp: number;
  /** 세대 GLB 라이트맵(낮에 구운 한 장) 세기 */
  lightMap: number;
  ceilingGlow: number;
  env: number;
  exposure: number;
}

// three r155+ 물리 기반 조명 단위 기준 값
export const TOD: Record<TodKey, TodPreset> = {
  day: {
    label: '낮', top: 0x5b98d7, bot: 0xd5e6f2, gnd: 0xa29d90, fog: 0xd2e2ee,
    sun: 0xfff1dc, sunIntensity: 7, sunPos: [70, 150, 230],
    hemiSky: 0xe6eef5, hemiGround: 0x8a8576, hemiIntensity: 1.15,
    windowGlow: 0, lamp: 0.8, lightMap: 1, ceilingGlow: 0.3, env: 0.65, exposure: 0.92,
  },
  dusk: {
    label: '노을', top: 0x33416f, bot: 0xf2a16a, gnd: 0x5a4844, fog: 0xd89a78,
    sun: 0xffa060, sunIntensity: 6.9, sunPos: [-300, 60, 170],
    hemiSky: 0xffc9a0, hemiGround: 0x4a3a40, hemiIntensity: 1,
    windowGlow: 0.6, lamp: 3.1, lightMap: 0.45, ceilingGlow: 0.22, env: 0.6, exposure: 1.05,
  },
  night: {
    label: '밤', top: 0x04070e, bot: 0x18233a, gnd: 0x0c0e14, fog: 0x121a29,
    sun: 0x9db2ff, sunIntensity: 0.8, sunPos: [120, 220, -80],
    hemiSky: 0x3a4c78, hemiGround: 0x0c0e14, hemiIntensity: 0.55,
    windowGlow: 1.1, lamp: 4.7, lightMap: 0.08, ceilingGlow: 0.1, env: 0.18, exposure: 1.15,
  },
};
