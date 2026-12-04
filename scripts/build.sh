#!/usr/bin/env bash
# 配布用zip（Chromeウェブストア / Edgeアドオン / GitHub Releases 共通）を作る
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(python3 -c "import json;print(json.load(open('extension/manifest.json'))['version'])")
mkdir -p dist
OUT="dist/oneshot-capture-${VERSION}.zip"
rm -f "$OUT"
(cd extension && zip -rq "../$OUT" . -x '.*')
echo "built $OUT"
