import * as THREE from 'three';
import { rnd } from './util';

export function cvs(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function tex(c: HTMLCanvasElement, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 노이즈 캔버스 (패브릭·잔디 등 재질 결) */
export function noiseC(size: number, base: string, amt: number, lines = false) {
  const [c, x] = cvs(size, size);
  x.fillStyle = base;
  x.fillRect(0, 0, size, size);
  const d = x.getImageData(0, 0, size, size);
  for (let i = 0; i < d.data.length; i += 4) {
    const n = (rnd() - 0.5) * amt + (lines ? Math.sin(((i / 4) % size) * 1.7) * amt * 0.25 : 0);
    d.data[i] += n;
    d.data[i + 1] += n;
    d.data[i + 2] += n;
  }
  x.putImageData(d, 0, 0);
  return c;
}
