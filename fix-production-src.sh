#!/bin/bash
# Remove leftover rv-life-tracker files that break FullTimeRV Wizard builds.
# Run on the server: sudo bash fix-production-src.sh
# Safe to run in /opt/rvlifetracker — only deletes known orphan paths.

set -e
INSTALL_DIR="${1:-/opt/rvlifetracker}"
cd "$INSTALL_DIR"

echo "=== Cleaning stale source files in $INSTALL_DIR ==="

# Old app hooks / storage (not part of FullTimeRV Wizard)
rm -rf src/hooks
rm -f src/storage.ts src/auth.ts src/easternTime.ts src/sectionStyles.ts src/buttonStyles.ts
rm -f src/utils/tankLabel.ts
rm -f src/components/SyncBanner.tsx 2>/dev/null || true

# Old pages from rv-life-tracker
rm -f src/pages/Calendar.tsx src/pages/History.tsx src/pages/MyRV.tsx \
      src/pages/GeneralMaintenance.tsx src/pages/MaintenanceDashboard.tsx \
      src/pages/InventoryManagement.tsx src/pages/PartsLists.tsx \
      src/pages/Services.tsx src/pages/SpendTracker.tsx src/pages/Tanks.tsx \
      src/pages/Weather.tsx src/pages/Landing.tsx src/pages/ServerRequired.tsx

echo "Remaining src/pages:"
ls -1 src/pages/ 2>/dev/null || echo "(no pages dir)"

if [ -f src/hooks/useData.ts ] || [ -f src/pages/Calendar.tsx ]; then
  echo "ERROR: Some stale files could not be removed."
  exit 1
fi

echo ""
echo "=== Rebuild ==="
npm install
cd server && npm install && cd ..
npm run build

echo ""
echo "=== Restart API ==="
pm2 restart rvlifetracker-api || pm2 start server/index.js --name rvlifetracker-api

echo ""
echo "Done. Expected pages include: Inventory.tsx, Documents.tsx, Tasks.tsx"
echo "Should NOT include: Calendar.tsx, useData.ts, InventoryManagement.tsx"
