# ROOV

아파트 단지를 3D로 모델링하고, 동·라인·층을 골라 세대 안으로 들어가 창밖 조망·실내 크기·모델하우스식 인테리어를 체험하는 웹사이트. 포트폴리오용 개인 프로젝트.

## 스택

- Vite + React 19 + TypeScript (strict)
- three.js r187 (React Three Fiber 아님. 3D는 명령형 엔진, React는 UI 담당)
- 외부 3D 모델·이미지 없음: 지오메트리와 텍스처를 모두 코드로 생성 (GLB도 Blender 스크립트로 직접 만든 것만 `public/models/`에 둔다. 로더는 `engine/models.ts`, 실패하면 절차적 가구로 대체)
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
  main.tsx, App.tsx        # 화면 전환: 지도(구역 선택) → 3D 단지 (ComplexView는 lazy, three는 별도 청크)
  ComplexView.tsx          # 가상 단지 화면: 엔진 생성/해제, 오버레이(툴팁·페이드·힌트·줌)
  BuildingView.tsx         # 실제 건물(랜드마크 GLB) 화면: BuildingViewer + 패널
  data/regions.ts          # 구역(행정구역)·단지 데이터 타입과 로더. 경계는 public/data/regions/*.geojson
  components/              # React UI. 엔진 상태(ViewState)를 받아 그리고, 조작은 engine 메서드 호출
    RegionMap              # 첫 화면. Leaflet + OSM 타일로 구역 경계를 그리고 고른다
    Panel / ExteriorPanel / InteriorPanel / FloorPlan / Segmented
  engine/                  # React를 모르는 순수 TS
    Engine.ts              # 렌더러·카메라·루프·입력·전환. 공개 API: select, enter, exit, goSpot, changeFloor, setTod, zoom, scores
    BuildingViewer.ts      # 단일 건물 GLB 궤도 뷰어 (크기에 맞춰 카메라·안개·그림자). 공개 API: setTod, setHighlight, zoom
    sky.ts                 # 하늘 셰이더·캔버스 환경맵 (두 엔진 공용)
    config.ts              # 단지 데이터(동 위치, 라인 타입, 치수)와 공용 타입
    exterior.ts            # 단지 외관: 동·발코니 슬래브·도시·나무·차·강·산
    analysis.ts            # 레이캐스트 조망 분석 (전면 개방도, 강 조망)
    timeOfDay.ts           # 낮/노을/밤 조명 프리셋
    textures.ts, canvas.ts # 절차적 캔버스 텍스처
    geometry.ts            # rgeo(라운드 박스) 등 배치 헬퍼
    materials.ts           # 재질 팩토리 (std는 환경맵 세기 일괄 조절용으로 등록됨)
    interior/
      layouts.ts           # 평면 타입별 방·벽·지점·조명·가구 배치 데이터
      furniture.ts         # 벽(문틀·창틀 포함)과 가구 생성 함수
      unit.ts              # 세대 하나를 조립 (buildUnit)
      materials.ts         # 실내 공유 재질 (getMaterials 싱글턴)
```

## 협업: Claude Code(개발자) + Codex(3D 에셋 디자이너)

- Codex는 Blender Python으로 GLB를 만든다: `assets-src/<name>/build.py` → `public/models/<name>.glb`. 규격·경계는 `AGENTS.md`.
- Claude Code는 브리프 작성 → Codex 실행 → 검수 → 엔진 통합을 맡는다. 절차는 `.claude/skills/codex-designer/SKILL.md`.
- Codex 실행은 `scripts/codex.sh` (PATH에 없으면 ChatGPT 앱 번들 CLI 사용). 번들 CLI에는 `mcp-server`가 없어 MCP 대신 `codex exec`로 연결한다.
- Codex가 `src/**`를 고치지 않게 한다. 코드 변경 요청은 Codex 결과 보고의 "개발자에게 요청"으로 받는다.

## 지도·구역 데이터

- 지도: Leaflet(가볍고 래스터 타일+GeoJSON에 충분) + OpenStreetMap 타일. API 키 없음. OSM 타일 정책상 대량 트래픽엔 맞지 않으니 공개 배포 규모가 커지면 타일 제공처(브이월드 등, 키 필요)로 교체
- 경계: OSM relation을 Nominatim으로 받아 단순화한 GeoJSON (ODbL). 파일의 `attribution`은 지도 출처 표기에 자동으로 붙는다. 출처를 바꿀 땐 같은 properties(`RegionProps`) 모양을 맞추면 된다
- 지금은 송파구(11710) 하나. 단지는 `COMPLEXES`의 `kind`로 나뉜다: `estate`(가상 단지 `solmaru`, 기존 Engine) / `building`(실제 건물 GLB, 예: `signiel-seoul`). `location`이 있으면 지도에 점으로 표시된다. 구 → 동 → 단지로 늘릴 때 `level`·`parent`·`complexes`를 쓴다

## 데이터 흐름

- Engine이 뷰 상태의 원본을 가진다. 바뀔 때마다 `onChange(state)`로 React에 알림 → App의 `view` state.
- UI 조작은 항상 `engine.xxx()` 호출. React에서 three 객체를 직접 만지지 않는다.
- 매 프레임 바뀌는 값(평면도 시야 부채꼴, 호버 툴팁)은 리렌더 없이 ref로 DOM을 직접 갱신 (`onLook`, `onHover`).
- 전환 페이드는 엔진이 `fade(on)` 콜백(Promise)으로 요청.

## 좌표·단위 규칙

- 단위 m. 월드 +z = 남쪽. 모든 세대는 남향 (창이 +z).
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
- 장기 방향: 가상 단지 대신 실제 매물로 구성. 지도 API로 실제 단지 위치를, 실제 건물 도면으로 세대를 만들어 "실제 집을 둘러보는" 경험으로 (아직 착수 전)
  - 교체 대상: config.ts의 DONGS·LINES, interior/layouts.ts. 지금 코드를 고칠 때도 이 데이터를 외부 데이터로 바꾸기 쉬운 형태로 유지
  - 착수 전 확인: 위치·주변 건물(카카오·네이버 지도, 브이월드 3D 건물), 세대 정보(공공데이터포털 실거래가·건축물대장). 부동산 포털 매물은 공개 API가 없고 크롤링은 약관 위반, 평면도도 공개 API 없음·저작권 주의
- 번들 분할 (three를 별도 청크로)
