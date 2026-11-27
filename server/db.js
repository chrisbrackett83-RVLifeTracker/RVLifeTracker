import Database from 'better-sqlite3'
import path from 'path'
import { fileURLToPath } from 'url'
import { randomUUID } from 'crypto'
import 'dotenv/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_PATH = process.env.DB_PATH ?? path.join(__dirname, 'data.sqlite')

let _db = null

export function getDb() {
  if (!_db) {
    _db = new Database(DB_PATH)
    _db.pragma('journal_mode = WAL')
    _db.pragma('foreign_keys = ON')
    initSchema(_db)
    migrate(_db)
  }
  return _db
}

function migrate(db) {
  // Add group_id to parts_catalog if it doesn't exist yet (kept for backwards compat, unused)
  const cols = db.pragma('table_info(parts_catalog)').map((c) => c.name)
  if (!cols.includes('group_id')) {
    db.exec('ALTER TABLE parts_catalog ADD COLUMN group_id TEXT')
  }
  // Ensure part_categories table exists
  db.exec(`CREATE TABLE IF NOT EXISTS part_categories (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`)
  // Add utility_log_id and campground_log_id to expenses if missing
  const expCols = db.pragma('table_info(expenses)').map((c) => c.name)
  if (!expCols.includes('utility_log_id'))
    db.exec('ALTER TABLE expenses ADD COLUMN utility_log_id TEXT REFERENCES utility_logs(id) ON DELETE SET NULL')
  if (!expCols.includes('campground_log_id'))
    db.exec('ALTER TABLE expenses ADD COLUMN campground_log_id TEXT REFERENCES campground_logs(id) ON DELETE SET NULL')
  if (!expCols.includes('fuel_usage'))
    db.exec('ALTER TABLE expenses ADD COLUMN fuel_usage TEXT')
  // inventory_item_id added after inventory_items table is created below
  // Create expense_receipts table if missing
  db.exec(`CREATE TABLE IF NOT EXISTS expense_receipts (
    id TEXT PRIMARY KEY, expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL, original_name TEXT NOT NULL, mime_type TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`)
  // Add labor_cost to maintenance_tasks and maintenance_completions if missing
  const taskCols = db.pragma('table_info(maintenance_tasks)').map((c) => c.name)
  if (!taskCols.includes('labor_cost'))
    db.exec('ALTER TABLE maintenance_tasks ADD COLUMN labor_cost REAL')
  const compCols = db.pragma('table_info(maintenance_completions)').map((c) => c.name)
  if (!compCols.includes('labor_cost'))
    db.exec('ALTER TABLE maintenance_completions ADD COLUMN labor_cost REAL')
  // Add height_ft to rv_profile if missing
  const rvCols = db.pragma('table_info(rv_profile)').map((c) => c.name)
  if (!rvCols.includes('height_ft'))
    db.exec('ALTER TABLE rv_profile ADD COLUMN height_ft REAL')
  if (!rvCols.includes('manufacturer'))
    db.exec('ALTER TABLE rv_profile ADD COLUMN manufacturer TEXT')
  db.exec(`UPDATE rv_profile SET manufacturer = make WHERE manufacturer IS NULL AND make IS NOT NULL`)
  // Add purchase_quantity / purchase_unit to parts_catalog if missing
  const partCols = db.pragma('table_info(parts_catalog)').map((c) => c.name)
  if (!partCols.includes('purchase_quantity'))
    db.exec('ALTER TABLE parts_catalog ADD COLUMN purchase_quantity REAL DEFAULT 1')
  if (!partCols.includes('purchase_unit'))
    db.exec('ALTER TABLE parts_catalog ADD COLUMN purchase_unit TEXT DEFAULT \'each\'')
  // Ensure task_categories table exists
  db.exec(`CREATE TABLE IF NOT EXISTS task_categories (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec(`CREATE TABLE IF NOT EXISTS library_documents (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    description TEXT,
    related_to TEXT,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_library_docs_user ON library_documents(user_id)')
  // Inventory tracker
  db.exec(`CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    catalog_part_id TEXT REFERENCES parts_catalog(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    part_number TEXT,
    qty_on_hand REAL NOT NULL DEFAULT 0,
    qty_min REAL NOT NULL DEFAULT 1,
    qty_max REAL NOT NULL DEFAULT 5,
    unit TEXT DEFAULT 'each',
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_inventory_user ON inventory_items(user_id)')
  db.exec(`CREATE TABLE IF NOT EXISTS inventory_lists (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_inventory_lists_user ON inventory_lists(user_id)')
  const invItemCols = db.pragma('table_info(inventory_items)').map((c) => c.name)
  if (!invItemCols.includes('list_id')) {
    db.exec('ALTER TABLE inventory_items ADD COLUMN list_id TEXT REFERENCES inventory_lists(id) ON DELETE CASCADE')
    const orphanUsers = db.prepare('SELECT DISTINCT user_id FROM inventory_items WHERE list_id IS NULL').all()
    const insList = db.prepare('INSERT INTO inventory_lists (id, user_id, name) VALUES (?, ?, ?)')
    const updItems = db.prepare('UPDATE inventory_items SET list_id = ? WHERE user_id = ? AND list_id IS NULL')
    for (const { user_id } of orphanUsers) {
      const listId = randomUUID()
      insList.run(listId, user_id, 'General')
      updItems.run(listId, user_id)
    }
  }
  if (!invItemCols.includes('expense_timing'))
    db.exec("ALTER TABLE inventory_items ADD COLUMN expense_timing TEXT NOT NULL DEFAULT 'on_use'")
  if (!invItemCols.includes('unit_cost'))
    db.exec('ALTER TABLE inventory_items ADD COLUMN unit_cost REAL')
  if (!invItemCols.includes('archived_at'))
    db.exec('ALTER TABLE inventory_items ADD COLUMN archived_at TEXT')
  const expColsAfterInventory = db.pragma('table_info(expenses)').map((c) => c.name)
  if (!expColsAfterInventory.includes('inventory_item_id'))
    db.exec('ALTER TABLE expenses ADD COLUMN inventory_item_id TEXT REFERENCES inventory_items(id) ON DELETE SET NULL')
  const compPartCols = db.pragma('table_info(completion_parts)').map((c) => c.name)
  if (!compPartCols.includes('catalog_part_id'))
    db.exec('ALTER TABLE completion_parts ADD COLUMN catalog_part_id TEXT REFERENCES parts_catalog(id) ON DELETE SET NULL')
  // Ensure task_parts table exists
  db.exec(`CREATE TABLE IF NOT EXISTS task_parts (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES maintenance_tasks(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    catalog_part_id TEXT REFERENCES parts_catalog(id) ON DELETE SET NULL,
    part_name TEXT NOT NULL,
    part_number TEXT,
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_cost REAL,
    supplier TEXT,
    notes TEXT
  )`)
  db.exec(`CREATE TABLE IF NOT EXISTS service_centers (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    center_type TEXT NOT NULL DEFAULT 'local',
    contact_name TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    zip TEXT,
    specialties TEXT,
    rating INTEGER,
    used_before INTEGER NOT NULL DEFAULT 0,
    would_use_again INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_service_centers_user ON service_centers(user_id)')
  const scCols = db.pragma('table_info(service_centers)').map((c) => c.name)
  if (scCols.length) {
    const addScCol = (col, def) => { if (!scCols.includes(col)) db.exec(`ALTER TABLE service_centers ADD COLUMN ${col} ${def}`) }
    addScCol('center_type', "TEXT NOT NULL DEFAULT 'local'")
    addScCol('contact_name', 'TEXT')
    addScCol('phone', 'TEXT')
    addScCol('email', 'TEXT')
    addScCol('website', 'TEXT')
    addScCol('address', 'TEXT')
    addScCol('city', 'TEXT')
    addScCol('state', 'TEXT')
    addScCol('zip', 'TEXT')
    addScCol('specialties', 'TEXT')
    addScCol('rating', 'INTEGER')
    addScCol('used_before', 'INTEGER NOT NULL DEFAULT 0')
    addScCol('would_use_again', 'INTEGER NOT NULL DEFAULT 1')
    addScCol('notes', 'TEXT')
    addScCol('created_at', "TEXT DEFAULT (datetime('now'))")
    addScCol('updated_at', "TEXT DEFAULT (datetime('now'))")
    addScCol('linked_dealership_id', 'TEXT REFERENCES service_dealerships(id) ON DELETE SET NULL')
    addScCol('distance_miles', 'REAL')
  }
  db.exec(`CREATE TABLE IF NOT EXISTS service_technicians (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    company TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    zip TEXT,
    service_area TEXT,
    specialties TEXT,
    is_shop INTEGER NOT NULL DEFAULT 0,
    is_mobile INTEGER NOT NULL DEFAULT 0,
    rating INTEGER,
    used_before INTEGER NOT NULL DEFAULT 0,
    would_use_again INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_service_technicians_user ON service_technicians(user_id)')
  const techCols = db.pragma('table_info(service_technicians)').map((c) => c.name)
  if (!techCols.includes('is_shop'))
    db.exec('ALTER TABLE service_technicians ADD COLUMN is_shop INTEGER NOT NULL DEFAULT 0')
  if (!techCols.includes('is_mobile'))
    db.exec('ALTER TABLE service_technicians ADD COLUMN is_mobile INTEGER NOT NULL DEFAULT 0')
  if (!techCols.includes('distance_miles'))
    db.exec('ALTER TABLE service_technicians ADD COLUMN distance_miles REAL')
  if (!techCols.includes('address'))
    db.exec('ALTER TABLE service_technicians ADD COLUMN address TEXT')
  if (!techCols.includes('zip'))
    db.exec('ALTER TABLE service_technicians ADD COLUMN zip TEXT')
  db.exec(`CREATE TABLE IF NOT EXISTS service_dealerships (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    brands TEXT,
    contact_name TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    zip TEXT,
    departments TEXT,
    membership_name TEXT,
    membership_number TEXT,
    rating INTEGER,
    used_before INTEGER NOT NULL DEFAULT 0,
    would_use_again INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_service_dealerships_user ON service_dealerships(user_id)')
  const sdCols = db.pragma('table_info(service_dealerships)').map((c) => c.name)
  if (sdCols.length && !sdCols.includes('linked_center_id'))
    db.exec('ALTER TABLE service_dealerships ADD COLUMN linked_center_id TEXT REFERENCES service_centers(id) ON DELETE SET NULL')
  if (sdCols.length && !sdCols.includes('distance_miles'))
    db.exec('ALTER TABLE service_dealerships ADD COLUMN distance_miles REAL')
  if (sdCols.length && !sdCols.includes('membership_number'))
    db.exec('ALTER TABLE service_dealerships ADD COLUMN membership_number TEXT')
  if (sdCols.length && !sdCols.includes('membership_name'))
    db.exec('ALTER TABLE service_dealerships ADD COLUMN membership_name TEXT')
  if (sdCols.length && !sdCols.includes('service_type')) {
    db.exec("ALTER TABLE service_dealerships ADD COLUMN service_type TEXT NOT NULL DEFAULT 'local'")
    db.exec(`UPDATE service_dealerships
      SET service_type = (
        SELECT center_type FROM service_centers
        WHERE service_centers.id = service_dealerships.linked_center_id
      )
      WHERE linked_center_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM service_centers
          WHERE service_centers.id = service_dealerships.linked_center_id
            AND center_type IN ('local', 'multi_location', 'national')
        )`)
  }
  const legacyDealers = db.prepare("SELECT * FROM service_centers WHERE center_type = 'dealership'").all()
  if (legacyDealers.length) {
    const ins = db.prepare(`INSERT OR IGNORE INTO service_dealerships
      (id, user_id, name, brands, contact_name, phone, email, website, address, city, state, zip, departments, rating, used_before, would_use_again, notes, created_at, updated_at)
      VALUES (@id, @user_id, @name, @brands, @contact_name, @phone, @email, @website, @address, @city, @state, @zip, @departments, @rating, @used_before, @would_use_again, @notes, @created_at, @updated_at)`)
    for (const row of legacyDealers) {
      ins.run({
        id: row.id, user_id: row.user_id, name: row.name, brands: null,
        contact_name: row.contact_name, phone: row.phone, email: row.email, website: row.website,
        address: row.address, city: row.city, state: row.state, zip: row.zip,
        departments: row.specialties, rating: row.rating,
        used_before: row.used_before, would_use_again: row.would_use_again, notes: row.notes,
        created_at: row.created_at, updated_at: row.updated_at,
      })
    }
    db.prepare("DELETE FROM service_centers WHERE center_type = 'dealership'").run()
  }

  // store_type is 'online', 'online_physical', or 'location'; address fields
  // describe the primary walk-in location and stay empty for online-only stores.
  db.exec(`CREATE TABLE IF NOT EXISTS parts_stores (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    store_type TEXT NOT NULL DEFAULT 'online',
    categories TEXT,
    membership_name TEXT,
    membership_number TEXT,
    contact_name TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    zip TEXT,
    locations TEXT,
    rating INTEGER,
    distance_miles REAL,
    used_before INTEGER NOT NULL DEFAULT 0,
    would_use_again INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_parts_stores_user ON parts_stores(user_id)')
  const psCols = db.pragma('table_info(parts_stores)').map((c) => c.name)
  if (psCols.length && !psCols.includes('linked_center_id'))
    db.exec('ALTER TABLE parts_stores ADD COLUMN linked_center_id TEXT REFERENCES service_centers(id) ON DELETE SET NULL')
  if (psCols.length && !psCols.includes('linked_dealership_id'))
    db.exec('ALTER TABLE parts_stores ADD COLUMN linked_dealership_id TEXT REFERENCES service_dealerships(id) ON DELETE SET NULL')
  const scLinkCols = db.pragma('table_info(service_centers)').map((c) => c.name)
  if (scLinkCols.length && !scLinkCols.includes('linked_parts_store_id'))
    db.exec('ALTER TABLE service_centers ADD COLUMN linked_parts_store_id TEXT REFERENCES parts_stores(id) ON DELETE SET NULL')
  const sdLinkCols = db.pragma('table_info(service_dealerships)').map((c) => c.name)
  if (sdLinkCols.length && !sdLinkCols.includes('linked_parts_store_id'))
    db.exec('ALTER TABLE service_dealerships ADD COLUMN linked_parts_store_id TEXT REFERENCES parts_stores(id) ON DELETE SET NULL')
  if (psCols.length && !psCols.includes('service_type')) {
    db.exec("ALTER TABLE parts_stores ADD COLUMN service_type TEXT NOT NULL DEFAULT 'local'")
    db.exec(`UPDATE parts_stores
      SET service_type = (
        SELECT center_type FROM service_centers
        WHERE service_centers.id = parts_stores.linked_center_id
      )
      WHERE linked_center_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM service_centers
          WHERE service_centers.id = parts_stores.linked_center_id
            AND center_type IN ('local', 'multi_location', 'national')
        )`)
    db.exec(`UPDATE parts_stores
      SET service_type = (
        SELECT service_type FROM service_dealerships
        WHERE service_dealerships.id = parts_stores.linked_dealership_id
      )
      WHERE linked_center_id IS NULL
        AND linked_dealership_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM service_dealerships
          WHERE service_dealerships.id = parts_stores.linked_dealership_id
            AND service_type IN ('multi_location', 'national')
        )`)
  }

  db.exec(`CREATE TABLE IF NOT EXISTS wish_lists (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    list_type TEXT NOT NULL DEFAULT 'other',
    description TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_wish_lists_user ON wish_lists(user_id)')
  db.exec(`CREATE TABLE IF NOT EXISTS wish_list_items (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES wish_lists(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    url TEXT,
    location TEXT,
    estimated_cost REAL,
    priority TEXT NOT NULL DEFAULT 'normal',
    is_done INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS idx_wish_list_items_list ON wish_list_items(list_id)')

  // Saved checklist lists used to point at template items, so editing or
  // deleting a template changed (or erased) finished lists. Rebuild both
  // tables so each list owns a snapshot of its items.
  const runCols = db.pragma('table_info(checklist_runs)').map((c) => c.name)
  if (runCols.length && !runCols.includes('name')) {
    db.pragma('foreign_keys = OFF')
    db.exec(`
      CREATE TABLE checklist_runs_new (
        id          TEXT PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        template_id TEXT REFERENCES checklist_templates(id) ON DELETE SET NULL,
        name        TEXT,
        run_date    TEXT NOT NULL,
        completed   INTEGER NOT NULL DEFAULT 0,
        notes       TEXT,
        created_at  TEXT DEFAULT (datetime('now'))
      );
      INSERT INTO checklist_runs_new (id, user_id, template_id, name, run_date, completed, notes, created_at)
        SELECT r.id, r.user_id, r.template_id, t.name, r.run_date, r.completed, r.notes, r.created_at
        FROM checklist_runs r LEFT JOIN checklist_templates t ON t.id = r.template_id;
      DROP TABLE checklist_runs;
      ALTER TABLE checklist_runs_new RENAME TO checklist_runs;

      CREATE TABLE checklist_run_items_new (
        id          TEXT PRIMARY KEY,
        run_id      TEXT NOT NULL REFERENCES checklist_runs(id) ON DELETE CASCADE,
        item_id     TEXT,
        label       TEXT NOT NULL,
        notes       TEXT,
        sort_order  INTEGER DEFAULT 0,
        checked     INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO checklist_run_items_new (id, run_id, item_id, label, notes, sort_order, checked)
        SELECT ri.id, ri.run_id, ri.item_id, COALESCE(ci.label, 'Item'), ci.notes, COALESCE(ci.sort_order, 0), ri.checked
        FROM checklist_run_items ri LEFT JOIN checklist_items ci ON ci.id = ri.item_id;
      DROP TABLE checklist_run_items;
      ALTER TABLE checklist_run_items_new RENAME TO checklist_run_items;
    `)
    db.pragma('foreign_keys = ON')
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_chklst_run_items_run ON checklist_run_items(run_id)')

  db.exec(`CREATE TABLE IF NOT EXISTS blog_posts (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    excerpt TEXT,
    content TEXT NOT NULL,
    is_published INTEGER NOT NULL DEFAULT 0,
    published_at TEXT,
    author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`)
  seedBlogPostsIfEmpty(db)
  embedTankBlogImages(db)
}

const TANK_POST_CONTENT = `![RV connected to sewer at a full-hookup campsite](/uploads/blog/rv-sewer-hookup-campsite.png)

If you live in your RV full time, your waste system works overtime. Unlike a weekend warrior who dumps every few trips, you're cycling these tanks weekly — sometimes more. That means buildup happens faster and the margin for neglect is much smaller. Here's how to do it right.

Your black tank handles toilet waste only. The biggest enemy here is not enough water, which causes solid waste to pyramid at the inlet and dry into a near-concrete mass that blocks sensors and restricts drainage. Your gray tank handles sink and shower water. It sounds cleaner, but grease, soap scum, and food particles build a thick, foul-smelling biofilm on tank walls. Many full-timers are shocked the first time they smell a neglected gray tank — it rivals the black.

![RV black tank pull valve in the closed position](/uploads/blog/rv-pull-valve-closeup.png)

Never leave your black tank valve open when connected to full hookups. It seems convenient, but when liquids drain away instantly, solids stay behind and dry out. Within weeks you'll have a pyramid buildup that no chemical will fully dissolve. Keep the black valve closed until the tank is at least two-thirds full, then dump. The same goes for the gray tank — letting it build up gives you enough water volume to properly flush your sewer hose after the black tank drains.

Use this dump sequence every time: connect your sewer hose securely; open the black tank valve first (fully, not halfway); flush the tank using the built-in rinse port or a wand through the toilet until water runs clear (3–5 minutes); close the black valve; open the gray valve so it rinses the hose as it drains; close the gray valve; add fresh water and treatment back into the black tank through the toilet. Always black first, gray second.

![RV black and gray tank treatment products](/uploads/blog/rv-tank-treatment-products.png)

Enzyme-based treatments (Happy Campers, Unique RV Digest-It) are the best choice for full-timers. Live bacteria actively break down solid waste rather than just masking odors. They work best with plenty of water and without large amounts of antibacterial soap killing the bacteria you're cultivating. Avoid bleach, heavy antibacterial soaps, and formaldehyde-based blue chemicals — they degrade tank seals over time and kill beneficial bacteria.

Once a month after your normal dump, leave a few gallons of water in the black tank, add a tank cleaning treatment or a DIY mix of water softener and a small amount of dish soap, and drive around so it sloshes against all walls. Let it sit overnight if possible, then dump and flush again. For the gray tank, fill it as full as practical before your monthly dump, add two cups of Dawn dish soap, let it sit, then dump. This breaks up the biofilm layer on the walls.

Every dump: follow the proper sequence, flush the black tank, and add treatment. Monthly: deep clean both tanks and check sensor probes. Annually: clear roof vent pipes and inspect drain P-traps. Your tanks will thank you — and so will your nose.`

const SEED_BLOG_POSTS = [
  {
    slug: 'service-black-gray-tanks-full-timer',
    title: "How to Properly Service Your Black & Gray Tanks (The Full-Timer's Way)",
    date: '2026-07-15',
    excerpt:
      "Full-timers cycle waste tanks weekly — sometimes more. Here's the dump sequence, treatment choices, and monthly deep-clean routine that keeps sensors accurate and odors down.",
    content: TANK_POST_CONTENT,
  },
  {
    slug: 'welcome-to-fulltimerv-wizard',
    title: 'Welcome to FullTimeRV Wizard',
    date: '2026-05-01',
    excerpt: 'An introduction to what FullTimeRV Wizard can do for you and your RV lifestyle.',
    body: [
      'Whether you are new to full-time RV life or a seasoned road warrior, staying organized is half the battle. FullTimeRV Wizard helps you keep maintenance, finances, and travel records in one secure place.',
      'Sign up for a free account and use the setup wizard to enter your RV details. From there, explore maintenance tasks, campground logs, budget tracking, and inventory — all designed around how RVers actually live.',
      'Check back here for tips, updates, and stories from the road. We will add new articles and videos over time.',
    ],
  },
]

function seedBlogPostsIfEmpty(db) {
  const { n } = db.prepare('SELECT COUNT(*) as n FROM blog_posts').get()
  if (n > 0) return
  const ins = db.prepare(`INSERT INTO blog_posts
    (id, slug, title, excerpt, content, is_published, published_at, created_at, updated_at)
    VALUES (@id, @slug, @title, @excerpt, @content, 1, @published_at, @created_at, @updated_at)`)
  for (const post of SEED_BLOG_POSTS) {
    const ts = `${post.date}T12:00:00.000Z`
    ins.run({
      id: randomUUID(),
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      content: post.content ?? post.body.join('\n\n'),
      published_at: ts,
      created_at: ts,
      updated_at: ts,
    })
  }
}

function embedTankBlogImages(db) {
  const row = db.prepare('SELECT id, content FROM blog_posts WHERE slug = ?').get('service-black-gray-tanks-full-timer')
  if (!row || row.content.includes('/uploads/blog/')) return
  db.prepare(`UPDATE blog_posts SET content = @content, updated_at = datetime('now') WHERE id = @id`).run({
    id: row.id,
    content: TANK_POST_CONTENT,
  })
}

function initSchema(db) {
  db.exec(`
    -- ── Auth ──────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      email         TEXT    UNIQUE NOT NULL,
      password_hash TEXT    NOT NULL,
      setup_complete INTEGER NOT NULL DEFAULT 0,
      created_at    TEXT    DEFAULT (datetime('now'))
    );

    -- ── RV Profile ────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS rv_profile (
      id              TEXT PRIMARY KEY,
      user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      nickname        TEXT,
      make            TEXT,
      model           TEXT,
      year            INTEGER,
      vin             TEXT,
      rv_type         TEXT,
      length_ft       REAL,
      height_ft       REAL,
      gvwr_lbs        INTEGER,
      slide_count     INTEGER,
      axle_count      INTEGER,
      tire_size       TEXT,
      hitch_type      TEXT,
      engine_type     TEXT,
      fuel_type       TEXT,
      insurance_co    TEXT,
      policy_number   TEXT,
      policy_expiry   TEXT,
      notes           TEXT,
      created_at      TEXT DEFAULT (datetime('now')),
      updated_at      TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rv_appliances (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      make        TEXT,
      model       TEXT,
      serial_num  TEXT,
      installed   TEXT,
      notes       TEXT
    );

    -- ── Maintenance ───────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS maintenance_tasks (
      id            TEXT PRIMARY KEY,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title         TEXT NOT NULL,
      description   TEXT,
      category      TEXT NOT NULL DEFAULT 'other',
      cadence       TEXT NOT NULL DEFAULT 'monthly',
      season        TEXT,
      schedule_type TEXT NOT NULL DEFAULT 'recurring',
      frequency_days INTEGER,
      next_due_date TEXT,
      estimated_cost REAL,
      labor_cost    REAL,
      notes         TEXT,
      is_active     INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT DEFAULT (datetime('now')),
      updated_at    TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS maintenance_completions (
      id            TEXT PRIMARY KEY,
      task_id       TEXT REFERENCES maintenance_tasks(id) ON DELETE SET NULL,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title         TEXT NOT NULL,
      category      TEXT,
      completed_date TEXT NOT NULL,
      notes         TEXT,
      total_cost    REAL,
      labor_cost    REAL,
      created_at    TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS task_parts (
      id            TEXT PRIMARY KEY,
      task_id       TEXT NOT NULL REFERENCES maintenance_tasks(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      catalog_part_id TEXT REFERENCES parts_catalog(id) ON DELETE SET NULL,
      part_name     TEXT NOT NULL,
      part_number   TEXT,
      quantity      INTEGER NOT NULL DEFAULT 1,
      unit_cost     REAL,
      supplier      TEXT,
      notes         TEXT
    );

    CREATE TABLE IF NOT EXISTS completion_parts (
      id            TEXT PRIMARY KEY,
      completion_id TEXT NOT NULL REFERENCES maintenance_completions(id) ON DELETE CASCADE,
      part_name     TEXT NOT NULL,
      part_number   TEXT,
      quantity      INTEGER NOT NULL DEFAULT 1,
      unit_cost     REAL,
      supplier      TEXT,
      notes         TEXT
    );

    CREATE TABLE IF NOT EXISTS part_groups (
      id         TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name       TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parts_catalog (
      id            TEXT PRIMARY KEY,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      group_id      TEXT REFERENCES part_groups(id) ON DELETE SET NULL,
      name          TEXT NOT NULL,
      part_number   TEXT,
      description   TEXT,
      category      TEXT DEFAULT 'other',
      supplier      TEXT,
      last_purchase_price REAL,
      purchase_quantity   REAL DEFAULT 1,
      purchase_unit       TEXT DEFAULT 'each',
      purchase_url  TEXT,
      notes         TEXT,
      created_at    TEXT DEFAULT (datetime('now')),
      updated_at    TEXT DEFAULT (datetime('now'))
    );

    -- ── Campground Log ────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS campground_logs (
      id              TEXT PRIMARY KEY,
      user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name            TEXT NOT NULL,
      city            TEXT,
      state           TEXT,
      site_number     TEXT,
      site_type       TEXT,
      hookups         TEXT,
      arrived_date    TEXT NOT NULL,
      departed_date   TEXT,
      nightly_rate    REAL,
      total_cost      REAL,
      overall_rating  INTEGER,
      wifi_rating     INTEGER,
      amenities       TEXT,
      notes           TEXT,
      created_at      TEXT DEFAULT (datetime('now'))
    );

    -- ── Mileage & Travel ──────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS travel_logs (
      id              TEXT PRIMARY KEY,
      user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      travel_date     TEXT NOT NULL,
      from_location   TEXT,
      to_location     TEXT NOT NULL,
      miles           REAL,
      fuel_gallons    REAL,
      fuel_cost       REAL,
      fuel_price_per_gal REAL,
      odometer_start  INTEGER,
      odometer_end    INTEGER,
      drive_time_hrs  REAL,
      road_conditions TEXT,
      notes           TEXT,
      created_at      TEXT DEFAULT (datetime('now'))
    );

    -- ── Utilities ─────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS utility_logs (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      log_date    TEXT NOT NULL,
      util_type   TEXT NOT NULL,
      amount      REAL NOT NULL,
      unit        TEXT,
      cost        REAL,
      location    TEXT,
      notes       TEXT,
      created_at  TEXT DEFAULT (datetime('now'))
    );

    -- ── Budget & Finances ─────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS budget_categories (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      type        TEXT NOT NULL DEFAULT 'expense',
      color       TEXT,
      sort_order  INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS budget_targets (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES budget_categories(id) ON DELETE CASCADE,
      month       TEXT NOT NULL,
      amount      REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS budget_transactions (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES budget_categories(id) ON DELETE SET NULL,
      description TEXT NOT NULL,
      amount      REAL NOT NULL,
      type        TEXT NOT NULL DEFAULT 'expense',
      txn_date    TEXT NOT NULL,
      vendor      TEXT,
      notes       TEXT,
      created_at  TEXT DEFAULT (datetime('now'))
    );

    -- ── Checklists ────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS checklist_templates (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      description TEXT,
      template_type TEXT DEFAULT 'custom',
      created_at  TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS checklist_items (
      id          TEXT PRIMARY KEY,
      template_id TEXT NOT NULL REFERENCES checklist_templates(id) ON DELETE CASCADE,
      label       TEXT NOT NULL,
      notes       TEXT,
      sort_order  INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS checklist_runs (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      template_id TEXT REFERENCES checklist_templates(id) ON DELETE SET NULL,
      name        TEXT,
      run_date    TEXT NOT NULL,
      completed   INTEGER NOT NULL DEFAULT 0,
      notes       TEXT,
      created_at  TEXT DEFAULT (datetime('now'))
    );

    -- Lists keep their own copy of each item so editing or deleting a
    -- template never changes a saved list.
    CREATE TABLE IF NOT EXISTS checklist_run_items (
      id          TEXT PRIMARY KEY,
      run_id      TEXT NOT NULL REFERENCES checklist_runs(id) ON DELETE CASCADE,
      item_id     TEXT,
      label       TEXT NOT NULL,
      notes       TEXT,
      sort_order  INTEGER DEFAULT 0,
      checked     INTEGER NOT NULL DEFAULT 0
    );

    -- Expenses (standalone) ───────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS expenses (
      id            TEXT PRIMARY KEY,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      completion_id TEXT REFERENCES maintenance_completions(id) ON DELETE SET NULL,
      description   TEXT NOT NULL,
      amount        REAL NOT NULL,
      category      TEXT DEFAULT 'other',
      expense_date  TEXT NOT NULL,
      vendor        TEXT,
      notes         TEXT,
      created_at    TEXT DEFAULT (datetime('now'))
    );

    -- ── Expense Receipts ──────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS expense_receipts (
      id            TEXT PRIMARY KEY,
      expense_id    TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename      TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type     TEXT,
      created_at    TEXT DEFAULT (datetime('now'))
    );

    -- ── Part Files ────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS part_images (
      id            TEXT PRIMARY KEY,
      part_id       TEXT NOT NULL REFERENCES parts_catalog(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename      TEXT NOT NULL,
      original_name TEXT NOT NULL,
      created_at    TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS part_documents (
      id            TEXT PRIMARY KEY,
      part_id       TEXT NOT NULL REFERENCES parts_catalog(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename      TEXT NOT NULL,
      original_name TEXT NOT NULL,
      doc_type      TEXT,
      created_at    TEXT DEFAULT (datetime('now'))
    );

    -- ── Indexes ───────────────────────────────────────────────────────────────
    CREATE INDEX IF NOT EXISTS idx_tasks_user       ON maintenance_tasks(user_id);
    CREATE INDEX IF NOT EXISTS idx_completions_user ON maintenance_completions(user_id);
    CREATE INDEX IF NOT EXISTS idx_campgrounds_user ON campground_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_travel_user      ON travel_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_utilities_user   ON utility_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_btxn_user        ON budget_transactions(user_id);
    CREATE INDEX IF NOT EXISTS idx_chklst_user      ON checklist_templates(user_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_user    ON expenses(user_id);
    CREATE INDEX IF NOT EXISTS idx_parts_user       ON parts_catalog(user_id);
  `)
}

// ─────────────────────────────────────────────────────────────────────────────
// Users
// ─────────────────────────────────────────────────────────────────────────────
export function createUser(email, passwordHash) {
  return getDb().prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, passwordHash)
}
export function getUserByEmail(email) {
  return getDb().prepare('SELECT * FROM users WHERE email = ?').get(email)
}
export function getUserById(id) {
  return getDb().prepare('SELECT id, email, setup_complete, created_at FROM users WHERE id = ?').get(id)
}
export function markSetupComplete(userId) {
  return getDb().prepare('UPDATE users SET setup_complete = 1 WHERE id = ?').run(userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// RV Profile
// ─────────────────────────────────────────────────────────────────────────────
export function getRVProfile(userId) {
  return getDb().prepare('SELECT * FROM rv_profile WHERE user_id = ?').get(userId)
}
export function upsertRVProfile(data) {
  const db = getDb()
  const FIELDS = ['nickname','manufacturer','make','model','year','vin','rv_type','length_ft','height_ft','gvwr_lbs',
    'slide_count','axle_count','tire_size','hitch_type','engine_type','fuel_type',
    'insurance_co','policy_number','policy_expiry','notes']
  // Build a clean row — every field present, undefined → null
  const row = { id: data.id, user_id: data.user_id }
  for (const f of FIELDS) row[f] = data[f] !== undefined ? (data[f] ?? null) : null

  const existing = db.prepare('SELECT id FROM rv_profile WHERE user_id = ?').get(data.user_id)
  if (existing) {
    const sets = FIELDS.map((k) => `${k} = @${k}`)
    sets.push("updated_at = datetime('now')")
    db.prepare(`UPDATE rv_profile SET ${sets.join(', ')} WHERE user_id = @user_id`).run({ ...row, user_id: data.user_id })
    return getRVProfile(data.user_id)
  }
  const cols = ['id', 'user_id', ...FIELDS]
  db.prepare(`INSERT INTO rv_profile (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`).run(row)
  return getRVProfile(data.user_id)
}

export function getAppliances(userId) {
  return getDb().prepare('SELECT * FROM rv_appliances WHERE user_id = ? ORDER BY name').all(userId)
}
export function createAppliance(a) {
  getDb().prepare('INSERT INTO rv_appliances (id,user_id,name,make,model,serial_num,installed,notes) VALUES (@id,@user_id,@name,@make,@model,@serial_num,@installed,@notes)').run(a)
  return getDb().prepare('SELECT * FROM rv_appliances WHERE id = ?').get(a.id)
}
export function updateAppliance(id, userId, fields) {
  const allowed = ['name','make','model','serial_num','installed','notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return
  getDb().prepare(`UPDATE rv_appliances SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
}
export function deleteAppliance(id, userId) {
  return getDb().prepare('DELETE FROM rv_appliances WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Maintenance Tasks
// ─────────────────────────────────────────────────────────────────────────────
export function getTasks(userId) {
  return getDb().prepare('SELECT * FROM maintenance_tasks WHERE user_id = ? ORDER BY next_due_date ASC, title ASC').all(userId)
}
export function getTask(id, userId) {
  return getDb().prepare('SELECT * FROM maintenance_tasks WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createTask(task) {
  getDb().prepare(`INSERT INTO maintenance_tasks
    (id,user_id,title,description,category,cadence,season,schedule_type,frequency_days,next_due_date,estimated_cost,notes,is_active)
    VALUES (@id,@user_id,@title,@description,@category,@cadence,@season,@schedule_type,@frequency_days,@next_due_date,@estimated_cost,@notes,@is_active)`).run(task)
  return getTask(task.id, task.user_id)
}
export function updateTask(id, userId, fields) {
  const allowed = ['title','description','category','cadence','season','schedule_type','frequency_days','next_due_date','notes','is_active','labor_cost']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getTask(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE maintenance_tasks SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getTask(id, userId)
}
export function deleteTask(id, userId) {
  return getDb().prepare('DELETE FROM maintenance_tasks WHERE id = ? AND user_id = ?').run(id, userId)
}
export function getTaskParts(taskId) {
  return getDb().prepare('SELECT * FROM task_parts WHERE task_id = ? ORDER BY rowid').all(taskId)
}
export function replaceTaskParts(taskId, userId, parts) {
  const db = getDb()
  const del = db.prepare('DELETE FROM task_parts WHERE task_id = ?')
  const ins = db.prepare(`INSERT INTO task_parts
    (id,task_id,user_id,catalog_part_id,part_name,part_number,quantity,unit_cost,supplier,notes)
    VALUES (@id,@task_id,@user_id,@catalog_part_id,@part_name,@part_number,@quantity,@unit_cost,@supplier,@notes)`)
  db.transaction(() => {
    del.run(taskId)
    for (const p of parts) ins.run({ ...p, task_id: taskId, user_id: userId })
  })()
}

// ─────────────────────────────────────────────────────────────────────────────
// Completions
// ─────────────────────────────────────────────────────────────────────────────
export function getCompletions(userId, { limit = 100, offset = 0, taskId } = {}) {
  const db = getDb()
  if (taskId) return db.prepare('SELECT * FROM maintenance_completions WHERE user_id = ? AND task_id = ? ORDER BY completed_date DESC LIMIT ? OFFSET ?').all(userId, taskId, limit, offset)
  return db.prepare('SELECT * FROM maintenance_completions WHERE user_id = ? ORDER BY completed_date DESC LIMIT ? OFFSET ?').all(userId, limit, offset)
}
export function getCompletion(id, userId) {
  return getDb().prepare('SELECT * FROM maintenance_completions WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createCompletion(c) {
  getDb().prepare('INSERT INTO maintenance_completions (id,task_id,user_id,title,category,completed_date,notes,total_cost,labor_cost) VALUES (@id,@task_id,@user_id,@title,@category,@completed_date,@notes,@total_cost,@labor_cost)').run({labor_cost: null, ...c})
  return getCompletion(c.id, c.user_id)
}
export function updateCompletion(id, userId, fields) {
  const allowed = ['title','category','completed_date','notes','total_cost','labor_cost']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getCompletion(id, userId)
  getDb().prepare(`UPDATE maintenance_completions SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getCompletion(id, userId)
}
export function deleteCompletion(id, userId) {
  return getDb().prepare('DELETE FROM maintenance_completions WHERE id = ? AND user_id = ?').run(id, userId)
}
export function getCompletionParts(completionId) {
  return getDb().prepare('SELECT * FROM completion_parts WHERE completion_id = ? ORDER BY part_name').all(completionId)
}
export function replaceCompletionParts(completionId, parts) {
  const db = getDb()
  const del = db.prepare('DELETE FROM completion_parts WHERE completion_id = ?')
  const ins = db.prepare(`INSERT INTO completion_parts
    (id, completion_id, catalog_part_id, part_name, part_number, quantity, unit_cost, supplier, notes)
    VALUES (@id, @completion_id, @catalog_part_id, @part_name, @part_number, @quantity, @unit_cost, @supplier, @notes)`)
  db.transaction(() => { del.run(completionId); for (const p of parts) ins.run(p) })()
}

function aggregateCatalogParts(parts) {
  const map = new Map()
  for (const p of parts ?? []) {
    if (!p.catalog_part_id) continue
    const qty = Number(p.quantity) || 0
    map.set(p.catalog_part_id, (map.get(p.catalog_part_id) ?? 0) + qty)
  }
  return map
}

/** Adjust inventory when completion parts change. Positive delta restores stock; negative deducts. */
export function syncInventoryFromCompletionChange(userId, oldParts, newParts, opts = {}) {
  const { completionId = null, completedDate = null, title = null } = opts
  const oldMap = aggregateCatalogParts(oldParts)
  const newMap = aggregateCatalogParts(newParts)
  const allIds = new Set([...oldMap.keys(), ...newMap.keys()])
  if (!allIds.size) return { expenses: [] }
  const db = getDb()
  const adj = db.prepare(`
    UPDATE inventory_items
    SET qty_on_hand = MAX(0, qty_on_hand + @delta), updated_at = datetime('now')
    WHERE user_id = @user_id AND catalog_part_id = @catalog_part_id AND archived_at IS NULL
  `)
  const getOnUseItems = db.prepare(`
    SELECT i.*, p.last_purchase_price, p.purchase_quantity
    FROM inventory_items i
    LEFT JOIN parts_catalog p ON p.id = i.catalog_part_id
    WHERE i.user_id = ? AND i.catalog_part_id = ? AND i.expense_timing = 'on_use' AND i.archived_at IS NULL
    ORDER BY i.created_at ASC
  `)
  const createdExpenses = []

  db.transaction(() => {
    for (const catalogPartId of allIds) {
      const delta = (oldMap.get(catalogPartId) ?? 0) - (newMap.get(catalogPartId) ?? 0)
      if (delta !== 0) adj.run({ user_id: userId, catalog_part_id: catalogPartId, delta })

      const qtyUsed = (newMap.get(catalogPartId) ?? 0) - (oldMap.get(catalogPartId) ?? 0)
      if (qtyUsed <= 0 || !completionId || !completedDate) continue

      const item = getOnUseItems.get(userId, catalogPartId)
      if (!item) continue

      const unitCost = resolveInventoryUnitCost(item)
      if (unitCost == null || unitCost <= 0) continue

      const amount = qtyUsed * unitCost
      if (amount <= 0) continue

      const expense = {
        id: randomUUID(),
        user_id: userId,
        completion_id: completionId,
        inventory_item_id: item.id,
        description: `${item.name} (inventory used)`,
        amount,
        category: 'other',
        expense_date: completedDate,
        vendor: null,
        notes: title ? `Used in: ${title}` : 'Inventory usage expense',
      }
      createExpense(expense)
      createdExpenses.push(expense)
    }
  })()

  return { expenses: createdExpenses }
}

function resolveInventoryUnitCost(item) {
  if (item.unit_cost != null && item.unit_cost > 0) return item.unit_cost
  if (item.last_purchase_price != null && item.purchase_quantity > 0) {
    return item.last_purchase_price / item.purchase_quantity
  }
  return null
}

// ─────────────────────────────────────────────────────────────────────────────
// Inventory Lists
// ─────────────────────────────────────────────────────────────────────────────
export function ensureDefaultInventoryList(userId) {
  const existing = getDb().prepare('SELECT id FROM inventory_lists WHERE user_id = ? ORDER BY created_at ASC LIMIT 1').get(userId)
  if (existing) return existing.id
  const id = randomUUID()
  getDb().prepare('INSERT INTO inventory_lists (id, user_id, name) VALUES (?, ?, ?)').run(id, userId, 'General')
  return id
}

export function getInventoryLists(userId) {
  ensureDefaultInventoryList(userId)
  return getDb().prepare(`
    SELECT l.*,
      COUNT(i.id) AS item_count,
      COALESCE(SUM(CASE WHEN i.qty_on_hand <= 0 OR i.qty_on_hand < i.qty_min THEN 1 ELSE 0 END), 0) AS low_count
    FROM inventory_lists l
    LEFT JOIN inventory_items i ON i.list_id = l.id AND i.archived_at IS NULL
    WHERE l.user_id = ?
    GROUP BY l.id
    ORDER BY l.name COLLATE NOCASE
  `).all(userId)
}

export function getInventoryList(id, userId) {
  return getDb().prepare('SELECT * FROM inventory_lists WHERE id = ? AND user_id = ?').get(id, userId)
}

export function createInventoryList(list) {
  getDb().prepare('INSERT INTO inventory_lists (id, user_id, name, description) VALUES (@id, @user_id, @name, @description)').run(list)
  return getInventoryList(list.id, list.user_id)
}

export function updateInventoryList(id, userId, fields) {
  const sets = Object.keys(fields).map((k) => `${k} = @${k}`)
  if (!sets.length) return getInventoryList(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE inventory_lists SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({ ...fields, id, user_id: userId })
  return getInventoryList(id, userId)
}

export function deleteInventoryList(id, userId) {
  const count = getDb().prepare('SELECT COUNT(*) AS n FROM inventory_lists WHERE user_id = ?').get(userId).n
  if (count <= 1) return { ok: false, error: 'Cannot delete your only inventory list' }
  return getDb().prepare('DELETE FROM inventory_lists WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Inventory
// ─────────────────────────────────────────────────────────────────────────────
const INVENTORY_SELECT = `
  SELECT i.*, p.purchase_url, p.supplier AS catalog_supplier, l.name AS list_name,
    pi.filename AS preview_image
  FROM inventory_items i
  LEFT JOIN parts_catalog p ON p.id = i.catalog_part_id
  LEFT JOIN inventory_lists l ON l.id = i.list_id
  LEFT JOIN (
    SELECT part_id, filename FROM part_images
    WHERE rowid IN (SELECT MIN(rowid) FROM part_images GROUP BY part_id)
  ) pi ON pi.part_id = i.catalog_part_id
`

export function getInventoryItems(userId, listId = null) {
  if (listId) {
    return getDb().prepare(`${INVENTORY_SELECT} WHERE i.user_id = ? AND i.list_id = ? AND i.archived_at IS NULL ORDER BY i.name COLLATE NOCASE`).all(userId, listId)
  }
  return getDb().prepare(`${INVENTORY_SELECT} WHERE i.user_id = ? AND i.archived_at IS NULL ORDER BY l.name COLLATE NOCASE, i.name COLLATE NOCASE`).all(userId)
}
export function getArchivedInventoryItems(userId, listId = null) {
  if (listId) {
    return getDb().prepare(`${INVENTORY_SELECT} WHERE i.user_id = ? AND i.list_id = ? AND i.archived_at IS NOT NULL ORDER BY i.archived_at DESC, i.name COLLATE NOCASE`).all(userId, listId)
  }
  return getDb().prepare(`${INVENTORY_SELECT} WHERE i.user_id = ? AND i.archived_at IS NOT NULL ORDER BY i.archived_at DESC, l.name COLLATE NOCASE, i.name COLLATE NOCASE`).all(userId)
}
export function getInventoryItem(id, userId) {
  return getDb().prepare(`${INVENTORY_SELECT} WHERE i.id = ? AND i.user_id = ?`).get(id, userId)
}
export function getLowStockItems(userId, listId = null) {
  if (listId) {
    return getDb().prepare(`${INVENTORY_SELECT} WHERE i.user_id = ? AND i.list_id = ? AND i.archived_at IS NULL AND (i.qty_on_hand <= 0 OR i.qty_on_hand < i.qty_min) ORDER BY (i.qty_on_hand - i.qty_min) ASC, i.name COLLATE NOCASE`).all(userId, listId)
  }
  return getDb().prepare(`${INVENTORY_SELECT} WHERE i.user_id = ? AND i.archived_at IS NULL AND (i.qty_on_hand <= 0 OR i.qty_on_hand < i.qty_min) ORDER BY l.name COLLATE NOCASE, (i.qty_on_hand - i.qty_min) ASC, i.name COLLATE NOCASE`).all(userId)
}
export function createInventoryItem(item) {
  getDb().prepare(`INSERT INTO inventory_items
    (id, user_id, list_id, catalog_part_id, name, part_number, qty_on_hand, qty_min, qty_max, unit, notes, expense_timing, unit_cost)
    VALUES (@id, @user_id, @list_id, @catalog_part_id, @name, @part_number, @qty_on_hand, @qty_min, @qty_max, @unit, @notes, @expense_timing, @unit_cost)`).run({
    expense_timing: 'on_use',
    unit_cost: null,
    ...item,
  })
  return getInventoryItem(item.id, item.user_id)
}
export function updateInventoryItem(id, userId, fields) {
  const sets = Object.keys(fields).map((k) => `${k} = @${k}`)
  if (!sets.length) return getInventoryItem(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE inventory_items SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({ ...fields, id, user_id: userId })
  return getInventoryItem(id, userId)
}
export function archiveInventoryItem(id, userId) {
  getDb().prepare(`UPDATE inventory_items SET archived_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND user_id = ? AND archived_at IS NULL`).run(id, userId)
  return getInventoryItem(id, userId)
}
export function deleteInventoryItem(id, userId) {
  return getDb().prepare('DELETE FROM inventory_items WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Wish Lists
// ─────────────────────────────────────────────────────────────────────────────
const WISH_LIST_TYPES = new Set(['rv_item', 'campground', 'trip', 'gear', 'other'])

export function normalizeWishListType(type) {
  const t = String(type ?? 'other').toLowerCase()
  return WISH_LIST_TYPES.has(t) ? t : 'other'
}

export function getWishLists(userId) {
  return getDb().prepare(`
    SELECT l.*,
      COUNT(i.id) AS item_count,
      COALESCE(SUM(CASE WHEN i.is_done = 0 THEN 1 ELSE 0 END), 0) AS open_count
    FROM wish_lists l
    LEFT JOIN wish_list_items i ON i.list_id = l.id
    WHERE l.user_id = ?
    GROUP BY l.id
    ORDER BY l.name COLLATE NOCASE
  `).all(userId)
}

export function getWishList(id, userId) {
  return getDb().prepare('SELECT * FROM wish_lists WHERE id = ? AND user_id = ?').get(id, userId)
}

export function createWishList(list) {
  getDb().prepare(`INSERT INTO wish_lists (id, user_id, name, list_type, description)
    VALUES (@id, @user_id, @name, @list_type, @description)`).run({
    ...list,
    list_type: normalizeWishListType(list.list_type),
    description: list.description ?? null,
  })
  return getWishList(list.id, list.user_id)
}

export function updateWishList(id, userId, fields) {
  const allowed = ['name', 'list_type', 'description']
  const params = { id, user_id: userId }
  const sets = []
  for (const key of allowed) {
    if (fields[key] === undefined) continue
    if (key === 'list_type') params.list_type = normalizeWishListType(fields.list_type)
    else if (key === 'description') params.description = fields.description?.trim() || null
    else if (key === 'name') params.name = fields.name.trim()
    sets.push(`${key} = @${key}`)
  }
  if (!sets.length) return getWishList(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE wish_lists SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run(params)
  return getWishList(id, userId)
}

export function deleteWishList(id, userId) {
  return getDb().prepare('DELETE FROM wish_lists WHERE id = ? AND user_id = ?').run(id, userId)
}

export function getWishListItems(userId, listId = null) {
  if (listId) {
    return getDb().prepare(`
      SELECT i.*, l.name AS list_name, l.list_type
      FROM wish_list_items i
      JOIN wish_lists l ON l.id = i.list_id
      WHERE i.user_id = ? AND i.list_id = ?
      ORDER BY i.is_done ASC, i.sort_order ASC, i.title COLLATE NOCASE
    `).all(userId, listId)
  }
  return getDb().prepare(`
    SELECT i.*, l.name AS list_name, l.list_type
    FROM wish_list_items i
    JOIN wish_lists l ON l.id = i.list_id
    WHERE i.user_id = ?
    ORDER BY l.name COLLATE NOCASE, i.is_done ASC, i.sort_order ASC, i.title COLLATE NOCASE
  `).all(userId)
}

export function getWishListItem(id, userId) {
  return getDb().prepare(`
    SELECT i.*, l.name AS list_name, l.list_type
    FROM wish_list_items i
    JOIN wish_lists l ON l.id = i.list_id
    WHERE i.id = ? AND i.user_id = ?
  `).get(id, userId)
}

export function createWishListItem(item) {
  getDb().prepare(`INSERT INTO wish_list_items
    (id, list_id, user_id, title, description, url, location, estimated_cost, priority, is_done, notes, sort_order)
    VALUES (@id, @list_id, @user_id, @title, @description, @url, @location, @estimated_cost, @priority, @is_done, @notes, @sort_order)`).run({
    ...item,
    description: item.description ?? null,
    url: item.url ?? null,
    location: item.location ?? null,
    estimated_cost: item.estimated_cost ?? null,
    priority: item.priority ?? 'normal',
    is_done: item.is_done ? 1 : 0,
    notes: item.notes ?? null,
    sort_order: item.sort_order ?? 0,
  })
  return getWishListItem(item.id, item.user_id)
}

export function updateWishListItem(id, userId, fields) {
  const allowed = ['list_id', 'title', 'description', 'url', 'location', 'estimated_cost', 'priority', 'is_done', 'notes', 'sort_order']
  const params = { id, user_id: userId }
  const sets = []
  for (const key of allowed) {
    if (fields[key] === undefined) continue
    params[key] = fields[key]
    sets.push(`${key} = @${key}`)
  }
  if (!sets.length) return getWishListItem(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE wish_list_items SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run(params)
  return getWishListItem(id, userId)
}

export function deleteWishListItem(id, userId) {
  return getDb().prepare('DELETE FROM wish_list_items WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Part Categories
// ─────────────────────────────────────────────────────────────────────────────
export function getPartCategories(userId) {
  return getDb().prepare('SELECT * FROM part_categories WHERE user_id = ? ORDER BY name').all(userId)
}
export function createPartCategory(c) {
  getDb().prepare('INSERT INTO part_categories (id,user_id,name) VALUES (@id,@user_id,@name)').run(c)
  return getDb().prepare('SELECT * FROM part_categories WHERE id = ?').get(c.id)
}
export function updatePartCategory(id, userId, name) {
  getDb().prepare('UPDATE part_categories SET name = ? WHERE id = ? AND user_id = ?').run(name, id, userId)
  return getDb().prepare('SELECT * FROM part_categories WHERE id = ?').get(id)
}
export function deletePartCategory(id, userId) {
  return getDb().prepare('DELETE FROM part_categories WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Task Categories
// ─────────────────────────────────────────────────────────────────────────────
export function getTaskCategories(userId) {
  return getDb().prepare('SELECT * FROM task_categories WHERE user_id = ? ORDER BY name').all(userId)
}
export function createTaskCategory(c) {
  getDb().prepare('INSERT INTO task_categories (id,user_id,name) VALUES (@id,@user_id,@name)').run(c)
  return getDb().prepare('SELECT * FROM task_categories WHERE id = ?').get(c.id)
}
export function updateTaskCategory(id, userId, name) {
  getDb().prepare('UPDATE task_categories SET name = ? WHERE id = ? AND user_id = ?').run(name, id, userId)
  return getDb().prepare('SELECT * FROM task_categories WHERE id = ?').get(id)
}
export function deleteTaskCategory(id, userId) {
  return getDb().prepare('DELETE FROM task_categories WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Parts Catalog
// ─────────────────────────────────────────────────────────────────────────────
const PART_PREVIEW_JOIN = `
  LEFT JOIN (
    SELECT part_id, filename FROM part_images
    WHERE rowid IN (SELECT MIN(rowid) FROM part_images GROUP BY part_id)
  ) pi ON pi.part_id = p.id
`

export function getParts(userId) {
  return getDb().prepare(`
    SELECT p.*, pi.filename AS preview_image
    FROM parts_catalog p
    ${PART_PREVIEW_JOIN}
    WHERE p.user_id = ?
    ORDER BY p.category, p.name
  `).all(userId)
}
export function getPart(id, userId) {
  return getDb().prepare('SELECT * FROM parts_catalog WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createPart(p) {
  getDb().prepare('INSERT INTO parts_catalog (id,user_id,group_id,name,part_number,description,category,supplier,last_purchase_price,purchase_quantity,purchase_unit,purchase_url,notes) VALUES (@id,@user_id,@group_id,@name,@part_number,@description,@category,@supplier,@last_purchase_price,@purchase_quantity,@purchase_unit,@purchase_url,@notes)').run({group_id: null, purchase_quantity: 1, purchase_unit: 'each', ...p})
  return getPart(p.id, p.user_id)
}
export function updatePart(id, userId, fields) {
  const allowed = ['name','part_number','description','category','supplier','last_purchase_price','purchase_quantity','purchase_unit','purchase_url','notes','group_id']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getPart(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE parts_catalog SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getPart(id, userId)
}
export function deletePart(id, userId) {
  return getDb().prepare('DELETE FROM parts_catalog WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Part Files
// ─────────────────────────────────────────────────────────────────────────────
export function getPartImages(partId) {
  return getDb().prepare('SELECT * FROM part_images WHERE part_id = ? ORDER BY created_at ASC').all(partId)
}
export function addPartImage(img) {
  getDb().prepare('INSERT INTO part_images (id,part_id,user_id,filename,original_name) VALUES (@id,@part_id,@user_id,@filename,@original_name)').run(img)
  return getDb().prepare('SELECT * FROM part_images WHERE id = ?').get(img.id)
}
export function deletePartImage(id, userId) {
  const row = getDb().prepare('SELECT filename FROM part_images WHERE id = ? AND user_id = ?').get(id, userId)
  if (row) getDb().prepare('DELETE FROM part_images WHERE id = ?').run(id)
  return row
}
export function getPartDocuments(partId) {
  return getDb().prepare('SELECT * FROM part_documents WHERE part_id = ? ORDER BY created_at ASC').all(partId)
}
export function addPartDocument(doc) {
  getDb().prepare('INSERT INTO part_documents (id,part_id,user_id,filename,original_name,doc_type) VALUES (@id,@part_id,@user_id,@filename,@original_name,@doc_type)').run(doc)
  return getDb().prepare('SELECT * FROM part_documents WHERE id = ?').get(doc.id)
}
export function deletePartDocument(id, userId) {
  const row = getDb().prepare('SELECT filename FROM part_documents WHERE id = ? AND user_id = ?').get(id, userId)
  if (row) getDb().prepare('DELETE FROM part_documents WHERE id = ?').run(id)
  return row
}

// ─────────────────────────────────────────────────────────────────────────────
// Library Documents
// ─────────────────────────────────────────────────────────────────────────────
export function getLibraryDocuments(userId, category) {
  if (category && category !== 'all') {
    return getDb().prepare('SELECT * FROM library_documents WHERE user_id = ? AND category = ? ORDER BY title COLLATE NOCASE').all(userId, category)
  }
  return getDb().prepare('SELECT * FROM library_documents WHERE user_id = ? ORDER BY title COLLATE NOCASE').all(userId)
}
export function getLibraryDocument(id, userId) {
  return getDb().prepare('SELECT * FROM library_documents WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createLibraryDocument(d) {
  getDb().prepare(`INSERT INTO library_documents
    (id, user_id, title, category, description, related_to, filename, original_name, mime_type, notes)
    VALUES (@id, @user_id, @title, @category, @description, @related_to, @filename, @original_name, @mime_type, @notes)`).run(d)
  return getLibraryDocument(d.id, d.user_id)
}
export function updateLibraryDocument(id, userId, fields) {
  const allowed = ['title', 'category', 'description', 'related_to', 'filename', 'original_name', 'mime_type', 'notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getLibraryDocument(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE library_documents SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({ ...fields, id, user_id: userId })
  return getLibraryDocument(id, userId)
}
export function deleteLibraryDocument(id, userId) {
  const row = getDb().prepare('SELECT filename FROM library_documents WHERE id = ? AND user_id = ?').get(id, userId)
  if (row) getDb().prepare('DELETE FROM library_documents WHERE id = ?').run(id)
  return row
}

// ─────────────────────────────────────────────────────────────────────────────
// Campground Log
// ─────────────────────────────────────────────────────────────────────────────
export function getCampgrounds(userId, limit = 200) {
  return getDb().prepare('SELECT * FROM campground_logs WHERE user_id = ? ORDER BY arrived_date DESC LIMIT ?').all(userId, limit)
}
export function getCampground(id, userId) {
  return getDb().prepare('SELECT * FROM campground_logs WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createCampground(c) {
  getDb().prepare(`INSERT INTO campground_logs
    (id,user_id,name,city,state,site_number,site_type,hookups,arrived_date,departed_date,nightly_rate,total_cost,overall_rating,wifi_rating,amenities,notes)
    VALUES (@id,@user_id,@name,@city,@state,@site_number,@site_type,@hookups,@arrived_date,@departed_date,@nightly_rate,@total_cost,@overall_rating,@wifi_rating,@amenities,@notes)`).run(c)
  return getCampground(c.id, c.user_id)
}
export function updateCampground(id, userId, fields) {
  const allowed = ['name','city','state','site_number','site_type','hookups','arrived_date','departed_date','nightly_rate','total_cost','overall_rating','wifi_rating','amenities','notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getCampground(id, userId)
  getDb().prepare(`UPDATE campground_logs SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getCampground(id, userId)
}
export function deleteCampground(id, userId) {
  return getDb().prepare('DELETE FROM campground_logs WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Travel / Mileage
// ─────────────────────────────────────────────────────────────────────────────
export function getTravelLogs(userId, limit = 200) {
  return getDb().prepare('SELECT * FROM travel_logs WHERE user_id = ? ORDER BY travel_date DESC LIMIT ?').all(userId, limit)
}
export function getTravelLog(id, userId) {
  return getDb().prepare('SELECT * FROM travel_logs WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createTravelLog(t) {
  getDb().prepare(`INSERT INTO travel_logs
    (id,user_id,travel_date,from_location,to_location,miles,fuel_gallons,fuel_cost,fuel_price_per_gal,odometer_start,odometer_end,drive_time_hrs,road_conditions,notes)
    VALUES (@id,@user_id,@travel_date,@from_location,@to_location,@miles,@fuel_gallons,@fuel_cost,@fuel_price_per_gal,@odometer_start,@odometer_end,@drive_time_hrs,@road_conditions,@notes)`).run(t)
  return getTravelLog(t.id, t.user_id)
}
export function updateTravelLog(id, userId, fields) {
  const allowed = ['travel_date','from_location','to_location','miles','fuel_gallons','fuel_cost','fuel_price_per_gal','odometer_start','odometer_end','drive_time_hrs','road_conditions','notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getTravelLog(id, userId)
  getDb().prepare(`UPDATE travel_logs SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getTravelLog(id, userId)
}
export function deleteTravelLog(id, userId) {
  return getDb().prepare('DELETE FROM travel_logs WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────────────────────────────────
export function getUtilityLogs(userId, limit = 300) {
  return getDb().prepare('SELECT * FROM utility_logs WHERE user_id = ? ORDER BY log_date DESC LIMIT ?').all(userId, limit)
}
export function getUtilityLog(id, userId) {
  return getDb().prepare('SELECT * FROM utility_logs WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createUtilityLog(u) {
  getDb().prepare('INSERT INTO utility_logs (id,user_id,log_date,util_type,amount,unit,cost,location,notes) VALUES (@id,@user_id,@log_date,@util_type,@amount,@unit,@cost,@location,@notes)').run(u)
  return getUtilityLog(u.id, u.user_id)
}
export function updateUtilityLog(id, userId, fields) {
  const allowed = ['log_date','util_type','amount','unit','cost','location','notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getUtilityLog(id, userId)
  getDb().prepare(`UPDATE utility_logs SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getUtilityLog(id, userId)
}
export function deleteUtilityLog(id, userId) {
  return getDb().prepare('DELETE FROM utility_logs WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Service Directory
// ─────────────────────────────────────────────────────────────────────────────
export function getServiceCenters(userId) {
  return getDb().prepare('SELECT * FROM service_centers WHERE user_id = ? ORDER BY name COLLATE NOCASE').all(userId)
}
export function getServiceCenter(id, userId) {
  return getDb().prepare('SELECT * FROM service_centers WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createServiceCenter(c) {
  getDb().prepare(`INSERT INTO service_centers
    (id, user_id, name, center_type, contact_name, phone, email, website, address, city, state, zip, specialties, rating, distance_miles, used_before, would_use_again, notes, linked_dealership_id)
    VALUES (@id, @user_id, @name, @center_type, @contact_name, @phone, @email, @website, @address, @city, @state, @zip, @specialties, @rating, @distance_miles, @used_before, @would_use_again, @notes, @linked_dealership_id)`).run({ linked_dealership_id: null, distance_miles: null, ...c })
  return getServiceCenter(c.id, c.user_id)
}
export function updateServiceCenter(id, userId, fields) {
  const allowed = ['name','center_type','contact_name','phone','email','website','address','city','state','zip','specialties','rating','distance_miles','used_before','would_use_again','notes','linked_dealership_id','linked_parts_store_id']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getServiceCenter(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE service_centers SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({ ...fields, id, user_id: userId })
  return getServiceCenter(id, userId)
}
export function deleteServiceCenter(id, userId) {
  return getDb().prepare('DELETE FROM service_centers WHERE id = ? AND user_id = ?').run(id, userId)
}

export function getServiceTechnicians(userId) {
  return getDb().prepare('SELECT * FROM service_technicians WHERE user_id = ? ORDER BY name COLLATE NOCASE').all(userId)
}
export function getServiceTechnician(id, userId) {
  return getDb().prepare('SELECT * FROM service_technicians WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createServiceTechnician(t) {
  getDb().prepare(`INSERT INTO service_technicians
    (id, user_id, name, company, phone, email, website, address, city, state, zip, service_area, specialties, is_shop, is_mobile, rating, distance_miles, used_before, would_use_again, notes)
    VALUES (@id, @user_id, @name, @company, @phone, @email, @website, @address, @city, @state, @zip, @service_area, @specialties, @is_shop, @is_mobile, @rating, @distance_miles, @used_before, @would_use_again, @notes)`).run({ distance_miles: null, address: null, zip: null, ...t })
  return getServiceTechnician(t.id, t.user_id)
}
export function updateServiceTechnician(id, userId, fields) {
  const allowed = ['name','company','phone','email','website','address','city','state','zip','service_area','specialties','is_shop','is_mobile','rating','distance_miles','used_before','would_use_again','notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getServiceTechnician(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE service_technicians SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({ ...fields, id, user_id: userId })
  return getServiceTechnician(id, userId)
}
export function deleteServiceTechnician(id, userId) {
  return getDb().prepare('DELETE FROM service_technicians WHERE id = ? AND user_id = ?').run(id, userId)
}

export function getServiceDealerships(userId) {
  return getDb().prepare('SELECT * FROM service_dealerships WHERE user_id = ? ORDER BY name COLLATE NOCASE').all(userId)
}
export function getServiceDealership(id, userId) {
  return getDb().prepare('SELECT * FROM service_dealerships WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createServiceDealership(d) {
  getDb().prepare(`INSERT INTO service_dealerships
    (id, user_id, name, brands, contact_name, phone, email, website, address, city, state, zip, departments, membership_name, membership_number, service_type, rating, distance_miles, used_before, would_use_again, notes, linked_center_id)
    VALUES (@id, @user_id, @name, @brands, @contact_name, @phone, @email, @website, @address, @city, @state, @zip, @departments, @membership_name, @membership_number, @service_type, @rating, @distance_miles, @used_before, @would_use_again, @notes, @linked_center_id)`).run({ linked_center_id: null, distance_miles: null, membership_name: null, membership_number: null, service_type: 'local', ...d })
  return getServiceDealership(d.id, d.user_id)
}
export function updateServiceDealership(id, userId, fields) {
  const allowed = ['name','brands','contact_name','phone','email','website','address','city','state','zip','departments','membership_name','membership_number','service_type','rating','distance_miles','used_before','would_use_again','notes','linked_center_id','linked_parts_store_id']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getServiceDealership(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE service_dealerships SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({ ...fields, id, user_id: userId })
  return getServiceDealership(id, userId)
}
export function deleteServiceDealership(id, userId) {
  return getDb().prepare('DELETE FROM service_dealerships WHERE id = ? AND user_id = ?').run(id, userId)
}

export function getPartsStores(userId) {
  return getDb().prepare('SELECT * FROM parts_stores WHERE user_id = ? ORDER BY name COLLATE NOCASE').all(userId)
}
export function getPartsStore(id, userId) {
  return getDb().prepare('SELECT * FROM parts_stores WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createPartsStore(s) {
  getDb().prepare(`INSERT INTO parts_stores
    (id, user_id, name, store_type, categories, membership_name, membership_number, contact_name, phone, email, website, address, city, state, zip, locations, service_type, rating, distance_miles, used_before, would_use_again, notes, linked_center_id, linked_dealership_id)
    VALUES (@id, @user_id, @name, @store_type, @categories, @membership_name, @membership_number, @contact_name, @phone, @email, @website, @address, @city, @state, @zip, @locations, @service_type, @rating, @distance_miles, @used_before, @would_use_again, @notes, @linked_center_id, @linked_dealership_id)`).run({ distance_miles: null, linked_center_id: null, linked_dealership_id: null, service_type: 'local', ...s })
  return getPartsStore(s.id, s.user_id)
}
export function updatePartsStore(id, userId, fields) {
  const allowed = ['name','store_type','categories','membership_name','membership_number','contact_name','phone','email','website','address','city','state','zip','locations','service_type','rating','distance_miles','used_before','would_use_again','notes','linked_center_id','linked_dealership_id']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getPartsStore(id, userId)
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE parts_stores SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({ ...fields, id, user_id: userId })
  return getPartsStore(id, userId)
}
export function deletePartsStore(id, userId) {
  return getDb().prepare('DELETE FROM parts_stores WHERE id = ? AND user_id = ?').run(id, userId)
}

// ─────────────────────────────────────────────────────────────────────────────
// Budget & Finances
// ─────────────────────────────────────────────────────────────────────────────
export function getBudgetCategories(userId) {
  return getDb().prepare('SELECT * FROM budget_categories WHERE user_id = ? ORDER BY sort_order, name').all(userId)
}
export function createBudgetCategory(c) {
  getDb().prepare('INSERT INTO budget_categories (id,user_id,name,type,color,sort_order) VALUES (@id,@user_id,@name,@type,@color,@sort_order)').run(c)
  return getDb().prepare('SELECT * FROM budget_categories WHERE id = ?').get(c.id)
}
export function updateBudgetCategory(id, userId, fields) {
  const allowed = ['name','type','color','sort_order']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return
  getDb().prepare(`UPDATE budget_categories SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
}
export function deleteBudgetCategory(id, userId) {
  return getDb().prepare('DELETE FROM budget_categories WHERE id = ? AND user_id = ?').run(id, userId)
}

export function getBudgetTransactions(userId, { limit = 300, month } = {}) {
  if (month) return getDb().prepare("SELECT * FROM budget_transactions WHERE user_id = ? AND strftime('%Y-%m', txn_date) = ? ORDER BY txn_date DESC LIMIT ?").all(userId, month, limit)
  return getDb().prepare('SELECT * FROM budget_transactions WHERE user_id = ? ORDER BY txn_date DESC LIMIT ?').all(userId, limit)
}
export function getBudgetTransaction(id, userId) {
  return getDb().prepare('SELECT * FROM budget_transactions WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createBudgetTransaction(t) {
  getDb().prepare('INSERT INTO budget_transactions (id,user_id,category_id,description,amount,type,txn_date,vendor,notes) VALUES (@id,@user_id,@category_id,@description,@amount,@type,@txn_date,@vendor,@notes)').run(t)
  return getBudgetTransaction(t.id, t.user_id)
}
export function updateBudgetTransaction(id, userId, fields) {
  const allowed = ['category_id','description','amount','type','txn_date','vendor','notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getBudgetTransaction(id, userId)
  getDb().prepare(`UPDATE budget_transactions SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getBudgetTransaction(id, userId)
}
export function deleteBudgetTransaction(id, userId) {
  return getDb().prepare('DELETE FROM budget_transactions WHERE id = ? AND user_id = ?').run(id, userId)
}

export function getBudgetTargets(userId, month) {
  return getDb().prepare('SELECT * FROM budget_targets WHERE user_id = ? AND month = ?').all(userId, month)
}
export function upsertBudgetTarget(t) {
  const existing = getDb().prepare('SELECT id FROM budget_targets WHERE user_id = ? AND category_id = ? AND month = ?').get(t.user_id, t.category_id, t.month)
  if (existing) {
    getDb().prepare('UPDATE budget_targets SET amount = ? WHERE id = ?').run(t.amount, existing.id)
    return existing.id
  }
  getDb().prepare('INSERT INTO budget_targets (id,user_id,category_id,month,amount) VALUES (@id,@user_id,@category_id,@month,@amount)').run(t)
  return t.id
}

// ─────────────────────────────────────────────────────────────────────────────
// Checklists
// ─────────────────────────────────────────────────────────────────────────────
export function getChecklistTemplates(userId) {
  return getDb().prepare('SELECT * FROM checklist_templates WHERE user_id = ? ORDER BY template_type, name').all(userId)
}
export function getChecklistTemplate(id, userId) {
  return getDb().prepare('SELECT * FROM checklist_templates WHERE id = ? AND user_id = ?').get(id, userId)
}
export function getChecklistItems(templateId) {
  return getDb().prepare('SELECT * FROM checklist_items WHERE template_id = ? ORDER BY sort_order, label').all(templateId)
}
export function createChecklistTemplate(t) {
  getDb().prepare('INSERT INTO checklist_templates (id,user_id,name,description,template_type) VALUES (@id,@user_id,@name,@description,@template_type)').run(t)
  return getChecklistTemplate(t.id, t.user_id)
}
export function updateChecklistTemplate(id, userId, fields) {
  const allowed = ['name','description','template_type']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return
  getDb().prepare(`UPDATE checklist_templates SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
}
export function deleteChecklistTemplate(id, userId) {
  return getDb().prepare('DELETE FROM checklist_templates WHERE id = ? AND user_id = ?').run(id, userId)
}
export function replaceChecklistItems(templateId, items) {
  const db = getDb()
  db.transaction(() => {
    db.prepare('DELETE FROM checklist_items WHERE template_id = ?').run(templateId)
    for (const item of items) db.prepare('INSERT INTO checklist_items (id,template_id,label,notes,sort_order) VALUES (@id,@template_id,@label,@notes,@sort_order)').run(item)
  })()
}
export function getChecklistRuns(userId, limit = 50) {
  return getDb().prepare(`SELECT r.*, COALESCE(r.name, t.name) as template_name,
      (SELECT COUNT(*) FROM checklist_run_items ri WHERE ri.run_id = r.id) as item_count,
      (SELECT COUNT(*) FROM checklist_run_items ri WHERE ri.run_id = r.id AND ri.checked = 1) as checked_count
    FROM checklist_runs r
    LEFT JOIN checklist_templates t ON t.id = r.template_id
    WHERE r.user_id = ?
    ORDER BY r.run_date DESC, r.created_at DESC
    LIMIT ?`).all(userId, limit)
}
export function getChecklistRun(id, userId) {
  return getDb().prepare(`SELECT r.*, COALESCE(r.name, t.name) as template_name
    FROM checklist_runs r
    LEFT JOIN checklist_templates t ON t.id = r.template_id
    WHERE r.id = ? AND r.user_id = ?`).get(id, userId)
}
export function createChecklistList(list) {
  const db = getDb()
  db.transaction(() => {
    db.prepare('INSERT INTO checklist_runs (id,user_id,template_id,name,run_date,completed,notes) VALUES (@id,@user_id,@template_id,@name,@run_date,0,@notes)')
      .run({ notes: null, template_id: null, ...list })
    const ins = db.prepare('INSERT INTO checklist_run_items (id,run_id,item_id,label,notes,sort_order,checked) VALUES (?,?,?,?,?,?,0)')
    list.items.forEach((item, i) => {
      ins.run(`${list.id}-${i}`, list.id, item.item_id ?? null, item.label, item.notes ?? null, i)
    })
  })()
  return getChecklistRun(list.id, list.user_id)
}
export function deleteChecklistRun(id, userId) {
  return getDb().prepare('DELETE FROM checklist_runs WHERE id = ? AND user_id = ?').run(id, userId)
}
export function getChecklistRunItems(runId) {
  return getDb().prepare('SELECT id, run_id, item_id, label, notes as item_notes, sort_order, checked FROM checklist_run_items WHERE run_id = ? ORDER BY sort_order, label').all(runId)
}
export function updateChecklistRunItem(id, runId, checked) {
  getDb().prepare('UPDATE checklist_run_items SET checked = ? WHERE id = ? AND run_id = ?').run(checked ? 1 : 0, id, runId)
}
export function updateChecklistRun(id, userId, fields) {
  const allowed = ['run_date','completed','notes']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return
  getDb().prepare(`UPDATE checklist_runs SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
}

// ─────────────────────────────────────────────────────────────────────────────
// Expenses
// ─────────────────────────────────────────────────────────────────────────────
export function getExpenses(userId, { limit = 200, year } = {}) {
  if (year) return getDb().prepare("SELECT * FROM expenses WHERE user_id = ? AND strftime('%Y', expense_date) = ? ORDER BY expense_date DESC LIMIT ?").all(userId, String(year), limit)
  return getDb().prepare('SELECT * FROM expenses WHERE user_id = ? ORDER BY expense_date DESC LIMIT ?').all(userId, limit)
}
export function getExpense(id, userId) {
  return getDb().prepare('SELECT * FROM expenses WHERE id = ? AND user_id = ?').get(id, userId)
}
export function createExpense(e) {
  getDb().prepare('INSERT INTO expenses (id,user_id,completion_id,utility_log_id,campground_log_id,inventory_item_id,description,amount,category,fuel_usage,expense_date,vendor,notes) VALUES (@id,@user_id,@completion_id,@utility_log_id,@campground_log_id,@inventory_item_id,@description,@amount,@category,@fuel_usage,@expense_date,@vendor,@notes)').run({
    completion_id: null,
    utility_log_id: null,
    campground_log_id: null,
    inventory_item_id: null,
    fuel_usage: null,
    ...e,
  })
  return getExpense(e.id, e.user_id)
}
export function getExpenseByUtilityLog(utilityLogId, userId) {
  return getDb().prepare('SELECT * FROM expenses WHERE utility_log_id = ? AND user_id = ?').get(utilityLogId, userId)
}
export function getExpenseByCampground(campgroundLogId, userId) {
  return getDb().prepare('SELECT * FROM expenses WHERE campground_log_id = ? AND user_id = ?').get(campgroundLogId, userId)
}
export function updateExpense(id, userId, fields) {
  const allowed = ['description','amount','category','fuel_usage','expense_date','vendor','notes','completion_id','utility_log_id','campground_log_id','inventory_item_id']
  const sets = Object.keys(fields).filter((k) => allowed.includes(k)).map((k) => `${k} = @${k}`)
  if (!sets.length) return getExpense(id, userId)
  getDb().prepare(`UPDATE expenses SET ${sets.join(', ')} WHERE id = @id AND user_id = @user_id`).run({...fields, id, user_id: userId})
  return getExpense(id, userId)
}
export function deleteExpense(id, userId) {
  return getDb().prepare('DELETE FROM expenses WHERE id = ? AND user_id = ?').run(id, userId)
}
export function getExpenseReceipts(expenseId) {
  return getDb().prepare('SELECT * FROM expense_receipts WHERE expense_id = ? ORDER BY created_at ASC').all(expenseId)
}
export function createExpenseReceipt(r) {
  getDb().prepare('INSERT INTO expense_receipts (id,expense_id,user_id,filename,original_name,mime_type) VALUES (@id,@expense_id,@user_id,@filename,@original_name,@mime_type)').run(r)
  return getDb().prepare('SELECT * FROM expense_receipts WHERE id = ?').get(r.id)
}
export function deleteExpenseReceipt(id, userId) {
  const r = getDb().prepare('SELECT * FROM expense_receipts WHERE id = ? AND user_id = ?').get(id, userId)
  if (r) getDb().prepare('DELETE FROM expense_receipts WHERE id = ?').run(id)
  return r
}

// ─────────────────────────────────────────────────────────────────────────────
// Blog Posts
// ─────────────────────────────────────────────────────────────────────────────
export function listBlogPosts(publishedOnly = true) {
  const sql = publishedOnly
    ? `SELECT * FROM blog_posts WHERE is_published = 1 ORDER BY COALESCE(published_at, created_at) DESC`
    : `SELECT * FROM blog_posts ORDER BY updated_at DESC`
  return getDb().prepare(sql).all()
}

export function getBlogPostBySlug(slug, { includeDraft = false } = {}) {
  const row = getDb().prepare('SELECT * FROM blog_posts WHERE slug = ?').get(slug)
  if (!row) return null
  if (!includeDraft && !row.is_published) return null
  return row
}

export function getBlogPostById(id) {
  return getDb().prepare('SELECT * FROM blog_posts WHERE id = ?').get(id)
}

export function getBlogPostBySlugAny(slug) {
  return getDb().prepare('SELECT * FROM blog_posts WHERE slug = ?').get(slug)
}

export function createBlogPost(post) {
  const id = post.id ?? randomUUID()
  const now = new Date().toISOString()
  const isPublished = post.is_published ? 1 : 0
  const publishedAt = isPublished ? (post.published_at ?? now) : null
  getDb().prepare(`INSERT INTO blog_posts
    (id, slug, title, excerpt, content, is_published, published_at, author_user_id, created_at, updated_at)
    VALUES (@id, @slug, @title, @excerpt, @content, @is_published, @published_at, @author_user_id, @created_at, @updated_at)`).run({
    id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt ?? null,
    content: post.content,
    is_published: isPublished,
    published_at: publishedAt,
    author_user_id: post.author_user_id ?? null,
    created_at: now,
    updated_at: now,
  })
  return getBlogPostById(id)
}

export function updateBlogPost(id, fields) {
  const existing = getBlogPostById(id)
  if (!existing) return null
  const allowed = ['slug', 'title', 'excerpt', 'content', 'is_published', 'published_at']
  const sets = []
  const params = { id }
  for (const key of allowed) {
    if (fields[key] === undefined) continue
    sets.push(`${key} = @${key}`)
    params[key] = fields[key]
  }
  if (fields.is_published === 1 && !existing.published_at && fields.published_at === undefined) {
    sets.push('published_at = @published_at')
    params.published_at = new Date().toISOString()
  }
  if (!sets.length) return existing
  sets.push("updated_at = datetime('now')")
  getDb().prepare(`UPDATE blog_posts SET ${sets.join(', ')} WHERE id = @id`).run(params)
  return getBlogPostById(id)
}

export function deleteBlogPost(id) {
  return getDb().prepare('DELETE FROM blog_posts WHERE id = ?').run(id)
}

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard Stats
// ─────────────────────────────────────────────────────────────────────────────
export function getStats(userId) {
  const db = getDb()
  const today = new Date().toISOString().slice(0, 10)
  const thisYear = today.slice(0, 4)
  const thisMonth = today.slice(0, 7)
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)

  const totalTasks    = db.prepare('SELECT COUNT(*) as n FROM maintenance_tasks WHERE user_id = ? AND is_active = 1').get(userId).n
  const overdue       = db.prepare('SELECT COUNT(*) as n FROM maintenance_tasks WHERE user_id = ? AND is_active = 1 AND next_due_date < ?').get(userId, today).n
  const dueThisWeek   = db.prepare('SELECT COUNT(*) as n FROM maintenance_tasks WHERE user_id = ? AND is_active = 1 AND next_due_date >= ? AND next_due_date <= ?').get(userId, today, nextWeek).n
  const completedThisMonth = db.prepare("SELECT COUNT(*) as n FROM maintenance_completions WHERE user_id = ? AND completed_date LIKE ?").get(userId, `${thisMonth}%`).n
  const ytdCost       = db.prepare("SELECT COALESCE(SUM(total_cost),0) as t FROM maintenance_completions WHERE user_id = ? AND completed_date LIKE ? AND total_cost IS NOT NULL").get(userId, `${thisYear}%`).t
  const ytdExpenses   = db.prepare("SELECT COALESCE(SUM(amount),0) as t FROM expenses WHERE user_id = ? AND expense_date LIKE ?").get(userId, `${thisYear}%`).t
  const totalMiles    = db.prepare('SELECT COALESCE(SUM(miles),0) as t FROM travel_logs WHERE user_id = ?').get(userId).t
  const campgrounds   = db.prepare('SELECT COUNT(*) as n FROM campground_logs WHERE user_id = ?').get(userId).n
  const lastCampground = db.prepare('SELECT name, city, state, departed_date FROM campground_logs WHERE user_id = ? AND departed_date IS NOT NULL ORDER BY departed_date DESC LIMIT 1').get(userId)
  const currentLocation = db.prepare('SELECT name, city, state FROM campground_logs WHERE user_id = ? AND departed_date IS NULL ORDER BY arrived_date DESC LIMIT 1').get(userId)

  const recentCompletions = db.prepare('SELECT c.*, t.cadence FROM maintenance_completions c LEFT JOIN maintenance_tasks t ON t.id = c.task_id WHERE c.user_id = ? ORDER BY c.completed_date DESC LIMIT 5').all(userId)
  const upcomingTasks     = db.prepare('SELECT * FROM maintenance_tasks WHERE user_id = ? AND is_active = 1 AND next_due_date IS NOT NULL ORDER BY next_due_date ASC LIMIT 8').all(userId)
  const costByCategory    = db.prepare("SELECT category, COALESCE(SUM(total_cost),0) as total, COUNT(*) as count FROM maintenance_completions WHERE user_id = ? AND completed_date LIKE ? AND total_cost IS NOT NULL GROUP BY category ORDER BY total DESC").all(userId, `${thisYear}%`)
  const costByCadence     = db.prepare("SELECT t.cadence, COALESCE(SUM(c.total_cost),0) as total, COUNT(*) as count FROM maintenance_completions c JOIN maintenance_tasks t ON t.id = c.task_id WHERE c.user_id = ? AND c.completed_date LIKE ? GROUP BY t.cadence ORDER BY total DESC").all(userId, `${thisYear}%`)

  // Monthly budget snapshot
  const monthlyIncome  = db.prepare("SELECT COALESCE(SUM(amount),0) as t FROM budget_transactions WHERE user_id = ? AND type = 'income' AND strftime('%Y-%m', txn_date) = ?").get(userId, thisMonth).t
  const monthlyExpense = db.prepare("SELECT COALESCE(SUM(amount),0) as t FROM budget_transactions WHERE user_id = ? AND type = 'expense' AND strftime('%Y-%m', txn_date) = ?").get(userId, thisMonth).t

  // Recent travel
  const recentTravel = db.prepare('SELECT * FROM travel_logs WHERE user_id = ? ORDER BY travel_date DESC LIMIT 3').all(userId)
  const lowStockItems = getLowStockItems(userId)

  return {
    totalTasks, overdue, dueThisWeek, completedThisMonth,
    ytdCost, ytdExpenses, totalMiles, campgrounds,
    lastCampground, currentLocation,
    monthlyIncome, monthlyExpense,
    recentCompletions, upcomingTasks,
    costByCategory, costByCadence,
    recentTravel,
    lowStockCount: lowStockItems.length,
    lowStockItems,
  }
}
