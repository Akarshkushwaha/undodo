#!/usr/bin/env bash
# Phase 0 setup: two Sprites, the body's service, and the nest's grants.
# Usage: scripts/phase0_setup.sh ORG_SLUG
set -euo pipefail
ORG="${1:?usage: $0 ORG_SLUG}"
cd "$(dirname "$0")/.."

# Small sizes: memory is billed on use, and small caps limit any runaway skill.
fly sprites create -o "$ORG" anda-nest --label nest --max-cpus 2 --max-ram-gb 2 --skip-console
fly sprites create -o "$ORG" anda-body --label body --max-cpus 2 --max-ram-gb 2 --skip-console

# Together these stay under the Free plan's $5 a month.
fly sprites spend-limit set -o "$ORG" anda-nest 2.50
fly sprites spend-limit set -o "$ORG" anda-body 1.50

fly sprites file push -o "$ORG" -s anda-body -p body/server.py /home/sprite/anda/server.py

# --restart never: the default (always) would revive a crashed body and hide its death.
fly sprites services register -o "$ORG" anda-body skills \
  --port 8080 --protocol http --restart never \
  --description "Anda's body: runs generated skills" \
  -- python3 /home/sprite/anda/server.py

# The nest may use the skills service, and checkpoint or restore the body. Nothing else.
for service in skills sprite.checkpoint sprite.restore; do
  fly sprites grants create -o "$ORG" "nest-to-body-${service//./-}" \
    --service "$service" --source-label nest --target-label body
done

fly sprites info -o "$ORG" anda-nest
