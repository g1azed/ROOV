#!/usr/bin/env bash
# Codex CLI 실행 래퍼. PATH에 codex가 없으면 ChatGPT 앱에 번들된 CLI를 쓴다.
# 사용: scripts/codex.sh exec -C . -s workspace-write -o out.md "브리프"
set -euo pipefail

if command -v codex >/dev/null 2>&1; then
  CODEX="$(command -v codex)"
elif [ -x /Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex ]; then
  CODEX=/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex
elif [ -x /Applications/Codex.app/Contents/Resources/codex ]; then
  CODEX=/Applications/Codex.app/Contents/Resources/codex
else
  echo "codex CLI를 찾지 못했습니다. ChatGPT 앱(Codex 포함)을 설치하거나 'npm i -g @openai/codex'로 설치하세요." >&2
  exit 127
fi

exec "$CODEX" "$@"
