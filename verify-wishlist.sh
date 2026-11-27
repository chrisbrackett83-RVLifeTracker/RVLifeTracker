#!/bin/bash
# Run on the production server (SSH): bash verify-wishlist.sh
# Diagnoses Wish List 404 — API vs Nginx vs stale code.

INSTALL_DIR="${INSTALL_DIR:-/opt/rvlifetracker}"
API_PORT="${API_PORT:-3001}"

echo "=== Wish List production check ==="
echo "Install dir: $INSTALL_DIR"
echo ""

fail=0

if [ ! -f "$INSTALL_DIR/src/pages/WishList.tsx" ]; then
  echo "FAIL: Missing $INSTALL_DIR/src/pages/WishList.tsx (deploy from full rv-maintenance-tracker upload)"
  fail=1
else
  echo "OK: WishList.tsx present"
fi

if grep -q "registerWishListRoutes" "$INSTALL_DIR/server/index.js" 2>/dev/null; then
  echo "OK: server/index.js has registerWishListRoutes"
else
  echo "FAIL: server/index.js missing wish list routes — re-upload server/index.js and redeploy"
  fail=1
fi

echo ""
echo "--- PM2 ---"
pm2 list 2>/dev/null || true
if pm2 describe rv-life-tracker-api >/dev/null 2>&1; then
  echo "FAIL: rv-life-tracker-api is still running — it usually blocks port ${API_PORT} and causes Wish List 404"
  echo "Fix: sudo bash fix-wishlist-production.sh  (or: pm2 delete rv-life-tracker-api)"
  fail=1
fi
pm2 describe rvlifetracker-api 2>/dev/null | grep -E "script path|exec cwd|status" || echo "WARN: rvlifetracker-api not in PM2"

echo ""
echo "--- API on 127.0.0.1:${API_PORT} ---"
HEALTH=$(curl -s "http://127.0.0.1:${API_PORT}/api/health" 2>/dev/null || echo "")
echo "health: ${HEALTH:-<no response>}"
if [ -n "$HEALTH" ] && ! echo "$HEALTH" | grep -q '"wishlists":true'; then
  echo "FAIL: health missing wishlists:true — OLD API is answering on port ${API_PORT}"
  fail=1
fi
WISH_DIRECT=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${API_PORT}/api/wish-list" 2>/dev/null || echo "000")
WISH_ALT=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${API_PORT}/api/wishlists" 2>/dev/null || echo "000")
echo "/api/wish-list (no token): HTTP $WISH_DIRECT  (want 401, not 404)"
echo "/api/wishlists (no token): HTTP $WISH_ALT  (want 401, not 404)"

if [ "$WISH_DIRECT" = "404" ] || [ "$WISH_ALT" = "404" ]; then
  echo "FAIL: Node API does not expose wish list routes — PM2 may be running old code"
  echo "Fix: cd $INSTALL_DIR && sudo bash deploy-debian.sh"
  fail=1
fi

echo ""
echo "--- Through Nginx (localhost) ---"
HEALTH_NGX=$(curl -s "http://127.0.0.1/api/health" 2>/dev/null || echo "")
echo "http://127.0.0.1/api/health: ${HEALTH_NGX:-<no response>}"
WISH_NGX=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1/api/wish-list" 2>/dev/null || echo "000")
echo "http://127.0.0.1/api/wish-list: HTTP $WISH_NGX  (want 401, not 404)"
SPA_NGX=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1/wishlist" 2>/dev/null || echo "000")
echo "http://127.0.0.1/wishlist page: HTTP $SPA_NGX  (want 200, not 404)"
if [ "$SPA_NGX" = "404" ]; then
  echo "FAIL: Nginx returns 404 for /wishlist — run deploy-debian.sh to fix try_files"
  fail=1
fi

if [ -n "$HEALTH" ] && [ -z "$HEALTH_NGX" ]; then
  echo "FAIL: API works on :${API_PORT} but not via Nginx — check /etc/nginx/sites-enabled/"
  fail=1
elif [ "$WISH_DIRECT" != "404" ] && [ "$WISH_NGX" = "404" ]; then
  echo "FAIL: Nginx is not proxying /api to the backend"
  fail=1
fi

echo ""
echo "--- Enabled nginx sites ---"
ls -la /etc/nginx/sites-enabled/ 2>/dev/null || true

echo ""
if [ "$fail" -eq 0 ]; then
  echo "Checks passed. If the browser still shows 404, hard-refresh (Ctrl+Shift+R) or clear cache."
  echo "In-app error should NOT say HTTP 404 if probes above show 401."
else
  echo "One or more checks failed — fix those, then: sudo bash deploy-debian.sh from your upload folder"
fi
exit "$fail"
