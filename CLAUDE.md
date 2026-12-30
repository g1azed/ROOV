# ROOV

아파트 단지를 3D로 모델링하고, 동·라인·층을 골라 세대 안으로 들어가 창밖 조망·실내 크기·모델하우스식 인테리어를 체험하는 웹사이트.
지금 코드는 가상 단지로 동작하고, MVP는 실제 단지(위례 A1-5블록)의 **가상 임장**으로 옮겨 가는 중이다 (아래 MVP 계획). 상업적 이용 없음.

## MVP 계획

@docs/mvp-plan.md

## 스택

- Vite + React 19 + TypeScript (strict)
- three.js r187 (React Three Fiber 아님. 3D는 명령형 엔진, React는 UI 담당)
- 지오메트리·텍스처는 코드(절차적)나 Blender 스크립트로 만드는 것이 기본. 외부 에셋은 CC0 등 웹 배포 허용 라이선스만, 출처는 `asset-pipeline/LICENSES.md`. GLB는 `public/models/`에 두고 `manifest.json`에 등록, 로더는 `engine/models.ts`(실패하면 절차적 가구로 대체)
- 실데이터(공공 API) 수집: `scripts/data/units-by-type.mjs`(건축물대장 → `data/raw/`) → `export-complex.mjs`(→ `public/data/complexes/<id>.json`) (Node 22 내장 fetch, 키는 `.env`). 주변 건물·도로·지형은 `site-context.mjs <id>`(브이월드·OSM·지형 타일 → `asset-pipeline/private/<id>/site/`, 개발 서버 전용). 백엔드·DB 형태는 **1단계 시작 전에 결정** (후보: 정적 JSON 일 배치 / 서버리스 / DB)
- **저장소는 GitHub 공개.** 커밋 = 배포로 본다. 원본 평면도와 평면도 기반 산출물은 gitignore된 `asset-pipeline/input/`, `asset-pipeline/private/`에만
- Node 22 필요 (package.json `volta` 필드로 22.23.2 고정). Vite 8·rolldown이 Node ^20.19 / >=22.12를 요구하고, 그보다 낮으면 npm이 rolldown 네이티브 바이너리(선택적 의존성)를 건너뛰어 빌드가 깨진다

## 명령어

```bash
npm install
npm run dev        # 개발 서버
npm run typecheck  # tsc --noEmit
npm run build      # 타입체크 + 프로덕션 빌드
```

## 구조

```
src/
  main.tsx, App.tsx        # 엔진 생성/해제, 오버레이(툴팁·페이드·힌트·줌)
  data/complexes.ts        # 단지 목록(실제·데모)과 실제 단지 데이터 로더 (public/data/complexes/<id>.json)
  components/              # React UI. 엔진 상태(ViewState)를 받아 그리고, 조작은 engine 메서드 호출
    Panel(단지 선택) / RealComplexPanel(실제 단지 동·호) / PlanInteriorPanel·PlanFloorPlan(실제 평면 실내) / SunPanel(날짜·시각) / ExteriorPanel / InteriorPanel / FloorPlan / Segmented
  engine/                  # React를 모르는 순수 TS
    Engine.ts              # 렌더러·카메라·루프·입력·전환. 공개 API: select, enter, exit, goSpot, changeFloor, setTod, zoom, scores
    config.ts              # 단지 데이터(동 위치, 라인 타입, 치수)와 공용 타입
    exterior.ts            # 단지 외관: 동·발코니 슬래브·도시·나무·차·강·산
    analysis.ts            # 레이캐스트 조망 분석 (전면 개방도, 강 조망)
    surroundings.ts        # 실제 단지·주변 근사 풍경 (site-context.json). 세대 자리·방위도 여기서
    solar.ts               # 위도·경도·시각 → 태양 방위각·고도
    timeOfDay.ts           # 낮/노을/밤 조명 프리셋 (실제 단지는 solar 시각으로 태양 위치 계산)
    textures.ts, canvas.ts # 절차적 캔버스 텍스처
    geometry.ts            # rgeo(라운드 박스) 등 배치 헬퍼
    materials.ts           # 재질 팩토리 (std는 환경맵 세기 일괄 조절용으로 등록됨)
    interior/
      layouts.ts           # 평면 타입별 방·벽·지점·조명·가구 배치 데이터
      furniture.ts         # 벽(문틀·창틀 포함)과 가구 생성 함수
      unit.ts              # 세대 하나를 조립 (buildUnit)
      plan.ts              # 평면 JSON(asset-spec 6장) → 빈 세대 (buildPlanUnit, planSpots). 실제 평면은 개발 서버에서만 로드 (DEV_PLANS)
      materials.ts         # 실내 공유 재질 (getMaterials 싱글턴)
```

## 협업: Claude Code(개발자) + Codex(3D 에셋 디자이너)

- Codex는 Blender Python으로 GLB를 만든다: `assets-src/<name>/build.py` → `public/models/{props,units,site}/<name>.glb`. 에셋 규격은 `asset-spec.md`(공통 계약, 변경은 사용자 승인 후), 역할 경계·파이프라인은 `AGENTS.md`.
- Claude Code는 브리프 작성 → Codex 실행 → 검수 → 엔진 통합을 맡는다. 절차는 `.claude/skills/codex-designer/SKILL.md`.
- Codex 실행은 `scripts/codex.sh` (PATH에 없으면 ChatGPT 앱 번들 CLI 사용). 번들 CLI에는 `mcp-server`가 없어 MCP 대신 `codex exec`로 연결한다.
- Codex가 `src/**`를 고치지 않게 한다. 코드 변경 요청은 Codex 결과 보고의 "개발자에게 요청"으로 받는다.

## 브랜치 규칙 (디자인 작업)

- `design/combine`은 디자인 커밋을 모아 두는 상시 브랜치다. main에 머지한 뒤에도 로컬·원격 모두 **삭제하지 않는다**.
- 디자인 관련 작업은 매번 이 순서로 한다: 최신 `main`에서 작업 브랜치 생성 → `design/combine`에 머지 → `design/combine`을 `main`에 머지.
- 디자인 커밋이 두 브랜치에 같은 커밋으로 남도록 스쿼시·리베이스 없이 일반 머지로 합친다.

## 데이터 흐름

- Engine이 뷰 상태의 원본을 가진다. 바뀔 때마다 `onChange(state)`로 React에 알림 → App의 `view` state.
- UI 조작은 항상 `engine.xxx()` 호출. React에서 three 객체를 직접 만지지 않는다.
- 매 프레임 바뀌는 값(평면도 시야 부채꼴, 호버 툴팁)은 리렌더 없이 ref로 DOM을 직접 갱신 (`onLook`, `onHover`).
- 전환 페이드는 엔진이 `fade(on)` 콜백(Promise)으로 요청.

## 좌표·단위 규칙

- 단위 m. 월드 +z = 남쪽. 가상 단지의 세대는 모두 남향 (창이 +z). 실제 단지는 세대 로컬에선 주 창 = +z로 두고 동 방위각만큼 돌려 배치 (`asset-spec.md` 1장)
- 세대 로컬 좌표: 원점 = 세대 북서쪽 바닥 모서리, x = 동쪽, z = 남쪽, z = D(8.4)가 남측 창.
- 가구 함수는 앞면이 +z를 보도록 만들고 `grp(parent, x, z, rotY)`로 회전·배치. 회전 +π/2 → 앞면이 +x.
- 벽은 선 중심 기준 두께 0.12 → 벽 안쪽 면은 중심선에서 0.06. 외벽은 0.06 안쪽에 놓여 안쪽 면이 0.12. 벽에 붙는 가구는 이만큼 띄울 것.
- `box/rb/cyl`의 y는 바닥 높이, x/z는 중심.

## 렌더링 메모

- three r155+ 물리 기반 조명 단위. 조명 세기는 `timeOfDay.ts`에서 조절.
- ColorManagement 기본값 사용: hex 색은 sRGB로 적으면 자동 변환. 캔버스 텍스처는 `tex()`에서 SRGBColorSpace 지정.
- 환경맵은 PMREM 대신 캔버스 그라디언트 CubeTexture (일부 GPU/헤드리스에서 PMREM이 검게 나오는 문제 회피).
- 그림자: 실내에선 그림자 카메라를 세대 주변 ±9m로 좁히고, 자기 동 박스는 castShadow를 끈다 (`updateSun`).
- 하늘 셰이더는 `tonemapping_fragment` / `colorspace_fragment`를 포함해야 안개색과 맞는다.
- 시드 난수(`util.rnd`)로 단지·가구 배치가 항상 같게 생성됨. 생성 순서를 바꾸면 결과도 바뀐다.

## 할 일 후보

- 실제 GLB 가구 모델/텍스처 도입 (public/에 두고 GLTFLoader)
- 저사양 기기 그림자 품질 자동 조절, 모바일 터치 핀치 줌
- 낮 실내가 약간 푸르게 보임 → 환경맵 지면색/hemi 색 보정
- 실제 단지로 전환 (`docs/mvp-plan.md`로 착수)
  - 교체 대상: config.ts의 DONGS·LINES, interior/layouts.ts. 지금 코드를 고칠 때도 이 데이터를 외부 데이터로 바꾸기 쉬운 형태로 유지
  - 착수 전 확인: 위치·주변 건물(카카오·네이버 지도, 브이월드 3D 건물), 세대 정보(공공데이터포털 실거래가·건축물대장). 부동산 포털 매물은 공개 API가 없고 크롤링은 약관 위반, 평면도도 공개 API 없음·저작권 주의
- 번들 분할 (three를 별도 청크로)
- MeshoptDecoder·KTX2Loader 붙이기 (manifest 로딩과 소파 `props/` 이동은 완료). 세대 GLB 라이트맵(UV2) 적용
