#!/bin/sh
set -e
cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
mkdir -p dist
out="dist/anchortab-$version.zip"
rm -f "$out"
zip -qr "$out" manifest.json newtab.html src assets LICENSE -x '*.DS_Store'
echo "$out"
