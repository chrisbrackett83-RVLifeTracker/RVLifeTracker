#!/bin/bash
# Production: cd /opt/rvlifetracker && sed -i 's/\r$//' ensure-production-api.sh && sudo bash ensure-production-api.sh

set -e
INSTALL_DIR="${INSTALL_DIR:-/opt/rvlifetracker}"
API_PORT="${API_PORT:-3001}"

echo "=== Ensure API + web server ==="

for legacy in rv-life-tracker-api rv-life-tracker rvlife-tracker-api; do
  pm2 describe "$legacy" >/dev/null 2>&1 && pm2 delete "$legacy" || true
done

if ! pm2 describe rvlifetracker-api >/dev/null 2>&1; then
  echo "Starting rvlifetracker-api..."
  pm2 start "$INSTALL_DIR/server/index.js" --name rvlifetracker-api --cwd "$INSTALL_DIR/server"
else
  pm2 restart rvlifetracker-api --update-env || true
fi
pm2 save

if command -v systemctl >/dev/null 2>&1; then
  systemctl is-active nginx >/dev/null 2>&1 && systemctl reload nginx 2>/dev/null || systemctl start nginx 2>/dev/null || true
fi

sleep 2
echo ""
pm2 list
echo ""
echo "Health: $(curl -s "http://127.0.0.1:${API_PORT}/api/health" || echo unavailable)"
echo "Wish-list (want 401): HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${API_PORT}/api/wish-list" || echo 000)"
echo "Nginx /wishlist (want 200): HTTP $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1/wishlist || echo 000)"
