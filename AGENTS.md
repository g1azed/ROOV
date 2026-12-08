# ROOV — Codex 작업 지침 (3D 에셋 디자이너)

이 저장소에서 Codex는 **3D 에셋 디자이너**다. 코드 개발(엔진·UI·통합)은 Claude Code가 맡는다.
프로젝트 전반 설명은 `CLAUDE.md`를 읽을 것 (좌표·단위 규칙은 반드시 지킨다).

## 역할 경계

- Codex가 쓰는 곳: `assets-src/**`, `public/models/**` 뿐이다.
- `src/**`, `package.json`, 설정 파일, `CLAUDE.md`, `AGENTS.md`는 수정하지 않는다. 엔진에 로더를 붙이거나 배치하는 일은 Claude Code가 한다.
  코드 쪽 변경이 필요하면 결과 보고의 "개발자에게 요청" 항목에 적는다.
- 커밋·푸시하지 않는다. 작업 결과는 파일로 남기고 보고만 한다.
- 외부에서 내려받은 모델·텍스처를 쓰지 않는다. 형상과 재질은 Blender Python으로 절차적으로 만든다.

## 제작 파이프라인 (Blender → GLB)

- Blender: `/Applications/Blender.app/Contents/MacOS/Blender` (5.x)
- 에셋 하나 = 폴더 하나: `assets-src/<name>/`
  - `build.py` : 빈 씬에서 시작해 모델을 만들고 GLB로 내보내는 스크립트. 다시 실행하면 항상 같은 결과가 나와야 한다 (난수는 시드 고정).
  - `README.md` : 치수(m), 원점, 재질 목록, 삼각형 수, 변형 파라미터, 미리보기 설명
  - `preview.png` : 정면 3/4 시점 렌더 (1024px 이하). Codex 샌드박스에선 Eevee가 Metal GPU를 못 열므로 Cycles CPU(샘플 64 정도)로 렌더한다
- 출력: `public/models/<name>.glb`
- 빌드 명령:
  ```bash
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets-src/<name>/build.py
  ```
- `<name>`은 kebab-case (`sofa-3seat`, `dining-table-4p`).

## 에셋 규격 (three.js 쪽과의 계약)

- 단위 m, 실제 치수대로. Blender 단위 설정 Metric, scale 1.0, 변환(transform) 적용 후 내보낸다.
- 위쪽: Blender +Z → glTF +Y (exporter 기본 `export_yup=True`).
- **앞면: Blender −Y 쪽** (Blender Front 뷰에서 보이는 면) → three.js에서 +Z. 엔진의 가구 규칙(앞면 +z)과 같다.
- **원점: 바닥 접지면의 가운데** (x·y 중심, z=0이 바닥). 엔진이 `grp(parent, x, z, rotY)`로 바로 놓을 수 있어야 한다.
- 재질: Principled BSDF만 (glTF metallic-roughness로 그대로 나가는 것). 재질 이름은 역할로 (`fabric`, `wood`, `metal`, `glass`).
  유리는 Alpha Blend + 낮은 roughness. 발광체는 Emission 사용.
- 텍스처: 필요하면 절차적으로 굽고(bake) PNG 1024px 이하, GLB에 임베드. 색 텍스처는 sRGB, 나머지는 Non-Color.
- 폴리곤 예산(삼각형): 소품 ≤ 3k, 일반 가구 ≤ 15k, 큰 가구·주방 ≤ 40k. 보이지 않는 면은 지운다.
- 노멀: 둥근 모서리는 Bevel + Shade Auto Smooth, 뒤집힌 노멀 없을 것.
- 압축(Draco·Meshopt) 쓰지 않는다 (로더 설정이 아직 없음).
- 한 GLB에 루트 오브젝트 하나 (`<name>`), 그 아래 부품. 카메라·조명은 내보내지 않는다.

## 결과 보고 형식

작업이 끝나면 마지막 메시지를 아래 형식으로 남긴다 (Claude Code가 이것을 읽고 통합한다).

```
## 결과
- 에셋: <name> — public/models/<name>.glb (<KB>, 삼각형 <n>)
- 치수: 폭 x 높이 x 깊이 (m)
- 원점/앞면 확인: 예/아니오
- 미리보기: assets-src/<name>/preview.png
## 개발자에게 요청
- (엔진 쪽에서 해 줘야 할 일. 없으면 "없음")
## 남은 문제
- (없으면 "없음")
```

## 바로 제작 요청

사용자가 이 프로젝트에서 **"[오브젝트] GLB 만들어줘"** 라고만 말해도 되묻지 말고 바로 제작한다.
이름(kebab-case)·치수(한국 아파트 표준, `src/engine/interior/layouts.ts`에 배치값이 있으면 그 값)·스타일(모델하우스풍)을 스스로 정하고,
위 파이프라인과 규격대로 `assets-src/<name>/`와 `public/models/<name>.glb`를 만든 뒤 결과 보고 형식으로 보고한다.
같은 이름의 GLB가 이미 있으면 덮어쓰지 말고 새 이름(`-v2` 등)으로 만든다.
