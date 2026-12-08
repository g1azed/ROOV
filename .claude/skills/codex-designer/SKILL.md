---
name: codex-designer
description: 3D 에셋(가구·소품·건물 부품 GLB) 제작을 Codex(디자이너)에게 맡기고 결과를 검수·통합한다. 사용자가 3D 모델·에셋·GLB를 "만들어 달라", "Codex에게 맡겨" 할 때, 또는 실제 모델로 교체할 가구가 필요할 때 사용.
---

# Codex 디자이너에게 3D 에셋 맡기기

역할: **Codex = 3D 에셋 디자이너** (Blender Python → `public/models/{props,units,site}/*.glb`), **Claude Code = 개발자** (엔진 통합·코드).
Codex의 작업 규칙은 `AGENTS.md`, 에셋 규격은 `asset-spec.md`에 있다. Codex는 실행될 때 그 파일을 스스로 읽는다.

## 1. 브리프 작성

스크래치패드에 브리프 파일을 쓴다. 들어갈 것:

- 에셋 이름(kebab-case)과 용도 (어느 평면 타입의 어느 방, 지금 대체하는 `furniture.ts` 함수가 있으면 그 이름)
- 목표 치수(m) — `layouts.ts`의 배치값에서 가져온다
- 스타일: 모델하우스풍, 현재 실내 팔레트 (`src/engine/interior/materials.ts`의 색을 hex로 옮겨 적기)
- 변형이 필요하면 파라미터 (예: 소파 길이 2.0/2.4m → GLB 두 개)
- 끝에: "AGENTS.md의 규격과 결과 보고 형식을 따를 것"

## 2. Codex 실행

오래 걸리므로 **백그라운드**로 실행한다 (`run_in_background: true`).

```bash
scripts/codex.sh exec -C "$PWD" -s workspace-write --skip-git-repo-check \
  -o "<scratchpad>/codex-<name>.md" "$(cat <scratchpad>/brief-<name>.md)"
```

- `-s workspace-write`: 작업 폴더 안에만 쓸 수 있다. Blender가 샌드박스 때문에 실패하면 사용자에게 알리고 `--dangerously-bypass-approvals-and-sandbox` 사용 여부를 물어본다 (임의로 켜지 않는다).
- 이어서 수정을 시킬 때는 새로 실행하지 말고 `scripts/codex.sh exec resume --last "수정 요청"`.
- 여러 에셋은 이름별로 동시에 돌려도 된다 (서로 다른 폴더에 쓰므로).

## 3. 검수 (개발자로서)

1. `-o` 파일의 결과 보고를 읽는다.
2. `git status`로 Codex가 `assets-src/`, `public/models/` 밖을 건드리지 않았는지 확인. 건드렸으면 되돌리고 보고.
3. `preview.png`를 Read로 직접 본다.
4. GLB 검사: 크기, 경계 상자(원점이 바닥 중심인지, 치수가 맞는지), 앞면 방향. 필요하면 Node 스크립트로 three의 GLTFLoader를 써서 bbox를 출력.
5. 문제가 있으면 구체적인 수치와 함께 `resume`으로 Codex에게 되돌려 보낸다.

## 4. 통합 (Claude Code의 일)

- 로더·캐시·배치 코드는 Claude Code가 `src/engine/`에 작성한다. 절차적 가구 함수는 GLB 로드 실패 시의 대체로 남긴다.
- 통합 후 `npm run typecheck`, 브라우저로 실제 화면 확인.
- 사용자에게: 만든 에셋, 미리보기, 통합 여부, 남은 문제를 보고한다. 커밋은 사용자가 원할 때만.

## 바로 실행 모드 (위 절차보다 우선)

사용자가 **"[오브젝트] GLB 만들어줘"** 형태로 말하면(예: "암체어 GLB 만들어줘", "4인 식탁 GLB 만들어줘") 되묻지 말고 곧바로 진행한다.

1. 이름·치수·스타일은 스스로 정한다: 이름은 kebab-case 영어, 치수는 `layouts.ts` 배치값이 있으면 그것, 없으면 한국 아파트 표준 치수. 정한 값은 사용자에게 한 줄로만 알린다.
2. 브리프를 스크래치패드에 쓰고, **확인을 받지 않고** 백그라운드로 실행한다. 브리프는 셸 치환 대신 stdin(`-`)으로 넘긴다:
   ```bash
   scripts/codex.sh exec -C "$PWD" -s workspace-write --skip-git-repo-check -o "<scratchpad>/codex-<name>.md" - < "<scratchpad>/brief-<name>.md"
   ```
3. 끝나면 3장 검수까지 자동으로 하고 결과(미리보기·치수·문제)를 보고한다.
4. 4장 엔진 통합과 커밋은 하지 않는다. 사용자가 원하면 그때 한다.
5. 그래도 멈추고 물어야 하는 경우: 샌드박스 해제(`--dangerously-bypass-approvals-and-sandbox`)가 필요할 때, Codex 한도 소진·로그인 만료, 같은 이름의 GLB가 이미 있어 덮어쓰게 될 때.
