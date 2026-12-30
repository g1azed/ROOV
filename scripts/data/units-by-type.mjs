#!/usr/bin/env node
// 건축물대장 전유공용면적(건축HUB)으로 단지의 전체 호 목록을 받아 전용면적별 세대수를 집계한다.
// MVP 0단계: 호 → 타입 매핑의 기준 데이터. 결과는 사람이 검수한 뒤 타입을 확정한다 (docs/mvp-plan.md 3장 원칙 2).
//
// 사용: node scripts/data/units-by-type.mjs <complexId> [--all]
//   기본은 주용도 '아파트'만 센다 (상가동 근린생활시설 제외). --all이면 전유부 전체.
//   complexId는 data/complexes.json의 키. 서비스키는 .env의 DATA_GO_KR_KEY (data.go.kr 일반 인증키, Decoding 값).
// 출력: data/raw/<complexId>/expos.json (원본 응답 행), data/raw/<complexId>/units.json (호 목록),
//       표준출력에 타입(전용면적)별 세대수.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ENDPOINT = 'https://apis.data.go.kr/1613000/BldRgstHubService/getBrExposPubuseAreaInfo';
const PAGE = 100;

function loadEnv() {
  const p = join(ROOT, '.env');
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

// 건축HUB는 가끔 503(시간 초과)이나 본문이 빈 200을 준다. 이런 일시 오류만 잠깐 쉬고 다시 시도한다.
async function fetchRetry(url, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      if ((res.status < 500 && text.trim()) || i >= tries) return { res, text };
    } catch (e) {
      if (i >= tries) throw e;
    }
    await new Promise((r) => setTimeout(r, 1000 * i));
  }
}

async function fetchPage(key, c, pageNo) {
  const q = new URLSearchParams({
    serviceKey: key,
    sigunguCd: c.sigunguCd,
    bjdongCd: c.bjdongCd,
    platGbCd: c.platGbCd ?? '0',
    bun: c.bun.padStart(4, '0'),
    ji: (c.ji ?? '0').padStart(4, '0'),
    numOfRows: String(PAGE),
    pageNo: String(pageNo),
    _type: 'json',
  });
  const { res, text } = await fetchRetry(`${ENDPOINT}?${q}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  let body;
  try {
    body = JSON.parse(text).response;
  } catch {
    throw new Error(`JSON이 아닌 응답 (서비스키·엔드포인트 확인): ${text.slice(0, 300)}`);
  }
  if (body?.header?.resultCode !== '00') throw new Error(`API 오류 ${body?.header?.resultCode}: ${body?.header?.resultMsg}`);
  const items = body.body?.items?.item ?? [];
  return { items: Array.isArray(items) ? items : [items], total: Number(body.body?.totalCount ?? 0) };
}

async function main() {
  loadEnv();
  const id = process.argv[2];
  const all = process.argv.includes('--all');
  const complexes = JSON.parse(readFileSync(join(ROOT, 'data/complexes.json'), 'utf8'));
  const c = complexes[id];
  if (!c) throw new Error(`data/complexes.json에 '${id}'가 없습니다. 있는 것: ${Object.keys(complexes).join(', ')}`);
  if (!c.bun) throw new Error(`'${id}'의 지번(bun/ji)이 비어 있습니다. 입주자모집공고 또는 건축물대장에서 확인해 채워 주세요.`);
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) throw new Error('.env에 DATA_GO_KR_KEY가 없습니다 (.env.example 참고).');

  const rows = [];
  for (let page = 1; ; page++) {
    const { items, total } = await fetchPage(key, c, page);
    rows.push(...items);
    process.stderr.write(`\r${rows.length}/${total}행`);
    if (rows.length >= total || items.length === 0) break;
  }
  process.stderr.write('\n');

  // 전유(exposPubuseGbCd=1)만. 한 호에 전유 행이 여러 개면 면적을 더한다.
  const units = new Map();
  for (const r of rows) {
    if (String(r.exposPubuseGbCd) !== '1') continue;
    if (!all && r.mainPurpsCdNm !== '아파트') continue;
    const k = `${r.dongNm}|${r.hoNm}`;
    const u = units.get(k) ?? { dong: String(r.dongNm ?? '').trim(), ho: String(r.hoNm ?? '').trim(), floor: String(r.flrGbCd) === '10' ? -Number(r.flrNo) : Number(r.flrNo), area: 0, purpose: r.mainPurpsCdNm };
    u.area += Number(r.area);
    units.set(k, u);
  }
  const list = [...units.values()]
    .map((u) => ({ ...u, area: Math.round(u.area * 100) / 100 }))
    .sort((a, b) => a.dong.localeCompare(b.dong, 'ko', { numeric: true }) || a.ho.localeCompare(b.ho, 'ko', { numeric: true }));

  const outDir = join(ROOT, 'data/raw', id);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'expos.json'), JSON.stringify(rows, null, 2));
  writeFileSync(join(outDir, 'units.json'), JSON.stringify(list, null, 2));

  // 전용면적(소수 둘째 자리) 단위로 집계. 같은 공급 타입도 면적이 미세하게 다를 수 있어 사람이 묶는다.
  const byArea = new Map();
  for (const u of list) byArea.set(u.area, (byArea.get(u.area) ?? 0) + 1);
  const dongs = new Set(list.map((u) => u.dong));
  console.log(`\n대장 건물명: ${rows[0]?.bldNm ?? '?'} (${rows[0]?.newPlatPlc ?? ''})`);
  console.log(`${c.name}${all ? '' : ' [아파트만]'}: 동 ${dongs.size}개, 호 ${list.length}개 (기대 ${c.expectedUnits ?? '?'})`);
  console.log('전용면적(㎡)\t세대수\t비율');
  for (const [area, n] of [...byArea].sort((a, b) => a[0] - b[0])) {
    console.log(`${area.toFixed(2)}\t\t${n}\t${((n / list.length) * 100).toFixed(1)}%`);
  }
  console.log(`\n저장: ${outDir}/units.json`);
}

main().catch((e) => {
  console.error(`\n실패: ${e.message}`);
  process.exit(1);
});
