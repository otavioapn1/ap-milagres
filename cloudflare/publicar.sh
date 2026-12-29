#!/bin/sh
# Publica o site no Cloudflare: copia os arquivos do site (sem esta pasta) e faz o deploy.
# Links de calendário: npx wrangler secret put ICAL_URLS --config cloudflare/build/wrangler.jsonc
set -e
cd "$(dirname "$0")/.."
B=cloudflare/build
rm -rf "$B" && mkdir -p "$B/site"
git ls-files -z -- . ':!cloudflare' ':!.gitignore' | xargs -0 -I{} rsync -R {} "$B/site/"
cp cloudflare/worker.js cloudflare/wrangler.jsonc "$B/"
cd "$B" && npx -y wrangler deploy
