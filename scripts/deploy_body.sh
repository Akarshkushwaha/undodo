#!/usr/bin/env bash
# Install or update the body. Usage: scripts/deploy_body.sh ORG
set -euo pipefail
ORG="${1:?usage: $0 ORG}"
cd "$(dirname "$0")/.."

fly sprites file push -o "$ORG" -s anda-body body/server.py body/launcher.py /tmp/anda-new/ -p
fly sprites exec -o "$ORG" -s anda-body --timeout 60s -- sh -ec '
  id anda >/dev/null 2>&1 || sudo useradd --system --create-home --home-dir /srv/anda anda
  sudo mkdir -p /opt/anda && sudo chown sprite /opt/anda
  sudo install -o root -m 644 /tmp/anda-new/server.py /tmp/anda-new/launcher.py /opt/anda/
  sudo rm -rf /tmp/anda-new /home/sprite/anda /home/sprite/learned.txt'

# Never restart by itself: a dead body must stay dead until the nest restores it.
fly sprites services register -o "$ORG" anda-body skills \
  --port 8080 --protocol http --restart never \
  --description "Undodo's body: runs generated skills" \
  -- python3 /opt/anda/launcher.py
# Registering an unchanged service does not restart it.
fly sprites services restart -o "$ORG" anda-body skills

# Skills may only read a short list of websites. The first policy restarts the Sprite.
fly sprites network-policy set -o "$ORG" anda-body --file body/network-policy.json --yes
