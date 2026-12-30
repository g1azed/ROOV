#!/usr/bin/env node
// 수집한 호 목록(data/raw/<id>/units.json)을 웹이 읽는 공개 데이터로 내보낸다.
// 사용: node scripts/data/export-complex.mjs <complexId>   (먼저 units-by-type.mjs로 수집)
// 출력: public/data/complexes/<id>.json
// 공개 데이터(건축물대장)와 공고의 타입명·세대수만 담는다. 평면도에서 나온 값은 넣지 않는다
// (예외: 라인별 좌우 반전 여부 mirror. 도면이나 치수는 담지 않는다).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const id = process.argv[2];
const c = JSON.parse(readFileSync(join(ROOT, 'data/complexes.json'), 'utf8'))[id];
if (!c) throw new Error(`data/complexes.json에 '${id}'가 없습니다`);
const units = JSON.parse(readFileSync(join(ROOT, 'data/raw', id, 'units.json'), 'utf8'));

const key = (a) => String(Number(a));
const names = c.typeNames ?? {};
const typeList = [...new Set(units.map((u) => u.area))].sort((a, b) => a - b);
const types = typeList.map((area) => ({
  name: names[key(area)] ?? `${area}㎡`,
  area,
  units: units.filter((u) => u.area === area).length,
}));
const missing = typeList.filter((a) => !names[key(a)]);
if (missing.length) console.warn(`타입명이 없는 면적: ${missing.join(', ')}`);

const dongMap = new Map();
for (const u of units) {
  const d = dongMap.get(u.dong) ?? [];
  d.push([u.ho, u.floor, typeList.indexOf(u.area)]);
  dongMap.set(u.dong, d);
}
// 타입별 반전 라인 → 동별 { 타입: 라인[] }
const mirrorOf = (dong) => {
  const m = Object.entries(c.mirrorLines ?? {}).filter(([, d]) => d[dong]).map(([type, d]) => [type, d[dong]]);
  return m.length ? { mirror: Object.fromEntries(m) } : {};
};
const dongs = [...dongMap].map(([dong, us]) => ({
  id: dong,
  lines: [...new Set(us.map((u) => u[0].slice(-2)))].sort(),
  maxFloor: Math.max(...us.map((u) => u[1])),
  ...mirrorOf(dong),
  units: us,
}));

const out = {
  version: 1,
  id,
  name: c.displayName ?? c.name,
  aka: c.aka,
  region: c.region,
  address: c.address,
  households: units.length,
  moveIn: c.moveIn,
  builder: c.builder,
  types,
  mvpTypes: (c.mvpTypes ?? []).map((t) => t.planName),
  dongs,
  sources: [
    { label: '국토교통부 건축HUB 건축물대장 전유부', note: '동·호·층·전용면적' },
    { label: 'SH 위례지구 A1-5BL 입주자모집공고(2020-11-19)', note: '타입명·입주 시기·시공사' },
  ],
  collectedAt: new Date().toISOString().slice(0, 10),
};
const dir = join(ROOT, 'public/data/complexes');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${id}.json`), JSON.stringify(out));
console.log(`${out.name}: 동 ${dongs.length}개, 호 ${units.length}개, 타입 ${types.length}개 → public/data/complexes/${id}.json`);
