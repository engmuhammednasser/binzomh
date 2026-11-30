#!/bin/bash
# Feeds every unsafe fixture to binzomah-deploy and checks that each one is
# refused, that nothing escaped, and that the live release is untouched.
# Run as the admin user (uses sudo for the deploy command only):
#   bash unsafe-artifacts.sh <good-release.tar.gz>
set -uo pipefail
good=${1:?good release archive}
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
python3 "$here/make-unsafe-fixtures.py" "$good" "$work/fx" >/dev/null

APP=/home/binzomah/app
before_current=$(sudo readlink "$APP/current")
before_releases=$(sudo ls "$APP/releases" | sort)
fail=0
for f in "$work"/fx/*.tar.gz; do
  name=$(basename "$f" .tar.gz)
  msg=$(sudo /usr/local/sbin/binzomah-deploy deploy < "$f" 2>&1 | grep -o 'ERROR: .*' | head -n 1)
  code=${PIPESTATUS[0]}
  if [ -z "$msg" ]; then echo "FAIL $name: not refused"; fail=1; else echo "ok   $name: $msg"; fi
done
after_current=$(sudo readlink "$APP/current")
after_releases=$(sudo ls "$APP/releases" | sort)
[ "$before_current" = "$after_current" ] && echo "ok   live release unchanged" || { echo "FAIL live release changed"; fail=1; }
[ "$before_releases" = "$after_releases" ] && echo "ok   no release directory added" || { echo "FAIL releases changed"; fail=1; }
if sudo find / -xdev -name 'CANARY-escaped' -newer "$work" 2>/dev/null | grep -q .; then echo "FAIL canary escaped"; fail=1; else echo "ok   no canary file written anywhere"; fi
[ -z "$(sudo ls /var/lib/binzomah-deploy | grep incoming)" ] && echo "ok   no leftover incoming dirs" || { echo "FAIL leftover incoming"; fail=1; }
exit $fail
