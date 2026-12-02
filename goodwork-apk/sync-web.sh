#!/usr/bin/env bash
# 把网页工作台的可发布文件同步到 Capacitor 的 www/，并注入安卓下载适配脚本。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PREV="/workspace/goodwork-auth-preview"

mkdir -p "$ROOT/www"
rsync -a --delete \
  --exclude='.git' --exclude='node_modules' --exclude='__pycache__' \
  --exclude='.DS_Store' --exclude='scripts' --exclude='*.md' \
  --exclude='server.mjs' --exclude='package.json' --exclude='test-sync.html' \
  --exclude='download' \
  "$PREV/" "$ROOT/www/"

python3 - "$ROOT/www/index.html" <<'PY'
import sys
path = sys.argv[1]
html = open(path, encoding="utf8").read()
tag = '  <script src="./native-download.js"></script>\n'
if 'native-download.js' not in html:
    marker = '  <script type="module" src="./src/core/pwa.js'
    html = html.replace(marker, tag + marker, 1)
    open(path, "w", encoding="utf8").write(html)
PY

cd "$ROOT"
npx esbuild native/download-shim.js --bundle --format=iife --minify \
  --platform=browser --outfile=www/native-download.js
echo "www ready: $(find www -type f | wc -l) files"
