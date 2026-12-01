// 절차적 캔버스 텍스처 모음 (외부 이미지 없이 생성)
import { BW, FL, LINES, LX, TY } from './config';
import { cvs, noiseC, tex } from './canvas';
import { PI, rnd } from './util';

/* ---------- 외관 ---------- */

/** 남측 입면: 층·라인별 창. lit=true면 야간 조명용 emissive 맵 */
export function facadeTex(lit: boolean) {
  const [c, x] = cvs(512, FL * 64);
  const s = 512 / BW;
  x.fillStyle = lit ? '#000' : '#efece6';
  x.fillRect(0, 0, 512, c.height);
  for (let f = 0; f < FL; f++) {
    const y0 = c.height - (f + 1) * 64;
    if (!lit) {
      x.fillStyle = '#d8d3ca';
      x.fillRect(0, y0 + 58, 512, 6);
    }
    LINES.forEach((t, u) => {
      const ux = LX[u] * s;
      TY[t].south.forEach(([a, b]) => {
        const wx = ux + a * s;
        const ww = (b - a) * s;
        const n = Math.round((b - a) / 1.4);
        if (lit) {
          if (rnd() < 0.45) {
            x.fillStyle = ['#ffd49a', '#ffe4b8', '#fff1d8'][(rnd() * 3) | 0];
            x.fillRect(wx, y0 + 13, ww, 44);
          }
          return;
        }
        const g = x.createLinearGradient(0, y0 + 13, 0, y0 + 57);
        g.addColorStop(0, '#a4b9cb');
        g.addColorStop(0.5, '#6f8496');
        g.addColorStop(1, '#46596a');
        x.fillStyle = g;
        x.fillRect(wx, y0 + 13, ww, 44);
        if (rnd() < 0.5) {
          x.fillStyle = 'rgba(240,236,228,.75)';
          x.fillRect(wx, y0 + 13, ww * 0.14, 44);
          x.fillRect(wx + ww * 0.86, y0 + 13, ww * 0.14, 44);
        }
        x.fillStyle = '#3d4247';
        for (let m = 0; m <= n; m++) x.fillRect(Math.min(wx + (ww * m) / n - 1, wx + ww - 2), y0 + 13, 2, 44);
        x.fillRect(wx, y0 + 13, ww, 2);
        x.fillStyle = 'rgba(60,66,72,.8)';
        x.fillRect(wx, y0 + 44, ww, 1.5);
      });
      if (!lit) {
        x.fillStyle = '#d0cbc1';
        x.fillRect(ux, y0, 2, 64);
      }
    });
  }
  if (!lit) {
    x.fillStyle = '#b9b2a6';
    x.fillRect(0, c.height - 64, 512, 64);
    x.fillStyle = '#8f877b';
    for (let i = 0; i < 12; i++) x.fillRect(i * 44 + 6, c.height - 58, 32, 52);
  }
  return tex(c);
}

/** 북측(복도) 입면 */
export function backTex(lit: boolean) {
  const [c, x] = cvs(256, FL * 32);
  x.fillStyle = lit ? '#000' : '#e4e0d8';
  x.fillRect(0, 0, 256, c.height);
  for (let f = 0; f < FL; f++) {
    const y0 = c.height - (f + 1) * 32;
    for (let i = 0; i < 10; i++) {
      const wx = 8 + i * 25;
      if (lit) {
        if (rnd() < 0.3) {
          x.fillStyle = '#ffe2b0';
          x.fillRect(wx, y0 + 9, 13, 13);
        }
      } else {
        x.fillStyle = '#64788a';
        x.fillRect(wx, y0 + 9, 13, 13);
      }
    }
    if (!lit) {
      x.fillStyle = '#cfcac0';
      x.fillRect(0, y0 + 29, 256, 3);
    }
  }
  return tex(c);
}

/** 주변 도시 건물 */
export function cityTex(lit: boolean) {
  const [c, x] = cvs(64, 128);
  x.fillStyle = lit ? '#000' : '#dcd9d3';
  x.fillRect(0, 0, 64, 128);
  for (let r = 0; r < 8; r++)
    for (let k = 0; k < 4; k++) {
      if (lit) {
        if (rnd() < 0.35) {
          x.fillStyle = '#ffdca6';
          x.fillRect(4 + k * 15, 4 + r * 16, 10, 9);
        }
      } else {
        x.fillStyle = '#71828f';
        x.fillRect(4 + k * 15, 4 + r * 16, 10, 9);
      }
    }
  return tex(c, 2, 4);
}

export const lawnCanvas = () => noiseC(256, '#7f9a63', 38);

export function paverCanvas() {
  const [c, x] = cvs(256, 256);
  x.fillStyle = '#b8b1a5';
  x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++)
    for (let k = 0; k < 4; k++) {
      x.fillStyle = `hsl(35,${8 + rnd() * 6}%,${74 + rnd() * 8}%)`;
      x.fillRect(k * 64 + (r % 2) * 32 + 1, r * 32 + 1, 62, 30);
    }
  return c;
}

/** 동 번호 라벨 */
export function labelCanvas(text: string) {
  const [c, x] = cvs(256, 128);
  x.font = '700 76px "IBM Plex Sans KR",sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineWidth = 10;
  x.strokeStyle = 'rgba(20,24,30,.55)';
  x.strokeText(text, 128, 66);
  x.fillStyle = '#fff';
  x.fillText(text, 128, 66);
  return c;
}

/* ---------- 실내 ---------- */

export function floorCanvas() {
  const [c, x] = cvs(512, 512);
  const rh = 42;
  for (let r = 0; r * rh < 512; r++) {
    let px = -rnd() * 200;
    while (px < 512) {
      const L = 150 + rnd() * 170;
      const l = 48 + rnd() * 9;
      x.fillStyle = `hsl(${28 + rnd() * 5},${30 + rnd() * 10}%,${l}%)`;
      x.fillRect(px, r * rh, L, rh);
      for (let g = 0; g < 9; g++) {
        x.strokeStyle = `rgba(${rnd() < 0.5 ? '90,55,25' : '255,235,210'},${0.05 + rnd() * 0.07})`;
        x.lineWidth = 0.6 + rnd() * 1.2;
        const y = r * rh + 3 + rnd() * (rh - 6);
        x.beginPath();
        x.moveTo(px, y);
        x.bezierCurveTo(px + L * 0.3, y + (rnd() - 0.5) * 6, px + L * 0.7, y + (rnd() - 0.5) * 6, px + L, y + (rnd() - 0.5) * 3);
        x.stroke();
      }
      x.fillStyle = 'rgba(50,30,15,.35)';
      x.fillRect(px, r * rh, 1.2, rh);
      px += L;
    }
    x.fillStyle = 'rgba(50,30,15,.3)';
    x.fillRect(0, r * rh, 512, 1.2);
  }
  return c;
}

export function grainCanvas() {
  const [c, x] = cvs(256, 256);
  x.fillStyle = '#e9e2d8';
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    x.strokeStyle = `rgba(120,90,60,${0.06 + rnd() * 0.1})`;
    x.lineWidth = 0.5 + rnd() * 1.5;
    const y = rnd() * 256;
    x.beginPath();
    x.moveTo(0, y);
    x.bezierCurveTo(85, y + (rnd() - 0.5) * 14, 170, y + (rnd() - 0.5) * 14, 256, y);
    x.stroke();
  }
  return c;
}

export function marbleCanvas() {
  const [c, x] = cvs(512, 512);
  x.fillStyle = '#f3f2ef';
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26; i++) {
    x.strokeStyle = `rgba(120,120,125,${0.08 + rnd() * 0.18})`;
    x.lineWidth = 0.5 + rnd() * 2.5;
    let px = rnd() * 512;
    let py = rnd() * 512;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 6; k++) {
      px += (rnd() - 0.3) * 120;
      py += (rnd() - 0.5) * 90;
      x.quadraticCurveTo(px - 30, py + 20, px, py);
    }
    x.stroke();
  }
  return c;
}

export function subwayCanvas() {
  const [c, x] = cvs(256, 256);
  x.fillStyle = '#c9c6c0';
  x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++)
    for (let k = -1; k < 4; k++) {
      const o = r % 2 ? 32 : 0;
      x.fillStyle = `hsl(40,10%,${93 + rnd() * 4}%)`;
      x.fillRect(k * 64 + o + 2, r * 32 + 2, 60, 28);
    }
  return c;
}

export function tileCanvas(tiles: number, grout: string, hue: number, sat: number, light: number) {
  const [c, x] = cvs(256, 256);
  const s = 256 / tiles;
  x.fillStyle = grout;
  x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < tiles; r++)
    for (let k = 0; k < tiles; k++) {
      x.fillStyle = `hsl(${hue},${sat}%,${light + rnd() * 6}%)`;
      x.fillRect(k * s + 1.5, r * s + 1.5, s - 3, s - 3);
    }
  return c;
}

export function rugCanvas() {
  const [c, x] = cvs(512, 512);
  x.fillStyle = '#e6ddcf';
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = '#b9a98f';
  x.lineWidth = 10;
  x.strokeRect(26, 26, 460, 460);
  x.lineWidth = 3;
  x.strokeRect(48, 48, 416, 416);
  x.strokeStyle = 'rgba(150,130,100,.35)';
  x.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    x.beginPath();
    x.arc(256, 256, 30 + i * 24, 0, PI * 2);
    x.stroke();
  }
  return c;
}

export function stripeRugCanvas() {
  const [c, x] = cvs(256, 256);
  x.fillStyle = '#8e9aa4';
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 16) {
    x.fillStyle = `rgba(255,255,255,${i % 32 ? 0.06 : 0.12})`;
    x.fillRect(i, 0, 8, 256);
  }
  return c;
}

/** TV 화면 (모델하우스 디스플레이처럼 풍경 이미지) */
export function tvCanvas() {
  const [c, x] = cvs(512, 288);
  const g = x.createLinearGradient(0, 0, 0, 288);
  g.addColorStop(0, '#1d3a63');
  g.addColorStop(0.55, '#e99a6a');
  g.addColorStop(0.56, '#2a4f72');
  g.addColorStop(1, '#0f2238');
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 288);
  x.fillStyle = '#ffd9a0';
  x.beginPath();
  x.arc(330, 160, 26, 0, PI * 2);
  x.fill();
  x.fillStyle = 'rgba(255,210,160,.4)';
  for (let i = 0; i < 10; i++) x.fillRect(300 + (rnd() - 0.5) * 40, 170 + i * 10, 60 - i * 4, 2);
  return c;
}

/** 추상화 액자 그림 */
export function artCanvas(pal: string[]) {
  const [c, x] = cvs(256, 320);
  x.fillStyle = pal[0];
  x.fillRect(0, 0, 256, 320);
  for (let i = 0; i < 5; i++) {
    x.fillStyle = pal[1 + (i % 3)];
    x.globalAlpha = 0.85;
    x.beginPath();
    x.ellipse(40 + rnd() * 176, 40 + rnd() * 240, 30 + rnd() * 70, 20 + rnd() * 60, rnd() * PI, 0, PI * 2);
    x.fill();
  }
  x.globalAlpha = 1;
  x.strokeStyle = pal[3];
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(20, 260);
  x.bezierCurveTo(90, 120, 170, 300, 236, 90);
  x.stroke();
  return c;
}
