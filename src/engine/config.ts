import type { SunTime } from './solar';

// 단지·세대 기본 데이터. 실제 단지로 바꿀 때 이 파일과 interior/layouts.ts를 교체하면 된다.
export const FH = 2.9; // 층고(m)
export const FL = 25; // 층수
export const D = 8.4; // 세대 깊이(m), z=D 쪽이 남측 창
export const CEIL = 2.4; // 천장고(m)
export const T = 0.12; // 벽 두께(m)
export const EYE = 1.55; // 눈높이(m)
export const BW = 36; // 동 폭(m)

export type UnitType = 'A' | 'B';
export type Mode = 'ext' | 'int';
export type TodKey = 'day' | 'dusk' | 'night';
export type Span = [number, number];

export interface UnitTypeInfo {
  W: number;
  name: string;
  /** 남측 창 구간 [시작x, 끝x] */
  south: Span[];
}

export const TY: Record<UnitType, UnitTypeInfo> = {
  A: { W: 10.5, name: 'A타입', south: [[0.3, 5.6], [6.2, 10.2]] },
  B: { W: 7.5, name: 'B타입', south: [[0.3, 4], [4.6, 7.2]] },
};

/** 01~04호 라인의 평면 타입 */
export const LINES: UnitType[] = ['A', 'B', 'B', 'A'];
/** 라인별 동 내부 x 오프셋 */
export const LX = [0, 10.5, 18, 25.5];

export interface Dong {
  id: number;
  x: number;
  z: number;
}

export const DONGS: Dong[] = [
  { id: 101, x: -30, z: 40 },
  { id: 102, x: 26, z: 12 },
  { id: 103, x: -8, z: -32 },
];

export interface ViewState {
  dong: number;
  line: number;
  floor: number;
  mode: Mode;
  tod: TodKey;
  spot: number;
  busy: boolean;
  /** 실제 평면으로 들어가 있을 때 (없으면 가상 단지 세대) */
  plan: PlanView | null;
  /** 뒤 배경: 가상 단지 / 실제 단지 근사 풍경 / 풍경 데이터 없음 */
  backdrop: 'demo' | 'site' | 'empty';
  /** 실제 단지의 햇빛 날짜·시각 (가상 단지는 tod만 쓴다) */
  time: SunTime;
}

export interface PlanView {
  id: string;
  name: string;
  /** 화면 제목 (예: 1705동 1202호) */
  label: string;
  maxFloor: number;
  /** 주 창이 바라보는 방위각 (북 = 0°). 자리를 모르면 없음 */
  azimuth?: number;
}

export interface ViewScore {
  /** 전면 수평 개방도 0~1 */
  open: number;
  /** 강 조망 비율 0~1 */
  river: number;
}

export const area = (t: UnitType) => TY[t].W * D;
export const pyeong = (m: number) => (m / 3.3058).toFixed(1);
export const unitNo = (floor: number, line: number) => `${floor}${String(line + 1).padStart(2, '0')}`;
export const riverClass = (r: number) => (r >= 0.6 ? 'full' : r > 0.12 ? 'part' : 'none');
export const riverText = (r: number) => (r >= 0.6 ? '가능' : r > 0.12 ? '일부' : '가림');
