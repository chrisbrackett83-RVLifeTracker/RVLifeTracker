#!/bin/bash
# Run on production: sudo bash fix-wishlist-production.sh
# Fixes the common "Wish List 404" when rv-life-tracker-api still owns port 3001.

set -e
INSTALL_DIR="${INSTALL_DIR:-/opt/rvlifetracker}"
API_PORT="${API_PORT:-3001}"

echo "=== Fix Wish List (PM2 + quick checks) ==="

if ! grep -q registerWishListRoutes "$INSTALL_DIR/server/index.js" 2>/dev/null; then
  echo "ERROR: $INSTALL_DIR/server/index.js has no wish list routes."
  echo "Upload server/index.js and server/db.js from your PC via WinSCP, then run this again."
  exit 1
fi

echo ""
echo "--- PM2 before ---"
pm2 list || true

for legacy in rv-life-tracker-api rv-life-tracker rvlife-tracker-api; do
  if pm2 describe "$legacy" >/dev/null 2>&1; then
    echo "Removing legacy PM2 app: $legacy"
    pm2 delete "$legacy" || true
  fi
done
pm2 delete rvlifetracker-api 2>/dev/null || true
sleep 1

if command -v fuser >/dev/null 2>&1 && fuser "${API_PORT}/tcp" >/dev/null 2>&1; then
  echo "Port ${API_PORT} still in use — releasing (was blocking the new API)..."
  fuser -k "${API_PORT}/tcp" 2>/dev/null || true
  sleep 2
fi

echo "Starting rvlifetracker-api..."
pm2 start "$INSTALL_DIR/server/index.js" --name rvlifetracker-api --cwd "$INSTALL_DIR/server" --update-env
pm2 save
sleep 2

echo ""
echo "--- PM2 after (only rvlifetracker-api should be online for this app) ---"
pm2 list

HEALTH=$(curl -s "http://127.0.0.1:${API_PORT}/api/health" || echo "")
WISH=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${API_PORT}/api/wish-list" || echo "000")
ITEMS=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${API_PORT}/api/wish-list/items" || echo "000")
PAGE=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1/wishlist" || echo "000")
API_NGX=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1/api/wish-list/items" || echo "000")

echo ""
echo "API health:     ${HEALTH:-<none>}"
echo "API wish-list:  HTTP $WISH (want 401)"
echo "API items:      HTTP $ITEMS (want 401)"
echo "Nginx /wishlist: HTTP $PAGE (want 200)"
echo "Nginx /api/...: HTTP $API_NGX (want 401)"

ok=1
echo "$HEALTH" | grep -q '"wishlists":true' || ok=0
[ "$WISH" = "401" ] || [ "$WISH" = "403" ] || ok=0
[ "$ITEMS" = "401" ] || [ "$ITEMS" = "403" ] || ok=0

if [ "$ok" -eq 1 ]; then
  echo ""
  echo "SUCCESS: Backend is correct. Hard-refresh Wish List in your browser (Ctrl+Shift+R)."
  if [ "$PAGE" = "404" ] || [ "$API_NGX" = "404" ]; then
    echo "WARNING: Nginx still returns 404 — run: cd $INSTALL_DIR && sudo bash deploy-debian.sh"
  fi
  exit 0
fi

echo ""
echo "FAILED: Something is still wrong."
if pm2 describe rv-life-tracker-api >/dev/null 2>&1; then
  echo "  - rv-life-tracker-api is STILL in PM2 — run: pm2 delete rv-life-tracker-api"
fi
if ! echo "$HEALTH" | grep -q wishlists; then
  echo "  - Health has no wishlists:true — port ${API_PORT} is still the OLD API"
fi
echo "  - pm2 logs rvlifetracker-api --lines 30"
exit 1
