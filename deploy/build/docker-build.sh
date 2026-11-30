#!/bin/bash
# Local equivalent of the CI build: builds a committed revision in almalinux:9.
# Usage: deploy/build/docker-build.sh [git-ref]   (output in ./release-out)
set -euo pipefail
ref=${1:-HEAD}
commit=$(git rev-parse --verify "$ref^{commit}")
work=$(mktemp -d)
git archive --format=tar "$commit" | tar -x -C "$work"
mkdir -p release-out
docker run --rm -v "$work:/src" -v "$PWD/release-out:/out" almalinux:9 bash -euo pipefail -c "
  dnf -y -q module enable nodejs:24 && dnf -y -q install nodejs npm git tar gzip findutils >/dev/null
  bash /src/deploy/build/build-release.sh /src /out $commit"
