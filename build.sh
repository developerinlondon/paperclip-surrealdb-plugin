#!/bin/bash
# Build the SurrealDB Knowledge Bridge plugin for Paperclip
# Bundles all dependencies (including @paperclipai/plugin-sdk) into a single file
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PAPERCLIP_SDK="$DIR/../paperclip/packages/plugins/sdk/dist/index.js"
PAPERCLIP_SHARED="$DIR/../paperclip/packages/shared/dist/index.js"

echo "Building SurrealDB Knowledge Bridge plugin..."

npx esbuild \
  --bundle \
  --platform=node \
  --target=node22 \
  --format=esm \
  --outfile="$DIR/dist/worker.js" \
  --external:node:* \
  "$DIR/src/worker.ts" \
  --tsconfig="$DIR/tsconfig.json" \
  --alias:@paperclipai/plugin-sdk="$PAPERCLIP_SDK" \
  --alias:@paperclipai/shared="$PAPERCLIP_SHARED"

npx esbuild \
  --bundle \
  --platform=node \
  --target=node22 \
  --format=esm \
  --outfile="$DIR/dist/manifest.js" \
  --external:node:* \
  "$DIR/src/manifest.ts" \
  --tsconfig="$DIR/tsconfig.json" \
  --alias:@paperclipai/plugin-sdk="$PAPERCLIP_SDK" \
  --alias:@paperclipai/shared="$PAPERCLIP_SHARED"

echo "✅ Build complete"
