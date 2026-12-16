# 빈 세대 빌드

저장소 루트에서 Blender 5로 실행한다.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets-src/unit-from-plan/build.py -- --plan "$PLAN_JSON" --out "$PRIVATE_UNIT_DIR" --concept empty
```

승인된 직교 평면 JSON을 읽는다. 출력 디렉터리는 asset-pipeline/private 아래에 둔다. glTF +Z는 평면 깊이 방향이고 +Y는 높이다. 빌드는 비압축 GLB, 두 번째 UV용 외부 낮 라이트맵, 천장을 숨긴 미리보기와 세대별 README를 생성한다.
