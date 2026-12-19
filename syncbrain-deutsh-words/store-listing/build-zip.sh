#!/usr/bin/env bash
# Builds the upload ZIP for the Chrome Web Store. Not run automatically.
# Usage (from the extension folder): bash store-listing/build-zip.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ver=$(grep -o '"version": *"[^"]*"' manifest.json | head -1 | sed 's/.*"\([^"]*\)"$/\1/')
out="../syncbrain-words-${ver}.zip"
rm -f "$out"
zip -r "$out" . \
  -x "store-listing/*" ".git/*" "*.md" "*.txt" "*.lock" "node_modules/*" ".DS_Store"
echo "Built $out"
unzip -l "$out" | grep -i "api key" && { echo "ERROR: key file in zip"; rm -f "$out"; exit 1; } || true
