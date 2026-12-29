#!/usr/bin/env bash
# Install or update the nest. Usage: scripts/deploy_nest.sh ORG
set -euo pipefail
ORG="${1:?usage: $0 ORG}"
cd "$(dirname "$0")/.."

tar --exclude=__pycache__ -czf - nest | fly sprites exec -o "$ORG" -s anda-nest --timeout 120s -- sh -ec '
  rm -rf /home/sprite/anda-new && mkdir /home/sprite/anda-new
  tar -xzf - -C /home/sprite/anda-new --strip-components=1
  cd /home/sprite
  [ -d venv ] || uv venv --quiet venv
  uv pip install --quiet --python venv/bin/python -r anda-new/requirements.txt
  rm -rf anda && mv anda-new anda'

fly sprites services register -o "$ORG" anda-nest http \
  --port 8080 --protocol http --cwd /home/sprite/anda \
  -- /home/sprite/venv/bin/uvicorn anda.app:app --host 0.0.0.0 --port 8080

# Registering an unchanged service does not restart it.
fly sprites services restart -o "$ORG" anda-nest http
