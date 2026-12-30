# ROOV 3D 에셋 스펙 (Claude Code ↔ Codex 공통 계약)

이 문서는 두 에이전트가 모두 따르는 에셋 규격의 원본이다. 변경은 사용자 승인 후에만 한다.
역할 경계·제작 파이프라인·결과 보고 형식은 `AGENTS.md`, 엔진 전반은 `CLAUDE.md`.

## 1. 좌표·단위

- 단위: **미터(m)**, 1 unit = 1 m. 실제 치수대로.
- 축: **Y-up** (Blender +Z → glTF +Y, exporter 기본 `export_yup=True`). Blender 단위 Metric, scale 1.0, 변환 적용 후 내보낸다.
- 월드 +Z = 남쪽, +X = 동쪽.
- **세대 로컬 좌표는 항상 "주 창이 +Z"로 만든다.** 실제 단지에서 동마다 향이 다르면, 엔진이 세대를 월드에 놓을 때
  동의 방위각(`azimuth`, 주 창이 바라보는 방향, 북=0°·동=90°·남=180°·서=270°)만큼 Y축 회전한다. 남향이면 180°(회전 없음).
  GLB 자체는 돌리지 않는다. 창별 실제 향은 manifest의 `windows[].facing`(로컬 기준)과 동 방위각으로 엔진이 계산한다.
- **세대(unit)**: 원점 = **세대 북서쪽 바닥 모서리** (0, 0, 0). x = 동쪽, z = 남쪽, z = 깊이 D(타입마다 다름, 가상 단지는 8.4)가 주 창 쪽.
  - 바닥 Y = 0, 천장고 2.4 m (`config.ts`의 `CEIL`, 평면도 `ceilingHeight`로 덮어쓰기 가능)
  - 벽 두께 0.12, 선 중심 기준 (안쪽 면은 중심선에서 0.06)
- **가구·소품(prop)**: 원점 = **바닥 접지면의 가운데**. **앞면 = Blender −Y** (Front 뷰에서 보이는 면) → three.js **+Z**.
  엔진이 `grp(parent, x, z, rotY)`로 바로 놓을 수 있어야 한다.

## 2. 파일·경로

- 세대: `public/models/units/<unit-id>.glb` (예: `unit-84a.glb`)
- 가구/소품: `public/models/props/<prop-id>.glb`
- 단지/외부 뷰: `public/models/site/<site-id>.glb`
- 원본: `assets-src/<id>/` (`build.py`, `README.md`, `preview.png`)
- 파일명: 소문자 kebab-case (`sofa-3seat`, `dining-table-4p`)
- 한 GLB에 루트 오브젝트 하나 (`<id>`), 그 아래 부품. 카메라·조명은 내보내지 않는다.

- 실제 평면도로 만든 세대는 이용 조건 확인 전까지 `asset-pipeline/private/<단지>/`에만 둔다 (`AGENTS.md` "공개 저장소 주의").
- 세대 GLB 파일명: `<단지id>-<타입>-<concept>.glb` (예: `wirye-a1-5-84a-empty.glb`, `wirye-a1-5-84a-modern.glb`)

## 3. 노드 이름 규칙 (세대 GLB, 인터랙션 연결용)

| 접두사 | 의미 | 예 |
|---|---|---|
| `room_<roomId>_floor` | 방 바닥 (이동 지점·하이라이트) | `room_living_floor` |
| `wall_<roomId>_<n>` | 벽 | `wall_bed1_02` |
| `door_<roomId>_<n>` | 문 | `door_bath_01` |
| `window_<roomId>_<n>` | 창 (창밖 뷰 연결) | `window_living_01` |
| `ceiling_<roomId>` | 천장 | `ceiling_kitchen` |
| `spawn_<name>` | 카메라 시작점 (빈 노드) | `spawn_entrance` |

roomId 예: `entrance`, `living`, `kitchen`, `bed1`, `bed2`, `bath1`, `balcony`, `dress`

## 4. 머티리얼·텍스처

- PBR metallic-roughness만 (Blender Principled BSDF). 재질 이름은 역할로 (`fabric`, `wood`, `metal`, `glass`).
- 같은 재질은 공유 (중복 머티리얼 금지).
- 유리는 Alpha Blend + 낮은 roughness. 발광체는 Emission.
- 텍스처는 절차적으로 굽는다(bake). 색 텍스처는 sRGB, 나머지는 Non-Color.
- **현재**: PNG, 소품 ≤ 1024px, GLB에 임베드.
- **로더 준비 후** (엔진에 KTX2Loader가 붙으면): WebP 또는 KTX2, 세대 ≤ 2048px, 소품 ≤ 1024px.

### 라이트맵 (세대 GLB)

실사 느낌은 실시간 광원이 아니라 Blender 라이트맵 베이크로 낸다 (`docs/mvp-plan.md` 3장).
- 라이트맵은 **두 번째 UV 채널**(glTF `TEXCOORD_1`, Blender UV 맵 이름 `lightmap`)에 겹침 없이 펼친다. 첫 UV는 재질 텍스처용.
- 컨셉마다 따로 굽는다 (가구 그림자가 달라서). 베이크 결과는 GLB에 넣지 않고 별도 파일
  `<세대 GLB와 같은 이름>.lightmap.png`(현재) / `.ktx2`(KTX2Loader 이후)로 둔다. 리니어 데이터라 Non-Color.
- 해상도: 세대 하나 ≤ 2048px (모바일 기준. 넘으면 방 단위로 나눠 여러 장).
- 낮 기준 한 장만 굽는다. 시각 변화는 엔진이 라이트맵 세기·색으로 조절한다.

## 5. 성능 한도

| 항목 | 소품 | 일반 가구 | 큰 가구·주방 | 세대 1개 |
|---|---|---|---|---|
| 삼각형 | ≤ 3k | ≤ 15k | ≤ 40k | ≤ 150k |
| GLB 크기 | ≤ 1 MB | ≤ 1 MB | ≤ 1 MB | ≤ 8 MB |
| 드로우콜 목표 | — | — | — | ≤ 150 |

- 보이지 않는 면은 지운다. 둥근 모서리는 Bevel + Shade Auto Smooth, 뒤집힌 노멀 없을 것.
- 검사: 모든 GLB는 출력 후 `gltf-validator`로 오류 0건을 확인하고 결과를 보고한다.
- 압축: 소품은 **현재 쓰지 않는다**. **세대 GLB는 Meshopt**(`gltfpack -cc` 또는 `gltf-transform meshopt`)로 압축한다.
  엔진에 MeshoptDecoder를 붙이는 일은 2단계 첫 작업(Claude Code)이며, 그 전까지는 압축 전 파일도 함께 남긴다.
  GLB 크기 한도는 압축 후 기준.

## 6. 평면도 입력 스키마 (`asset-pipeline/plans/<id>.json`)

```json
{
  "id": "unit-84a",
  "name": "84A타입",
  "ceilingHeight": 2.4,
  "wallThickness": 0.12,
  "rooms": [
    {
      "id": "living",
      "name": "거실",
      "polygon": [[0,2.2],[4.8,2.2],[4.8,8.4],[0,8.4]]
    }
  ],
  "openings": [
    { "type": "door",   "room": "living", "wall": [[0,2.2],[4.8,2.2]], "offset": 1.2, "width": 0.9, "height": 2.1 },
    { "type": "window", "room": "living", "wall": [[0,8.4],[4.8,8.4]], "offset": 0.4, "width": 4.0, "height": 2.0, "sill": 0.1 }
  ]
}
```
- 좌표는 세대 로컬 (x, z) 평면, 단위 m (1장 규칙: 원점 = 로컬 북서 모서리, z가 클수록 주 창 쪽)
- 실제 평면도에서 만든 JSON은 원본에서 읽은 치수를 그대로 쓰고, 추정한 값은 `"estimated": true`를 붙인다. GLB로 넘기기 전에 사람이 검수한다.
- **예외: 두꺼운 외벽** (사용자 승인 2026-12-30). 원본의 외벽이 `wallThickness`보다 두꺼우면 치수선 대신 **도면의 벽 안쪽 면에서 `wallThickness` / 2 바깥**에 선을 둔다. 방 안쪽 크기를 실제와 맞추기 위해서다.
  - 발코니와 맞닿은 두꺼운 벽은 방 쪽 면에 맞춘다 (발코니는 그만큼 커진다). 내벽은 치수선(벽체 중심선)을 그대로 쓴다.
  - 옮긴 선이 있는 방에는 `"estimated": true`를 붙이고, 원본 치수(mm)는 `printedDims`에 남긴다.
- `reviewStatus`: `"pending"`(검수 전) / `"approved"`(사람 검수 완료, `reviewedAt`에 날짜). `approved`만 GLB로 넘긴다.

## 7. manifest (`public/models/manifest.json`)

```json
{
  "version": 1,
  "units": "m",
  "models": [
    {
      "id": "unit-84a",
      "type": "unit",
      "name": "84A타입",
      "src": "models/units/unit-84a.glb",
      "plan": "asset-pipeline/plans/unit-84a.json",
      "floorplanType": "84A",
      "concept": "empty",
      "lightmap": "models/units/unit-84a.lightmap.png",
      "spawn": "spawn_entrance",
      "rooms": [{ "id": "living", "name": "거실", "area": 29.8 }],
      "windows": [{ "node": "window_living_01", "facing": 180 }],
      "stats": { "triangles": 84210, "bytes": 3120000 },
      "updatedAt": "2026-12-08"
    }
  ]
}
```
- `type`: `unit` | `prop` | `site`
- 세대 전용 필드: `floorplanType`(평면 타입, 호 → 타입 매핑표와 같은 이름), `concept`(`empty` 또는 컨셉 id),
  `lightmap`, `windows[].facing`(창이 바라보는 방향, 세대 로컬 기준 도. 주 창 = 180). 실제 향 = facing + 동 방위각 − 180.
- `src`는 앱 `BASE_URL` 기준 상대 경로.
- 웹은 이 파일만 읽어 모델을 불러온다 (엔진 쪽 전환은 Claude Code 할 일, 그 전까지는 `models.ts`의 목록 사용).
- 새 GLB를 만들면 Codex가 이 파일에 항목을 추가·갱신한다.
