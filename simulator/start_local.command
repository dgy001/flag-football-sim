#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "需要安装 Node.js 22 或更新版本。"
  exit 1
fi
if curl --noproxy '*' --max-time 1 --silent --fail "http://localhost:${PORT:-8080}/api/info" | grep -q '"campusModel":"yungu"'; then
  open "http://localhost:${PORT:-8080}/"
  exit 0
fi
exec node server.js --local --open
