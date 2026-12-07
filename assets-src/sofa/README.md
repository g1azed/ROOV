# ROOV 거실 소파

| 모델 | 폭 × 높이 × 깊이 (m) | 삼각형 | 미리보기 |
|---|---|---:|---|
| sofa-3seat | 2.50 × 0.799 × 0.90 | 12,760 | [3인용](preview-3seat.png) |
| sofa-2seat | 2.10 × 0.799 × 0.90 | 11,096 | [2인용](preview-2seat.png) |

좌면 높이 0.44 m, 팔걸이 높이 0.62 m, 팔걸이 폭 0.20 m. 네 다리는 높이 0.10 m이며 중심이 모서리에서 각각 0.12 m 안쪽이다. 원점은 바닥 접지면 중심이며 앞면은 Blender −Y, glTF +Z다. 루트 이름은 모델명과 같다.

## 제작 및 변형

저장소 루트에서 실행한다.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P assets-src/sofa/build.py
```

build.py의 VARIANTS에서 전체 폭(m)과 좌석 수를 지정한다. 양쪽 팔걸이 사이 폭을 좌석 수로 나눠 좌방석과 등쿠션의 너비를 정한다. 등쿠션은 수직에서 뒤로 8° 기울며 쿠션 단면의 돌출 링이 가장자리 봉제선을 만든다. 장식 쿠션 두 개와 골이 있는 접힌 니트 담요는 독립 부품이다.

## 재질

| 역할 | 재질 | sRGB | Roughness |
|---|---|---|---:|
| 프레임·팔걸이 | fabric | #8f969c | 0.95 |
| 좌방석·등쿠션 | fabric-cushion | #e0d6c7 | 0.95 |
| 파란 장식 쿠션 | pillow-blue | #5f7488 | 1 |
| 올리브색 장식 쿠션 | pillow-olive | #8a8a5c | 1 |
| 담요 | knit | #c9b79c | 1 |
| 다리 | wood | #7a5538 | 0.5 |

모든 재질은 Principled BSDF 단색이다. 미리보기는 정면 오른쪽 3/4 시점의 960 × 640 PNG다. 기본 렌더러는 Eevee이며, 제공된 PNG는 Metal을 사용할 수 없는 환경에서 명령 끝에 `-- --cpu-preview`를 추가해 Cycles CPU로 렌더했다.
