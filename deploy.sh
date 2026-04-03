#!/bin/bash
# Deploy the SurrealDB plugin to the running Paperclip instance in K8s
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"

# Build first
bash "$DIR/build.sh"

# Get pod
POD=$(kubectl get pod -n eda -l app=paperclip -o jsonpath='{.items[0].metadata.name}')
echo "Deploying to pod: $POD"

# Copy to pod
kubectl exec -n eda "$POD" -- rm -rf /tmp/paperclip-surrealdb-plugin 2>/dev/null || true
cd "$DIR"
tar cf - dist/ package.json src/manifest.ts | kubectl exec -i -n eda "$POD" -- bash -c "mkdir -p /tmp/paperclip-surrealdb-plugin && tar xf - -C /tmp/paperclip-surrealdb-plugin/"

PAPERCLIP_IP=$(kubectl get svc -n eda paperclip -o jsonpath='{.spec.clusterIP}')

# Sign in and get cookie
COOKIE_HEADER=$(curl -s -D- -X POST "http://${PAPERCLIP_IP}:3100/api/auth/sign-in/email" \
  -H "Content-Type: application/json" \
  -d '{"email":"eda@agenteda.com","password":"EdasPaperclip2026!"}' 2>/dev/null | grep -i "set-cookie" | head -1)
COOKIE=$(echo "$COOKIE_HEADER" | sed 's/set-cookie: //i' | cut -d';' -f1)

# Uninstall if exists
curl -s -X DELETE "http://${PAPERCLIP_IP}:3100/api/plugins/eda.surrealdb-bridge?purge=true" \
  -H "Cookie: ${COOKIE}" \
  -H "Host: ${PAPERCLIP_IP}:3100" \
  -H "Origin: http://${PAPERCLIP_IP}:3100" > /dev/null 2>&1 || true

# Install
RESULT=$(curl -s -X POST "http://${PAPERCLIP_IP}:3100/api/plugins/install" \
  -H "Content-Type: application/json" \
  -H "Cookie: ${COOKIE}" \
  -H "Host: ${PAPERCLIP_IP}:3100" \
  -H "Origin: http://${PAPERCLIP_IP}:3100" \
  -d '{"packageName": "/tmp/paperclip-surrealdb-plugin", "isLocalPath": true}')

STATUS=$(echo "$RESULT" | python3 -c "import json,sys; print(json.load(sys.stdin).get('status','?'))" 2>/dev/null)
echo "Plugin status: $STATUS"

if [ "$STATUS" = "ready" ]; then
  echo "✅ Plugin deployed successfully"
else
  echo "❌ Deployment failed"
  echo "$RESULT" | python3 -m json.tool 2>/dev/null || echo "$RESULT"
  exit 1
fi
