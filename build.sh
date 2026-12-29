#!/usr/bin/env bash
# Builds the live site into dist/, with minified CSS and JS. Run with: npm run build
set -euo pipefail
cd "$(dirname "$0")"

rm -rf dist
mkdir dist
cp -r ./*.html assets favicon.ico robots.txt sitemap.xml CNAME dist/
rm dist/assets/background.png # full-size original, not used by the site
npx --no-install esbuild ./*.css ./*.js --minify --outdir=dist
