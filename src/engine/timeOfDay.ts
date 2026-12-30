import * as THREE from 'three';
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
  /** 빛 방향 (가상 단지, 그리고 해가 진 뒤의 달빛) */
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** 외관 창문·도시 야간 조명 */
  windowGlow: number;
  /** 실내 천장 조명 */
  lamp: number;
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
    windowGlow: 0, lamp: 0.8, ceilingGlow: 0.3, env: 0.65, exposure: 0.92,
  },
  dusk: {
    label: '노을', top: 0x33416f, bot: 0xf2a16a, gnd: 0x5a4844, fog: 0xd89a78,
    sun: 0xffa060, sunIntensity: 6.9, sunPos: [-300, 60, 170],
    hemiSky: 0xffc9a0, hemiGround: 0x4a3a40, hemiIntensity: 1,
    windowGlow: 0.6, lamp: 3.1, ceilingGlow: 0.22, env: 0.6, exposure: 1.05,
  },
  night: {
    label: '밤', top: 0x04070e, bot: 0x18233a, gnd: 0x0c0e14, fog: 0x121a29,
    sun: 0x9db2ff, sunIntensity: 0.8, sunPos: [120, 220, -80],
    hemiSky: 0x3a4c78, hemiGround: 0x0c0e14, hemiIntensity: 0.55,
    windowGlow: 1.1, lamp: 4.7, ceilingGlow: 0.1, env: 0.18, exposure: 1.15,
  },
};

/** 태양 고도(°)에 맞는 시간대 이름 */
export const todAt = (altitude: number): TodKey => (altitude > 9 ? 'day' : altitude > -4 ? 'dusk' : 'night');

const COLORS = ['top', 'bot', 'gnd', 'fog', 'sun', 'hemiSky', 'hemiGround'] as const;
const NUMBERS = ['sunIntensity', 'hemiIntensity', 'windowGlow', 'lamp', 'ceilingGlow', 'env', 'exposure'] as const;

function mix(a: TodPreset, b: TodPreset, k: number): TodPreset {
  const r = { ...a };
  const c = new THREE.Color();
  const d = new THREE.Color();
  for (const key of COLORS) r[key] = c.setHex(a[key]).lerp(d.setHex(b[key]), k).getHex();
  for (const key of NUMBERS) r[key] = a[key] + (b[key] - a[key]) * k;
  return r;
}

/** 태양 고도에 따라 낮·노을·밤 프리셋을 잇는다. 해가 지면 햇빛을 끄고 달빛으로 바꾼다 */
export function presetAt(altitude: number): TodPreset {
  const k = (lo: number, hi: number) => Math.min(1, Math.max(0, (altitude - lo) / (hi - lo)));
  if (altitude >= 4) return mix(TOD.dusk, TOD.day, k(4, 18));
  const p = mix(TOD.night, TOD.dusk, k(-10, 1));
  if (altitude > -1) return { ...p, sun: TOD.dusk.sun, sunIntensity: TOD.dusk.sunIntensity * k(-1, 3) };
  return { ...p, sun: TOD.night.sun, sunIntensity: TOD.night.sunIntensity * (1 - k(-8, -2)) };
}
