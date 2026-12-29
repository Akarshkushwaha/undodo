#!/usr/bin/env bash
# Install or update the body. Usage: scripts/deploy_body.sh ORG
set -euo pipefail
ORG="${1:?usage: $0 ORG}"
cd "$(dirname "$0")/.."

fly sprites file push -o "$ORG" -s undodo-body body/server.py body/launcher.py /tmp/undodo-new/ -p
fly sprites exec -o "$ORG" -s undodo-body --timeout 60s -- sh -ec '
  id undodo >/dev/null 2>&1 || sudo useradd --system --create-home --home-dir /srv/undodo undodo
  sudo mkdir -p /opt/undodo && sudo chown sprite /opt/undodo
  sudo install -o root -m 644 /tmp/undodo-new/server.py /tmp/undodo-new/launcher.py /opt/undodo/
  sudo rm -rf /tmp/undodo-new'  # Pushed files belong to root.

# Never restart by itself: a dead body must stay dead until the nest restores it.
fly sprites services register -o "$ORG" undodo-body skills \
  --port 8080 --protocol http --restart never \
  --description "Undodo's body: runs generated skills" \
  -- python3 /opt/undodo/launcher.py
# Registering an unchanged service does not restart it.
fly sprites services restart -o "$ORG" undodo-body skills

# Skills may only read a short list of websites. The first policy restarts the Sprite.
fly sprites network-policy set -o "$ORG" undodo-body --file body/network-policy.json --yes
