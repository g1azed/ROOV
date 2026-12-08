# signiel-seoul

송파구 랜드마크 뷰어용 롯데월드타워 외관이다. 전체 치수는 폭 160 × 높이 555.53 × 깊이 110 m이며, 포디엄 높이는 25 m다. 원점은 포디엄과 타워의 공통 바닥 중심이다. 남쪽은 Blender −Y, glTF +Z다.

루트 signiel-seoul 아래에 tower, signiel-band, crown, podium이 있다. 시그니엘 유리 외피는 높이 345–460 m 구간이며 강조할 때 glass-signiel 재질의 색을 바꾸면 층 띠와 멀리언의 은색이 유지된다.

| 재질 | 용도 | sRGB | Metallic | Roughness |
|---|---|---|---:|---:|
| glass | 불투명 타워 유리 | #c9d3dc | 0.6 | 0.15 |
| glass-signiel | 시그니엘 유리 | #d8cbb4 | 0.6 | 0.15 |
| metal | 층 띠·멀리언·랜턴 | #e6e8ea | 0.8 | 0.35 |
| concrete | 포디엄 벽·슬래브 | #b9b4ab | 0 | 0.8 |
| glass-podium | 포디엄 연속창 | #7f95a8 | 0.45 | 0.1 |

GLB 기준 26,396삼각형이다. tower 14,326개, signiel-band 4,944개, crown 6,912개, podium 214개다. 층 띠는 외피의 얇은 면에 금속 재질을 배정해 표현했다. 외부 리소스나 텍스처가 필요 없다.

build.py에서 BAND는 호텔 구간, CROWN은 랜턴 시작 높이, HEIGHT는 꼭대기 프레임 중심선 높이, PITCH는 층 띠 간격이다. radius()는 테이퍼 곡선을, profile은 모서리와 세로 홈의 단면을 결정한다.

저장소 루트에서 다음 명령을 실행하면 GLB와 미리보기를 다시 만든다.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets-src/signiel-seoul/build.py
```

preview.png는 남동쪽에서 본 480 × 960 px 정면 3/4 전경이다. Cycles CPU 64샘플로 렌더했다.
