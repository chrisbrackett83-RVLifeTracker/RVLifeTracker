#!/bin/bash
set -e

# FullTimeRV Wizard - Debian deployment script
# Run on the server from the project folder: sudo bash deploy-debian.sh
# Copies this directory to /opt/rvlifetracker, builds, and restarts services.

INSTALL_DIR="/opt/rvlifetracker"
BACKUP_DIR="$INSTALL_DIR/backups"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
API_PORT=3001
SITE_DOMAIN="${SITE_DOMAIN:-_}"

echo "=== FullTimeRV Wizard Debian Deployment ==="
echo "Install directory: $INSTALL_DIR"
echo ""

# Build tools for better-sqlite3
if ! dpkg -s build-essential >/dev/null 2>&1; then
  echo "Installing build tools..."
  apt-get update -qq
  apt-get install -y build-essential python3 curl ca-certificates openssl
fi

# Install Node.js 20.x if not present
if ! command -v node &> /dev/null; then
  echo "Installing Node.js..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

# Install Nginx if not present
if ! command -v nginx &> /dev/null; then
  echo "Installing Nginx..."
  apt-get update && apt-get install -y nginx
fi

# Install PM2 globally
npm install -g pm2 2>/dev/null || true

# Install rsync (required for clean deploy — removes old orphan files)
if ! command -v rsync &> /dev/null; then
  echo "Installing rsync..."
  apt-get update -qq
  apt-get install -y rsync
fi

# Create install directory and copy project
mkdir -p "$INSTALL_DIR"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Preserve existing database, uploads, and JWT_SECRET before overwriting
DB_BACKUP=""
UPLOADS_BACKUP=""
JWT_SECRET=""
BACKUP_STAMP="$(date +%Y-%m-%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

if [ -f "$INSTALL_DIR/server/data.sqlite" ]; then
  DATED_DB_BACKUP="$BACKUP_DIR/data-${BACKUP_STAMP}.sqlite"
  cp "$INSTALL_DIR/server/data.sqlite" "$DATED_DB_BACKUP"
  echo "Dated database backup: $DATED_DB_BACKUP"

  DB_BACKUP=$(mktemp)
  cp "$INSTALL_DIR/server/data.sqlite" "$DB_BACKUP"
  echo "Backed up existing database for restore after copy."
fi
if [ -d "$INSTALL_DIR/server/uploads" ] && [ -n "$(ls -A "$INSTALL_DIR/server/uploads" 2>/dev/null)" ]; then
  UPLOADS_ARCHIVE="$BACKUP_DIR/uploads-${BACKUP_STAMP}.tar.gz"
  tar -czf "$UPLOADS_ARCHIVE" -C "$INSTALL_DIR/server" uploads
  echo "Dated uploads backup: $UPLOADS_ARCHIVE"

  UPLOADS_BACKUP=$(mktemp -d)
  cp -a "$INSTALL_DIR/server/uploads/." "$UPLOADS_BACKUP/"
  echo "Backed up existing uploads for restore after copy."
fi

# Remove backups older than BACKUP_RETENTION_DAYS
if [ -d "$BACKUP_DIR" ]; then
  DELETED=$(find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'data-*.sqlite' -o -name 'uploads-*.tar.gz' \) -mtime +"$BACKUP_RETENTION_DAYS" -print -delete | wc -l)
  [ "$DELETED" -gt 0 ] && echo "Pruned $DELETED backup(s) older than ${BACKUP_RETENTION_DAYS} days."
fi
if [ -f "$INSTALL_DIR/server/.env" ]; then
  JWT_SECRET=$(grep -E '^JWT_SECRET=' "$INSTALL_DIR/server/.env" 2>/dev/null | cut -d= -f2-)
  [ -n "$JWT_SECRET" ] && echo "Preserved existing JWT_SECRET for restore after copy."
fi

echo "Copying project from $SCRIPT_DIR to $INSTALL_DIR..."
echo "Source check: $(find "$SCRIPT_DIR/src/pages" -maxdepth 1 -name '*.tsx' 2>/dev/null | wc -l) page files in source"

if [ -f "$SCRIPT_DIR/src/hooks/useData.ts" ] || [ -f "$SCRIPT_DIR/src/pages/Calendar.tsx" ]; then
  echo "ERROR: Deploy source folder contains old rv-life-tracker files."
  echo "Use FullTimeRV Wizard from rv-maintenance-tracker, NOT rv-life-tracker."
  echo "Source: $SCRIPT_DIR"
  exit 1
fi
if [ ! -f "$SCRIPT_DIR/src/pages/WishList.tsx" ]; then
  echo "ERROR: Deploy source is missing src/pages/WishList.tsx"
  echo "Upload the full rv-maintenance-tracker project before running deploy-debian.sh"
  echo "Source: $SCRIPT_DIR"
  exit 1
fi
if ! grep -q "registerWishListRoutes\|/api/wish-list" "$SCRIPT_DIR/server/index.js" 2>/dev/null; then
  echo "ERROR: Deploy source server/index.js is missing wish list API routes."
  echo "Source: $SCRIPT_DIR"
  if [ "$(cd "$SCRIPT_DIR" && pwd)" = "$(cd "$INSTALL_DIR" && pwd)" ]; then
    echo ""
    echo "You ran deploy FROM /opt/rvlifetracker, but that folder still has an OLD server/index.js."
    echo "Upload the project from your PC first, then deploy from the UPLOAD folder (not /opt):"
    echo "  1) On PC: upload rv-maintenance-tracker to ~/rv-deploy on this server (WinSCP/rsync/scp)"
    echo "  2) On server: cd ~/rv-deploy && sudo bash deploy-debian.sh"
    echo ""
    echo "Minimum files to upload if not doing a full copy: server/index.js, server/db.js, deploy-debian.sh, src/"
  fi
  exit 1
fi

rsync -a --delete \
  --exclude node_modules \
  --exclude server/node_modules \
  --exclude dist \
  --exclude .git \
  --exclude backups \
  --exclude server/data.sqlite \
  --exclude server/uploads \
  "$SCRIPT_DIR/" "$INSTALL_DIR/"
cd "$INSTALL_DIR"

# Fail fast if stale files survived (wrong source or sync issue)
if [ -f src/hooks/useData.ts ] || [ -f src/pages/Calendar.tsx ] || [ -f src/pages/InventoryManagement.tsx ]; then
  echo "ERROR: Stale rv-life-tracker files still in $INSTALL_DIR after sync."
  echo "Run: sudo bash fix-production-src.sh"
  exit 1
fi
echo "Dest check: $(find src/pages -maxdepth 1 -name '*.tsx' 2>/dev/null | wc -l) page files in install dir"
if [ ! -f "$INSTALL_DIR/src/pages/WishList.tsx" ]; then
  echo "ERROR: WishList.tsx missing in $INSTALL_DIR after sync."
  exit 1
fi

# Restore database and uploads if we backed them up
if [ -n "$DB_BACKUP" ] && [ -f "$DB_BACKUP" ]; then
  cp "$DB_BACKUP" "$INSTALL_DIR/server/data.sqlite"
  rm -f "$DB_BACKUP"
  echo "Restored existing database."
fi
if [ -n "$UPLOADS_BACKUP" ] && [ -d "$UPLOADS_BACKUP" ]; then
  mkdir -p "$INSTALL_DIR/server/uploads"
  cp -a "$UPLOADS_BACKUP/." "$INSTALL_DIR/server/uploads/"
  rm -rf "$UPLOADS_BACKUP"
  echo "Restored existing uploads."
fi

# Install dependencies (must run on Linux - never copy node_modules from Windows)
echo "Installing dependencies..."
npm install
cd server && npm install && cd ..

# Build frontend
echo "Building frontend..."
npm run build

if [ ! -f "$INSTALL_DIR/dist/index.html" ]; then
  echo "Build failed: dist/index.html not found"
  exit 1
fi

# Ensure database and upload dirs exist
mkdir -p "$INSTALL_DIR/server/uploads/images" "$INSTALL_DIR/server/uploads/documents" "$INSTALL_DIR/server/uploads/receipts"
if [ ! -f "$INSTALL_DIR/server/data.sqlite" ]; then
  touch "$INSTALL_DIR/server/data.sqlite"
  echo "Created new database file."
fi

# Generate JWT secret if not preserved from previous deployment
if [ -z "$JWT_SECRET" ]; then
  JWT_SECRET=$(openssl rand -base64 32)
  echo "Generated new JWT_SECRET"
fi

# Create server .env
cat > "$INSTALL_DIR/server/.env" << EOF
PORT=${API_PORT}
JWT_SECRET=${JWT_SECRET}
DB_PATH=./data.sqlite
NODE_ENV=production
EOF
chmod 600 "$INSTALL_DIR/server/.env"

# Start API with PM2 (explicit cwd so the correct index.js/db.js are always used)
# Legacy rv-life-tracker PM2 name still binds :3001 on many servers — stop it first
for legacy in rv-life-tracker-api rv-life-tracker rvlife-tracker-api; do
  if pm2 describe "$legacy" >/dev/null 2>&1; then
    echo "Stopping legacy PM2 app: $legacy"
    pm2 delete "$legacy" 2>/dev/null || true
  fi
done
pm2 delete rvlifetracker-api 2>/dev/null || true
sleep 1
if command -v fuser >/dev/null 2>&1 && fuser "${API_PORT}/tcp" >/dev/null 2>&1; then
  echo "WARNING: Port ${API_PORT} still in use after PM2 cleanup; releasing..."
  fuser -k "${API_PORT}/tcp" 2>/dev/null || true
  sleep 1
fi
pm2 start "$INSTALL_DIR/server/index.js" --name rvlifetracker-api --cwd "$INSTALL_DIR/server" --update-env
pm2 save
sleep 2

WISH_HTTP=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:${API_PORT}/api/wish-list 2>/dev/null || echo "000")
HEALTH_JSON=$(curl -s http://127.0.0.1:${API_PORT}/api/health 2>/dev/null || echo "")
echo "Post-deploy API health: ${HEALTH_JSON:-unavailable}"
echo "Wish list route probe (expect 401 without token): HTTP ${WISH_HTTP}"
if pm2 jlist 2>/dev/null | grep -q '"name":"rvlifetracker-api".*"status":"errored"'; then
  echo "ERROR: rvlifetracker-api failed to start (often EADDRINUSE — another app on port ${API_PORT})."
  pm2 logs rvlifetracker-api --lines 20 --nostream || true
  pm2 list
  exit 1
fi
if [ "$WISH_HTTP" = "404" ]; then
  echo "ERROR: /api/wish-list returned 404 — traffic on :${API_PORT} is not the new API."
  echo "Run: pm2 list   (remove any rv-life-tracker-* still online)"
  echo "Check: grep registerWishListRoutes $INSTALL_DIR/server/index.js"
  pm2 logs rvlifetracker-api --lines 15 --nostream || true
  exit 1
fi
if ! echo "$HEALTH_JSON" | grep -q '"wishlists":true'; then
  echo "ERROR: /api/health did not report wishlists:true — old API may still be answering on :${API_PORT}."
  pm2 list
  exit 1
fi
pm2 startup systemd -u root --hp /root 2>/dev/null || true
cd "$INSTALL_DIR"

# Nginx config (HTTP + HTTPS when SSL certs exist)
SSL_DOMAIN=""
if [ "$SITE_DOMAIN" != "_" ] && [ -f "/etc/letsencrypt/live/${SITE_DOMAIN}/fullchain.pem" ]; then
  SSL_DOMAIN="$SITE_DOMAIN"
elif [ -d /etc/letsencrypt/live ] && [ "$SITE_DOMAIN" = "_" ]; then
  SSL_DOMAIN="$(ls /etc/letsencrypt/live 2>/dev/null | grep -v '^README$' | head -1 || true)"
fi

# Cert may be for a real hostname while SITE_DOMAIN is still "_"
NGINX_SERVER_NAME="$SITE_DOMAIN"
if [ -n "$SSL_DOMAIN" ] && [ "$SITE_DOMAIN" = "_" ]; then
  NGINX_SERVER_NAME="${SSL_DOMAIN} _"
elif [ -n "$SSL_DOMAIN" ] && [ "$SITE_DOMAIN" != "$SSL_DOMAIN" ]; then
  NGINX_SERVER_NAME="${SITE_DOMAIN} ${SSL_DOMAIN}"
fi

write_nginx_site() {
  local listen_directives="$1"
  cat >> /etc/nginx/sites-available/rvlifetracker << EOF
server {
    ${listen_directives}
    server_name ${NGINX_SERVER_NAME};

    client_max_body_size 25m;

    root ${INSTALL_DIR}/dist;
    index index.html;

    location /assets/ {
        alias ${INSTALL_DIR}/dist/assets/;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:${API_PORT}/api/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:${API_PORT}/uploads/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
    }
}
EOF
}

cat > /etc/nginx/sites-available/rvlifetracker << 'HEADER'
# FullTimeRV Wizard - managed by deploy-debian.sh
HEADER

write_nginx_site "listen 80 default_server;
    listen [::]:80 default_server;"

if [ -n "$SSL_DOMAIN" ] && [ -f "/etc/letsencrypt/live/${SSL_DOMAIN}/fullchain.pem" ]; then
  echo "Adding HTTPS server block for ${SSL_DOMAIN}..."
  cat >> /etc/nginx/sites-available/rvlifetracker << EOF

server {
    listen 443 ssl default_server;
    listen [::]:443 ssl default_server;
    server_name ${NGINX_SERVER_NAME};

    ssl_certificate /etc/letsencrypt/live/${SSL_DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${SSL_DOMAIN}/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    client_max_body_size 25m;

    root ${INSTALL_DIR}/dist;
    index index.html;

    location /assets/ {
        alias ${INSTALL_DIR}/dist/assets/;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:${API_PORT}/api/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location /uploads/ {
        proxy_pass http://127.0.0.1:${API_PORT}/uploads/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
    }
}
EOF
fi

# Remove stale certbot-only configs that may intercept HTTPS without /api
rm -f /etc/nginx/sites-enabled/rv-life-tracker 2>/dev/null || true

# Enable site and reload Nginx (only rvlifetracker — extra vhosts often break /api and /wishlist)
ln -sf /etc/nginx/sites-available/rvlifetracker /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
for extra in /etc/nginx/sites-enabled/*; do
  [ -e "$extra" ] || continue
  base=$(basename "$extra")
  if [ "$base" != "rvlifetracker" ]; then
    echo "Disabling conflicting nginx site: $base"
    rm -f "$extra"
  fi
done
nginx -t && systemctl reload nginx

SPA_HTTP=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1/wishlist 2>/dev/null || echo "000")
WISH_ITEMS_HTTP=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1/api/wish-list/items 2>/dev/null || echo "000")
echo "Nginx /wishlist (expect 200): HTTP ${SPA_HTTP}"
echo "Nginx /api/wish-list/items (expect 401): HTTP ${WISH_ITEMS_HTTP}"
if [ "$SPA_HTTP" = "404" ]; then
  echo "ERROR: Nginx returns 404 for /wishlist — SPA fallback (try_files) is not active."
  exit 1
fi
if [ "$WISH_ITEMS_HTTP" = "404" ]; then
  echo "ERROR: Nginx/API returns 404 for /api/wish-list/items — check location /api/ and PM2."
  exit 1
fi

echo ""
echo "=== Deployment complete ==="
echo "Install directory: $INSTALL_DIR"
echo "Site:  http://${SITE_DOMAIN}/"
if [ -n "$SSL_DOMAIN" ]; then
  echo "Site:  https://${SSL_DOMAIN}/"
fi
echo "API:   curl -s http://127.0.0.1/api/health"
echo "Database: $INSTALL_DIR/server/data.sqlite"
echo "Backups:  $BACKUP_DIR/ (kept ${BACKUP_RETENTION_DAYS} days)"
echo ""
echo "Restore database from backup:"
echo "  pm2 stop rvlifetracker-api"
echo "  cp $BACKUP_DIR/data-YYYY-MM-DD_HHMMSS.sqlite $INSTALL_DIR/server/data.sqlite"
echo "  pm2 start rvlifetracker-api"
echo ""
echo "To use a custom domain: SITE_DOMAIN=yourdomain.com sudo bash deploy-debian.sh"
echo "Verify HTTP:  curl -s http://127.0.0.1/api/health"
if [ -n "$SSL_DOMAIN" ]; then
  echo "Verify HTTPS: curl -s https://${SSL_DOMAIN}/api/health"
fi
