#!/usr/bin/env bash
# First-time setup: two Sprites, spend limits and grants. Usage: scripts/setup.sh ORG
# Next: add the connectors in the dashboard, then run deploy_body.sh and deploy_nest.sh.
set -euo pipefail
ORG="${1:?usage: $0 ORG}"

fly sprites create -o "$ORG" anda-nest --label nest --max-cpus 2 --max-ram-gb 2 --skip-console
fly sprites create -o "$ORG" anda-body --label body --max-cpus 2 --max-ram-gb 2 --skip-console

# Together these stay under the Free plan's $5 a month.
fly sprites spend-limit set -o "$ORG" anda-nest 2.50
fly sprites spend-limit set -o "$ORG" anda-body 1.50

# What the nest may do to the body: use its skills, save it, restore it, and read its
# autopsy file (exec). The body gets no grants and no connectors at all.
for service in skills sprite.checkpoint sprite.restore sprite.exec; do
  fly sprites grants create -o "$ORG" "nest-to-body-${service//./-}" \
    --service "$service" --source-label nest --target-label body
done
