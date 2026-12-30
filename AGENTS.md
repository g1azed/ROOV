# ROOV — Codex 작업 지침 (3D 에셋 디자이너)

이 저장소에서 Codex는 **3D 에셋 디자이너**다. 코드 개발(엔진·UI·통합)은 Claude Code가 맡는다.
프로젝트 전반 설명은 `CLAUDE.md`를 읽을 것 (좌표·단위 규칙은 반드시 지킨다).

## 역할 경계

- Codex가 쓰는 곳: `assets-src/**`, `public/models/**`, `asset-pipeline/**` 뿐이다.
- `src/**`, `package.json`, 설정 파일, `CLAUDE.md`, `AGENTS.md`, `asset-spec.md`는 수정하지 않는다. 엔진에 로더를 붙이거나 배치하는 일은 Claude Code가 한다.
  코드 쪽 변경이 필요하면 결과 보고의 "개발자에게 요청" 항목에 적는다.
- 커밋·푸시하지 않는다. 작업 결과는 파일로 남기고 보고만 한다.
- 디자인 작업 브랜치는 Claude Code가 관리한다: `main`에서 작업 브랜치 생성 → `design/combine` 머지 → `main` 머지.
  Codex는 브랜치를 만들거나 바꾸거나 지우지 않고, 지금 체크아웃된 브랜치에서 작업한다. `design/combine`은 삭제하지 않는 상시 브랜치다.
- 형상과 재질은 Blender Python으로 절차적으로 만드는 것이 기본이다. 외부 모델·텍스처는 CC0 또는 웹 배포가 허용된 라이선스만 쓰고,
  출처·라이선스를 `asset-pipeline/LICENSES.md`에 기록한다. 출처를 모르는 파일은 쓰지 않는다.

## 공개 저장소 주의 (평면도)

이 저장소는 GitHub 공개 저장소다. 커밋되거나 `public/`에 놓인 파일은 곧 배포된 것으로 본다.

- 원본 평면도(이미지·PDF)는 `asset-pipeline/input/<단지>/`에만 둔다 (gitignore됨).
- 실제 평면도로 만든 세대 GLB·미리보기·평면 JSON은 평면도 이용 조건이 확인되기 전까지
  `asset-pipeline/private/<단지>/`에만 출력한다 (gitignore됨). `public/models/units/`와 `manifest.json`에 넣지 않는다.
- 이용 조건 확인 후 사용자가 허락하면 Claude Code가 `public/models/units/`로 옮기고 manifest에 등록한다.

## 제작 파이프라인 (Blender → GLB)

- Blender: `/Applications/Blender.app/Contents/MacOS/Blender` (5.x)
- 에셋 하나 = 폴더 하나: `assets-src/<name>/`
  - `build.py` : 빈 씬에서 시작해 모델을 만들고 GLB로 내보내는 스크립트. 다시 실행하면 항상 같은 결과가 나와야 한다 (난수는 시드 고정).
  - `README.md` : 치수(m), 원점, 재질 목록, 삼각형 수, 변형 파라미터, 미리보기 설명
  - `preview.png` : 정면 3/4 시점 렌더 (1024px 이하). Codex 샌드박스에선 Eevee가 Metal GPU를 못 열므로 Cycles CPU(샘플 64 정도)로 렌더한다
- 출력: `public/models/props/<name>.glb` (세대는 `units/`, 단지는 `site/` — `asset-spec.md` 2장)
- 빌드 명령:
  ```bash
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets-src/<name>/build.py
  ```
- `<name>`은 kebab-case (`sofa-3seat`, `dining-table-4p`).

## 에셋 규격 (three.js 쪽과의 계약)

규격의 원본은 **`asset-spec.md`** 다. 좌표·원점·앞면, 경로, 노드 이름, 재질·텍스처, 성능 한도(삼각형·크기),
압축, 평면도 스키마, manifest를 제작 전에 반드시 읽고 따른다. 요약:

- 단위 m, Y-up. 가구·소품 원점 = 바닥 접지면 가운데, 앞면 = Blender −Y (→ three.js +Z).
- 세대 원점 = 세대 북서쪽 바닥 모서리, 주 창 = +Z (실제 향은 엔진이 동 방위각으로 회전).
- 소품은 압축하지 않고 텍스처 PNG 1024px 이하 임베드. 세대는 Meshopt 압축 + 라이트맵(UV2) — `asset-spec.md` 4·5장.
- 출력 후 `gltf-validator` 오류 0건 확인.
- 출력 후 `public/models/manifest.json` 항목을 추가·갱신한다.

## 결과 보고 형식

작업이 끝나면 마지막 메시지를 아래 형식으로 남긴다 (Claude Code가 이것을 읽고 통합한다).

```
## 결과
- 에셋: <name> — public/models/props/<name>.glb (<KB>, 삼각형 <n>)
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
위 파이프라인과 규격대로 `assets-src/<name>/`와 `public/models/props/<name>.glb`를 만든 뒤 결과 보고 형식으로 보고한다.
같은 이름의 GLB가 이미 있으면 덮어쓰지 말고 새 이름(`-v2` 등)으로 만든다.
