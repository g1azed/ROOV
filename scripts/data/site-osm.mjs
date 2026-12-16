#!/usr/bin/env node
// 단지 동 윤곽·층수를 OpenStreetMap에서 받아 근사 배치 매스용 JSON으로 만든다 (docs/mvp-plan.md 9장 Q2).
// 사용: node scripts/data/site-osm.mjs <complexId>
// 입력: data/complexes.json의 osmSiteWay (단지 경계 way id)
// 출력: asset-pipeline/private/<id>/site/site-mass.json (gitignore. 출처·이용 조건 확인 후 공개 위치로 옮긴다)
// 데이터 © OpenStreetMap contributors (ODbL). 화면에 출처를 표시해야 한다.
// 좌표: 단지 경계 중심이 원점, 단위 m, x = 동쪽, z = 남쪽 (CLAUDE.md 좌표 규칙).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../..', import.meta.url).pathname;
const id = process.argv[2];
const c = JSON.parse(readFileSync(join(ROOT, 'data/complexes.json'), 'utf8'))[id];
if (!c?.osmSiteWay) throw new Error(`data/complexes.json의 '${id}'에 osmSiteWay가 없습니다`);

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const query = `[out:json][timeout:50];way(${c.osmSiteWay})->.site;.site out geom;.site map_to_area->.a;way["building"](area.a);out tags geom;`;
const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'User-Agent': 'roov-dev', 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ data: query }),
});
if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
const { elements } = await res.json();
const site = elements.find((e) => e.id === c.osmSiteWay);
const blds = elements.filter((e) => e.id !== c.osmSiteWay && e.tags?.building);

// 위경도 → 로컬 m (단지 규모에선 등장방형 근사로 충분)
const lat0 = site.geometry.reduce((s, p) => s + p.lat, 0) / site.geometry.length;
const lon0 = site.geometry.reduce((s, p) => s + p.lon, 0) / site.geometry.length;
const R = 6378137;
const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180);
const kz = (Math.PI / 180) * R;
const r2 = (v) => Math.round(v * 100) / 100;
const toLocal = (g) => {
  const pts = g.map((p) => [r2((p.lon - lon0) * kx), r2(-(p.lat - lat0) * kz)]);
  // 닫는 점 제거
  const [a, b] = [pts[0], pts.at(-1)];
  if (a[0] === b[0] && a[1] === b[1]) pts.pop();
  return pts;
};

const buildings = blds
  .map((e) => ({
    dong: /^\d+$/.test(e.tags.name ?? '') ? e.tags.name : null,
    kind: e.tags.building,
    floors: Number(e.tags['building:levels'] ?? 0) || null,
    polygon: toLocal(e.geometry),
    osmId: e.id,
  }))
  .sort((a, b) => (a.dong ?? '9999').localeCompare(b.dong ?? '9999') || (b.floors ?? 0) - (a.floors ?? 0));

const out = {
  version: 1,
  id,
  source: 'OpenStreetMap (Overpass API)',
  attribution: '© OpenStreetMap contributors',
  license: 'ODbL 1.0',
  collectedAt: new Date().toISOString().slice(0, 10),
  origin: { lat: r2(lat0 * 1e5) / 1e5, lon: r2(lon0 * 1e5) / 1e5 },
  units: 'm',
  axes: 'x = 동쪽, z = 남쪽, 원점 = 단지 경계 꼭짓점 평균',
  site: toLocal(site.geometry),
  buildings,
};
const dir = join(ROOT, 'asset-pipeline/private', id, 'site');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'site-mass.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${buildings.length}개 건물 (동 번호 있는 것 ${buildings.filter((b) => b.dong).length}개) → ${join(dir, 'site-mass.json')}`);
