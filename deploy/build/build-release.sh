#!/bin/bash
# Builds the production release inside an AlmaLinux 9 + Node 24 environment
# (CI container or `docker run almalinux:9`), so native packages such as sharp
# match the server. Usage: build-release.sh <src-dir> <out-dir> <commit-sha>
set -euo pipefail
src=$1 out=$2 commit=$3
[[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo 'commit must be 40 hex chars' >&2; exit 2; }
cd "$src"
node --version
npm ci --no-audit --no-fund
node scripts/audit.mjs
npm run lint
npm run typecheck
npm run build
npm test
npm run build:admin
npm run test:admin

stage=$(mktemp -d)
# Nitro links hoisted duplicates (e.g. node_modules/devalue -> .nitro/devalue@x);
# copy the targets so the archive holds only regular files and directories.
cp -rL --preserve=mode,timestamps .output "$stage/.output"
mkdir -p "$stage/tools/scripts" "$stage/tools/server/cms"
cp scripts/admin-backup.mjs scripts/admin-account.mjs "$stage/tools/scripts/"
cp server/cms/database.ts server/cms/password.ts "$stage/tools/server/cms/"
printf '{ "type": "module", "private": true }\n' > "$stage/tools/package.json"
printf 'commit=%s\nbuilt=%s\nnode=%s\n' "$commit" "$(date -u +%FT%TZ)" "$(node --version)" > "$stage/RELEASE"
if find "$stage" -type l | grep -q .; then echo 'release contains symlinks' >&2; exit 1; fi
mkdir -p "$out"
tar -czf "$out/binzomah-$commit.tar.gz" -C "$stage" RELEASE .output tools
(cd "$out" && sha256sum "binzomah-$commit.tar.gz" > "binzomah-$commit.tar.gz.sha256")
echo "release: $out/binzomah-$commit.tar.gz"
