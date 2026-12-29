#!/usr/bin/env bash
# Choose the keeper's passcode. Only a hash of it is stored, inside the nest.
# Usage: scripts/set_passcode.sh ORG
set -euo pipefail
ORG="${1:?usage: $0 ORG}"
read -rsp "New passcode (at least 10 characters): " code; echo
[ "${#code}" -ge 10 ] || { echo "Too short."; exit 1; }
printf %s "$code" | sha256sum | cut -d' ' -f1 | fly sprites exec -o "$ORG" -s undodo-nest -- \
  sh -c 'umask 077; cat > /home/sprite/undodo-data/passcode.sha256'
echo "Passcode set."
