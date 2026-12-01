import * as THREE from 'three';
import { noiseC, tex } from '../canvas';
import { basic, std } from '../materials';
import {
  artCanvas,
  grainCanvas,
  marbleCanvas,
  rugCanvas,
  stripeRugCanvas,
  subwayCanvas,
  tileCanvas,
  tvCanvas,
} from '../textures';

/** 실내 재질은 한 번만 만들어 모든 세대가 공유한다 */
function create() {
  const fabT = tex(noiseC(128, '#e2e2e2', 26, true), 3, 3);
  const linT = tex(noiseC(128, '#eeeeee', 18, true), 4, 4);
  const grT = tex(grainCanvas());
  const tile = tileCanvas(4, '#b8bbbb', 200, 4, 80);
  return {
    wall: std(0xf3f1ec, 0.92),
    base: std(0xfbfbfa, 0.5),
    ceil: std(0xfbfbf9, 1, { emissive: 0xffffff, emissiveIntensity: 0.12 }),
    oak: std(0xc9a77f, 0.55, { map: grT }),
    walnut: std(0x7a5538, 0.5, { map: grT }),
    dark: std(0x2a2c30, 0.5),
    black: std(0x17181a, 0.32),
    metal: std(0xd0d3d6, 0.28, { metalness: 0.85 }),
    brass: std(0xc9a26a, 0.3, { metalness: 0.9 }),
    fab: std(0x8f969c, 0.95, { map: fabT }),
    fab2: std(0xe0d6c7, 0.95, { map: fabT }),
    fabB: std(0x5f7488, 0.95, { map: fabT }),
    fabG: std(0x8a8a5c, 0.95, { map: fabT }),
    fabS: std(0xc8c3bb, 0.95, { map: fabT }),
    knit: std(0xc9b79c, 1, { map: fabT }),
    marble: std(0xffffff, 0.22, { map: tex(marbleCanvas()) }),
    white: std(0xf5f5f3, 0.5),
    gloss: std(0xf6f6f4, 0.25),
    ceramic: std(0xf1f0ee, 0.12),
    greige: std(0xd9d2c7, 0.5),
    leaf: std(0x46703e, 0.6, { side: THREE.DoubleSide }),
    leaf2: std(0x5c8a4d, 0.6, { side: THREE.DoubleSide }),
    pot: std(0xd9d0c4, 0.85),
    potD: std(0x3d3b39, 0.7),
    soil: std(0x3b2f26, 1),
    water: std(0xbfd6e2, 0.05),
    tile: std(0xffffff, 0.3, { map: tex(tile, 6, 6) }),
    wallTile: std(0xffffff, 0.25, { map: tex(tile, 3, 4) }),
    bigTile: std(0xffffff, 0.35, { map: tex(tileCanvas(2, '#9fa0a0', 30, 6, 62), 2, 2) }),
    sub: std(0xffffff, 0.25, { map: tex(subwayCanvas(), 4, 1) }),
    stone: std(0x37383b, 0.3),
    rug: std(0xffffff, 1, { map: tex(rugCanvas()) }),
    rug2: std(0xffffff, 1, { map: tex(stripeRugCanvas(), 2, 2) }),
    bed: std(0xf6f4f0, 0.9, { map: linT }),
    duvet: std(0xf2efe9, 0.95, { map: linT }),
    duvetB: std(0xa9b8c4, 0.95, { map: linT }),
    glass: std(0xffffff, 0.04, { transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 2 }),
    mirror: std(0xaab3b9, 0.08, { metalness: 1 }),
    shade: basic(0xfff1d8),
    led: basic(0xffffff),
    screen: new THREE.MeshBasicMaterial({ map: tex(tvCanvas()) }),
    frame: std(0x3b3e43, 0.45, { metalness: 0.3 }),
    door: std(0xece7df, 0.55),
    entryDoor: std(0x4a4d52, 0.4, { metalness: 0.4 }),
    curtain: std(0xe9e3d8, 1, { map: fabT, side: THREE.DoubleSide }),
    pelmet: std(0x8f8b85, 1),
    art: [
      ['#ece6dc', '#c96f4a', '#3e5a6e', '#d7b56d'],
      ['#f1efe9', '#6f8b7a', '#e2c9a6', '#2f3a40'],
      ['#e4e1da', '#b9584a', '#e8c88b', '#1f2a33'],
    ].map((p) => std(0xffffff, 0.8, { map: tex(artCanvas(p)) })),
  };
}

export type InteriorMaterials = ReturnType<typeof create>;
let cache: InteriorMaterials | null = null;
export const getMaterials = () => (cache ??= create());
