import express from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { randomUUID } from 'crypto'
import multer from 'multer'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import 'dotenv/config'
import * as db from './db.js'
import { getDb } from './db.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const UPLOADS_DIR    = path.join(__dirname, 'uploads')
const IMAGES_DIR     = path.join(UPLOADS_DIR, 'images')
const DOCS_DIR       = path.join(UPLOADS_DIR, 'documents')
const RECEIPTS_DIR   = path.join(UPLOADS_DIR, 'receipts')
const LIBRARY_DIR    = path.join(UPLOADS_DIR, 'library')
const BLOG_DIR       = path.join(UPLOADS_DIR, 'blog')
fs.mkdirSync(IMAGES_DIR,   { recursive: true })
fs.mkdirSync(DOCS_DIR,     { recursive: true })
fs.mkdirSync(RECEIPTS_DIR, { recursive: true })
fs.mkdirSync(LIBRARY_DIR,  { recursive: true })
fs.mkdirSync(BLOG_DIR,     { recursive: true })

const BLOG_ASSETS_DIR = path.join(__dirname, 'content', 'blog-images')
if (fs.existsSync(BLOG_ASSETS_DIR)) {
  for (const name of fs.readdirSync(BLOG_ASSETS_DIR)) {
    const src = path.join(BLOG_ASSETS_DIR, name)
    const dest = path.join(BLOG_DIR, name)
    if (!fs.existsSync(dest) && fs.statSync(src).isFile()) fs.copyFileSync(src, dest)
  }
}

const imageUpload = multer({
  dest: IMAGES_DIR,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    cb(null, /^image\/(jpeg|jpg|png|gif|webp)$/i.test(file.mimetype))
  },
})

const docUpload = multer({
  dest: DOCS_DIR,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const allowed = /pdf|doc|docx|txt|xlsx|csv/i
    cb(null, allowed.test(path.extname(file.originalname)))
  },
})

const receiptUpload = multer({
  dest: RECEIPTS_DIR,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const okMime = /^image\/(jpeg|jpg|png|gif|webp|heic|heif)$/i.test(file.mimetype)
    const okExt  = /\.(pdf|jpg|jpeg|png|gif|webp|heic|heif)$/i.test(file.originalname)
    cb(null, okMime || okExt)
  },
})

const libraryUpload = multer({
  dest: LIBRARY_DIR,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const okMime = /^(image\/(jpeg|jpg|png|gif|webp|heic|heif)|application\/pdf|text\/plain|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet)$/i.test(file.mimetype)
    const okExt = /\.(pdf|doc|docx|txt|xlsx|csv|jpg|jpeg|png|gif|webp|heic|heif)$/i.test(file.originalname)
    cb(null, okMime || okExt)
  },
})

const blogUpload = multer({
  dest: BLOG_DIR,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    cb(null, /^image\/(jpeg|jpg|png|gif|webp)$/i.test(file.mimetype))
  },
})

const app = express()
const PORT = process.env.PORT ?? 3001
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev_secret_change_me'

app.use(cors())
app.use(express.json({ limit: '4mb' }))

// ── Middleware ────────────────────────────────────────────────────────────────
function auth(req, res, next) {
  const h = req.headers.authorization
  if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' })
  try { req.user = jwt.verify(h.slice(7), JWT_SECRET); next() }
  catch { res.status(401).json({ error: 'Invalid token' }) }
}

function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z'); d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function mapCompletionPart(completionId, p) {
  return {
    id: p.id ?? randomUUID(),
    completion_id: completionId,
    catalog_part_id: p.catalog_part_id ?? null,
    part_name: p.part_name,
    part_number: p.part_number ?? null,
    quantity: p.quantity ?? 1,
    unit_cost: p.unit_cost ?? null,
    supplier: p.supplier ?? null,
    notes: p.notes ?? null,
  }
}

// ── Health ────────────────────────────────────────────────────────────────────
app.get('/api/health', (_, res) => {
  let wishlists = false
  try {
    const row = db.getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'wish_lists'").get()
    wishlists = !!row
  } catch { /* ignore */ }
  res.json({ ok: true, wishlists })
})

const NOMINATIM_HEADERS = {
  Accept: 'application/json',
  'Accept-Language': 'en',
  'User-Agent': 'FullTimeRVWizard/1.0 (https://fulltimervwizard.com; contact: support@fulltimervwizard.com)',
}
const geocodeCache = new Map()

const geocodeSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function buildGeocodeAttempts({ q, address, city, state, zip }) {
  const attempts = []
  const add = (value) => {
    const text = String(value ?? '').trim()
    if (!text) return
    const withCountry = /,\s*(USA|United States)\b/i.test(text) ? text : `${text}, USA`
    attempts.push(withCountry)
  }

  if (address && city && state) add([address, city, state, zip].filter(Boolean).join(', '))
  if (city && state) add([city, state, zip].filter(Boolean).join(', '))
  if (zip && /^\d{5}(-\d{4})?$/.test(zip)) add(zip)
  if (city && !state) add(city)
  add(q)

  return [...new Set(attempts)]
}

async function fetchGeocodeJson(url, headers = {}) {
  let lastError
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(15000),
      })
      if (r.status === 429 && attempt < 2) {
        await geocodeSleep(1500 * (attempt + 1))
        continue
      }
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return await r.json()
    } catch (e) {
      lastError = e
      if (attempt < 2) await geocodeSleep(600 * (attempt + 1))
    }
  }
  throw lastError
}

function coordsFromCensus(data) {
  const match = data?.result?.addressMatches?.[0]
  if (!match?.coordinates) return null
  const lat = parseFloat(match.coordinates.y)
  const lng = parseFloat(match.coordinates.x)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

async function geocodeViaCensus(query, parts) {
  const address = parts.address?.trim() || ''
  const city = parts.city?.trim() || ''
  const state = parts.state?.trim() || ''
  const zip = parts.zip?.trim() || ''

  if (city && state) {
    const params = new URLSearchParams({
      street: address,
      city,
      state,
      zip,
      benchmark: 'Public_AR_Current',
      format: 'json',
    })
    const data = await fetchGeocodeJson(`https://geocoding.geo.census.gov/geocoder/locations/address?${params}`)
    const coords = coordsFromCensus(data)
    if (coords) return coords
  }

  const oneLine = query.replace(/,\s*(USA|United States)\s*$/i, '').trim()
  const params = new URLSearchParams({
    address: oneLine,
    benchmark: 'Public_AR_Current',
    format: 'json',
  })
  const data = await fetchGeocodeJson(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${params}`)
  return coordsFromCensus(data)
}

async function geocodeViaZippopotam(zip) {
  const clean = zip?.trim()
  if (!clean || !/^\d{5}(-\d{4})?$/.test(clean)) return null
  const data = await fetchGeocodeJson(`https://api.zippopotam.us/us/${clean.slice(0, 5)}`)
  const place = data?.places?.[0]
  if (!place) return null
  const lat = parseFloat(place.latitude)
  const lng = parseFloat(place.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

async function geocodeViaNominatim(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`
  const data = await fetchGeocodeJson(url, NOMINATIM_HEADERS)
  if (!Array.isArray(data) || !data.length) return null
  const lat = parseFloat(data[0].lat)
  const lng = parseFloat(data[0].lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

async function geocodeAddressParts(parts) {
  const attempts = buildGeocodeAttempts(parts)
  let lastError = null

  for (let i = 0; i < attempts.length; i++) {
    if (i > 0) await geocodeSleep(400)
    const query = attempts[i]

    for (const provider of [
      () => geocodeViaCensus(query, parts),
      () => (parts.zip ? geocodeViaZippopotam(parts.zip) : null),
      () => geocodeViaNominatim(query),
    ]) {
      try {
        const coords = await provider()
        if (coords) return coords
      } catch (e) {
        lastError = e
        console.warn('Geocode provider failed:', e.message)
      }
    }
  }

  if (lastError) throw lastError
  return null
}

app.get('/api/geocode', auth, async (req, res) => {
  const parts = {
    q: String(req.query.q ?? '').trim(),
    address: String(req.query.address ?? '').trim(),
    city: String(req.query.city ?? '').trim(),
    state: String(req.query.state ?? '').trim(),
    zip: String(req.query.zip ?? '').trim(),
  }
  if (!buildGeocodeAttempts(parts).length) return res.status(400).json({ error: 'Address required' })

  const cacheKey = `${parts.q}|${parts.address}|${parts.city}|${parts.state}|${parts.zip}`
  if (geocodeCache.has(cacheKey)) return res.json(geocodeCache.get(cacheKey))

  try {
    const result = await geocodeAddressParts(parts)
    if (!result) return res.json(null)
    geocodeCache.set(cacheKey, result)
    return res.json(result)
  } catch (e) {
    console.error('Geocode error:', e.message)
    return res.status(502).json({ error: 'Geocoding service unavailable. Try again in a moment.' })
  }
})

function slugifyTitle(title) {
  return String(title ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function mapBlogPost(row) {
  if (!row) return null
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    content: row.content,
    is_published: !!row.is_published,
    published_at: row.published_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    author_user_id: row.author_user_id,
    display_date: (row.published_at ?? row.created_at ?? '').slice(0, 10),
  }
}

// ── Blog ──────────────────────────────────────────────────────────────────────
app.get('/api/blog', (_, res) => {
  res.json(db.listBlogPosts(true).map(mapBlogPost))
})

app.get('/api/blog/admin/all', auth, (_, res) => {
  res.json(db.listBlogPosts(false).map(mapBlogPost))
})

app.get('/api/blog/post/:slug', (req, res) => {
  const post = mapBlogPost(db.getBlogPostBySlug(req.params.slug))
  if (!post) return res.status(404).json({ error: 'Not found' })
  res.json(post)
})

app.get('/api/blog/preview/:slug', auth, (req, res) => {
  const post = mapBlogPost(db.getBlogPostBySlug(req.params.slug, { includeDraft: true }))
  if (!post) return res.status(404).json({ error: 'Not found' })
  res.json(post)
})

app.post('/api/blog', auth, (req, res) => {
  const { title, slug, excerpt, content, is_published } = req.body ?? {}
  if (!title?.trim() || !content?.trim()) {
    return res.status(400).json({ error: 'Title and content required' })
  }
  const finalSlug = (slug?.trim() || slugifyTitle(title))
  if (!finalSlug) return res.status(400).json({ error: 'Valid slug required' })
  if (db.getBlogPostBySlugAny(finalSlug)) {
    return res.status(409).json({ error: 'Slug already in use' })
  }
  const post = db.createBlogPost({
    slug: finalSlug,
    title: title.trim(),
    excerpt: excerpt?.trim() || null,
    content: content.trim(),
    is_published: is_published ? 1 : 0,
    author_user_id: req.user.id,
  })
  res.status(201).json(mapBlogPost(post))
})

app.put('/api/blog/:id', auth, (req, res) => {
  const existing = db.getBlogPostById(req.params.id)
  if (!existing) return res.status(404).json({ error: 'Not found' })
  const { title, slug, excerpt, content, is_published } = req.body ?? {}
  const fields = {}
  if (title !== undefined) fields.title = String(title).trim()
  if (excerpt !== undefined) fields.excerpt = excerpt?.trim() || null
  if (content !== undefined) fields.content = String(content).trim()
  if (is_published !== undefined) fields.is_published = is_published ? 1 : 0
  if (slug !== undefined) {
    const nextSlug = String(slug).trim()
    if (!nextSlug) return res.status(400).json({ error: 'Valid slug required' })
    const other = db.getBlogPostBySlugAny(nextSlug)
    if (other && other.id !== existing.id) return res.status(409).json({ error: 'Slug already in use' })
    fields.slug = nextSlug
  }
  const post = db.updateBlogPost(req.params.id, fields)
  res.json(mapBlogPost(post))
})

app.delete('/api/blog/:id', auth, (req, res) => {
  if (!db.getBlogPostById(req.params.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteBlogPost(req.params.id)
  res.json({ ok: true })
})

app.post('/api/blog/images', auth, blogUpload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided' })
  const ext = path.extname(req.file.originalname).toLowerCase() || '.png'
  const newFilename = req.file.filename + ext
  fs.renameSync(req.file.path, path.join(BLOG_DIR, newFilename))
  res.status(201).json({ url: `/uploads/blog/${newFilename}`, filename: newFilename })
})

// ── Auth ──────────────────────────────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body ?? {}
  if (!email?.trim() || !password || password.length < 6)
    return res.status(400).json({ error: 'Email and password (min 6 chars) required' })
  if (db.getUserByEmail(email.trim().toLowerCase()))
    return res.status(409).json({ error: 'Email already registered' })
  const hash = await bcrypt.hash(password, 12)
  const result = db.createUser(email.trim().toLowerCase(), hash)
  const user = db.getUserById(result.lastInsertRowid)
  const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '30d' })
  res.json({ token, user })
})

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {}
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' })
  const user = db.getUserByEmail(email.trim().toLowerCase())
  if (!user || !(await bcrypt.compare(password, user.password_hash)))
    return res.status(401).json({ error: 'Invalid credentials' })
  const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '30d' })
  res.json({ token, user: { id: user.id, email: user.email, setup_complete: user.setup_complete, created_at: user.created_at } })
})

app.get('/api/auth/me', auth, (req, res) => {
  const user = db.getUserById(req.user.id)
  if (!user) return res.status(404).json({ error: 'Not found' })
  res.json(user)
})

app.post('/api/auth/setup-complete', auth, (req, res) => {
  db.markSetupComplete(req.user.id)
  res.json({ ok: true })
})

app.put('/api/auth/profile', auth, async (req, res) => {
  const { email, currentPassword, newPassword } = req.body ?? {}
  const user = db.getUserByEmail(db.getUserById(req.user.id).email)
  if (currentPassword) {
    const ok = await bcrypt.compare(currentPassword, user.password_hash)
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect' })
    if (!newPassword || newPassword.length < 6)
      return res.status(400).json({ error: 'New password must be at least 6 characters' })
    const hash = await bcrypt.hash(newPassword, 10)
    getDb().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.user.id)
  }
  if (email && email.trim() !== user.email) {
    const existing = db.getUserByEmail(email.trim())
    if (existing) return res.status(400).json({ error: 'Email already in use' })
    getDb().prepare('UPDATE users SET email = ? WHERE id = ?').run(email.trim(), req.user.id)
  }
  res.json(db.getUserById(req.user.id))
})

// ── Stats ─────────────────────────────────────────────────────────────────────
app.get('/api/stats', auth, (req, res) => res.json(db.getStats(req.user.id)))

// ── Inventory ─────────────────────────────────────────────────────────────────
app.get('/api/inventory/lists', auth, (req, res) => res.json(db.getInventoryLists(req.user.id)))

app.post('/api/inventory/lists', auth, (req, res) => {
  const { name, description } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  const list = db.createInventoryList({
    id: randomUUID(),
    user_id: req.user.id,
    name: name.trim(),
    description: description?.trim() || null,
  })
  res.status(201).json({ ...list, item_count: 0, low_count: 0 })
})

app.put('/api/inventory/lists/:id', auth, (req, res) => {
  if (!db.getInventoryList(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const { name, description } = req.body ?? {}
  const fields = {}
  if (name !== undefined) fields.name = name.trim()
  if (description !== undefined) fields.description = description?.trim() || null
  res.json(db.updateInventoryList(req.params.id, req.user.id, fields))
})

app.delete('/api/inventory/lists/:id', auth, (req, res) => {
  if (!db.getInventoryList(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const result = db.deleteInventoryList(req.params.id, req.user.id)
  if (result?.ok === false) return res.status(400).json({ error: result.error })
  res.json({ ok: true })
})

app.get('/api/inventory', auth, (req, res) => {
  const listId = req.query.list_id || null
  res.json(db.getInventoryItems(req.user.id, listId))
})

app.get('/api/inventory/archived', auth, (req, res) => {
  const listId = req.query.list_id || null
  res.json(db.getArchivedInventoryItems(req.user.id, listId))
})

app.get('/api/inventory/low-stock', auth, (req, res) => {
  const listId = req.query.list_id || null
  res.json(db.getLowStockItems(req.user.id, listId))
})

app.post('/api/inventory', auth, (req, res) => {
  const { list_id, catalog_part_id, name, part_number, qty_on_hand, qty_min, qty_max, unit, notes, expense_timing, unit_cost } = req.body ?? {}
  const listId = list_id || db.ensureDefaultInventoryList(req.user.id)
  if (!db.getInventoryList(listId, req.user.id)) return res.status(400).json({ error: 'Inventory list not found' })
  let itemName = name?.trim()
  let itemNumber = part_number?.trim() || null
  if (catalog_part_id) {
    const catalogPart = db.getPart(catalog_part_id, req.user.id)
    if (!catalogPart) return res.status(400).json({ error: 'Catalog part not found' })
    itemName = itemName || catalogPart.name
    itemNumber = itemNumber ?? catalogPart.part_number
  }
  if (!itemName) return res.status(400).json({ error: 'name required' })
  const item = db.createInventoryItem({
    id: randomUUID(),
    user_id: req.user.id,
    list_id: listId,
    catalog_part_id: catalog_part_id ?? null,
    name: itemName,
    part_number: itemNumber,
    qty_on_hand: qty_on_hand ?? 0,
    qty_min: qty_min ?? 1,
    qty_max: qty_max ?? 0,
    unit: unit?.trim() || 'each',
    notes: notes?.trim() || null,
    expense_timing: expense_timing === 'on_purchase' ? 'on_purchase' : 'on_use',
    unit_cost: unit_cost != null && unit_cost !== '' ? parseFloat(unit_cost) : null,
  })
  res.status(201).json(item)
})

app.put('/api/inventory/:id', auth, (req, res) => {
  if (!db.getInventoryItem(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const { list_id, catalog_part_id, name, part_number, qty_on_hand, qty_min, qty_max, unit, notes, expense_timing, unit_cost } = req.body ?? {}
  const fields = {}
  if (list_id !== undefined) {
    if (!db.getInventoryList(list_id, req.user.id)) return res.status(400).json({ error: 'Inventory list not found' })
    fields.list_id = list_id
  }
  if (catalog_part_id !== undefined) fields.catalog_part_id = catalog_part_id || null
  if (name !== undefined) fields.name = name.trim()
  if (part_number !== undefined) fields.part_number = part_number?.trim() || null
  if (qty_on_hand !== undefined) fields.qty_on_hand = qty_on_hand
  if (qty_min !== undefined) fields.qty_min = qty_min
  if (qty_max !== undefined) fields.qty_max = qty_max
  if (unit !== undefined) fields.unit = unit?.trim() || 'each'
  if (notes !== undefined) fields.notes = notes?.trim() || null
  if (expense_timing !== undefined) fields.expense_timing = expense_timing === 'on_purchase' ? 'on_purchase' : 'on_use'
  if (unit_cost !== undefined) fields.unit_cost = unit_cost != null && unit_cost !== '' ? parseFloat(unit_cost) : null
  res.json(db.updateInventoryItem(req.params.id, req.user.id, fields))
})

app.post('/api/inventory/:id/archive', auth, (req, res) => {
  const item = db.getInventoryItem(req.params.id, req.user.id)
  if (!item) return res.status(404).json({ error: 'Not found' })
  if (item.archived_at) return res.status(400).json({ error: 'Item is already archived' })
  res.json(db.archiveInventoryItem(req.params.id, req.user.id))
})

app.delete('/api/inventory/:id', auth, (req, res) => {
  if (!db.getInventoryItem(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteInventoryItem(req.params.id, req.user.id)
  res.json({ ok: true })
})

// ── Wish Lists ────────────────────────────────────────────────────────────────
function wishListApiUnavailable(res, err) {
  console.error('Wish list API error:', err)
  return res.status(503).json({
    error: 'Wish list database is not ready. Deploy server/db.js and restart the API (pm2 restart rvlifetracker-api).',
  })
}

function registerWishListRoutes(base) {
  app.get(base, auth, (req, res) => {
    try {
      if (typeof db.getWishLists !== 'function') {
        return res.status(503).json({ error: 'Wish list API is outdated. Deploy server/index.js and server/db.js, then restart the API.' })
      }
      res.json(db.getWishLists(req.user.id))
    } catch (err) {
      wishListApiUnavailable(res, err)
    }
  })

  app.get(`${base}/items`, auth, (req, res) => {
    try {
      const listId = req.query.list_id || null
      res.json(db.getWishListItems(req.user.id, listId))
    } catch (err) {
      wishListApiUnavailable(res, err)
    }
  })

  app.post(`${base}/items`, auth, (req, res) => {
    const { list_id, title, description, url, location, estimated_cost, priority, is_done, notes, sort_order } = req.body ?? {}
    if (!list_id || !db.getWishList(list_id, req.user.id)) return res.status(400).json({ error: 'Wish list not found' })
    if (!title?.trim()) return res.status(400).json({ error: 'title required' })
    const item = db.createWishListItem({
      id: randomUUID(),
      user_id: req.user.id,
      list_id,
      title: title.trim(),
      description: description?.trim() || null,
      url: url?.trim() || null,
      location: location?.trim() || null,
      estimated_cost: estimated_cost != null && estimated_cost !== '' ? parseFloat(estimated_cost) : null,
      priority: priority ?? 'normal',
      is_done: is_done ? 1 : 0,
      notes: notes?.trim() || null,
      sort_order: sort_order ?? 0,
    })
    res.status(201).json(item)
  })

  app.put(`${base}/items/:id`, auth, (req, res) => {
    if (!db.getWishListItem(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    const { list_id, title, description, url, location, estimated_cost, priority, is_done, notes, sort_order } = req.body ?? {}
    const fields = {}
    if (list_id !== undefined) {
      if (!db.getWishList(list_id, req.user.id)) return res.status(400).json({ error: 'Wish list not found' })
      fields.list_id = list_id
    }
    if (title !== undefined) fields.title = title.trim()
    if (description !== undefined) fields.description = description?.trim() || null
    if (url !== undefined) fields.url = url?.trim() || null
    if (location !== undefined) fields.location = location?.trim() || null
    if (estimated_cost !== undefined) fields.estimated_cost = estimated_cost != null && estimated_cost !== '' ? parseFloat(estimated_cost) : null
    if (priority !== undefined) fields.priority = priority
    if (is_done !== undefined) fields.is_done = is_done ? 1 : 0
    if (notes !== undefined) fields.notes = notes?.trim() || null
    if (sort_order !== undefined) fields.sort_order = sort_order
    res.json(db.updateWishListItem(req.params.id, req.user.id, fields))
  })

  app.delete(`${base}/items/:id`, auth, (req, res) => {
    if (!db.getWishListItem(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    db.deleteWishListItem(req.params.id, req.user.id)
    res.json({ ok: true })
  })

  app.post(base, auth, (req, res) => {
    const { name, list_type, description } = req.body ?? {}
    if (!name?.trim()) return res.status(400).json({ error: 'name required' })
    const list = db.createWishList({
      id: randomUUID(),
      user_id: req.user.id,
      name: name.trim(),
      list_type: list_type ?? 'other',
      description: description?.trim() || null,
    })
    res.status(201).json({ ...list, item_count: 0, open_count: 0 })
  })

  app.put(`${base}/:id`, auth, (req, res) => {
    if (!db.getWishList(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    const { name, list_type, description } = req.body ?? {}
    const fields = {}
    if (name !== undefined) fields.name = name.trim()
    if (list_type !== undefined) fields.list_type = list_type
    if (description !== undefined) fields.description = description
    res.json(db.updateWishList(req.params.id, req.user.id, fields))
  })

  app.delete(`${base}/:id`, auth, (req, res) => {
    if (!db.getWishList(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    db.deleteWishList(req.params.id, req.user.id)
    res.json({ ok: true })
  })
}

for (const base of ['/api/wish-list', '/api/wishlists', '/api/wishlist']) {
  registerWishListRoutes(base)
}

// ── RV Profile ────────────────────────────────────────────────────────────────
app.get('/api/rv-profile', auth, (req, res) => {
  const profile = db.getRVProfile(req.user.id)
  const appliances = db.getAppliances(req.user.id)
  res.json({ profile: profile ?? null, appliances })
})

app.put('/api/rv-profile', auth, (req, res) => {
  try {
    const defaults = { nickname: null, manufacturer: null, make: null, model: null, year: null, vin: null, rv_type: null,
      length_ft: null, gvwr_lbs: null, slide_count: null, axle_count: null, tire_size: null,
      hitch_type: null, engine_type: null, fuel_type: null, insurance_co: null,
      policy_number: null, policy_expiry: null, notes: null }
    const data = { ...defaults, ...req.body, id: randomUUID(), user_id: req.user.id }
    const profile = db.upsertRVProfile(data)
    res.json(profile)
  } catch (e) {
    console.error('RV profile save error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.post('/api/rv-profile/appliances', auth, (req, res) => {
  const { name, make, model, serial_num, installed, notes } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  res.status(201).json(db.createAppliance({ id: randomUUID(), user_id: req.user.id, name: name.trim(), make: make ?? null, model: model ?? null, serial_num: serial_num ?? null, installed: installed ?? null, notes: notes ?? null }))
})

app.put('/api/rv-profile/appliances/:id', auth, (req, res) => {
  db.updateAppliance(req.params.id, req.user.id, req.body)
  res.json({ ok: true })
})

app.delete('/api/rv-profile/appliances/:id', auth, (req, res) => {
  db.deleteAppliance(req.params.id, req.user.id)
  res.json({ ok: true })
})

// ── Maintenance Tasks ─────────────────────────────────────────────────────────
app.get('/api/tasks', auth, (req, res) => res.json(db.getTasks(req.user.id)))

app.post('/api/tasks', auth, (req, res) => {
  const { title, description, category, cadence, season, schedule_type, frequency_days, next_due_date, labor_cost, notes } = req.body ?? {}
  if (!title?.trim()) return res.status(400).json({ error: 'Title required' })
  res.status(201).json(db.createTask({ id: randomUUID(), user_id: req.user.id, title: title.trim(), description: description ?? null, category: category ?? 'other', cadence: cadence ?? 'monthly', season: season ?? null, schedule_type: schedule_type ?? 'recurring', frequency_days: frequency_days ?? null, next_due_date: next_due_date ?? null, estimated_cost: null, labor_cost: labor_cost ?? null, notes: notes ?? null, is_active: 1 }))
})

app.put('/api/tasks/:id', auth, (req, res) => {
  if (!db.getTask(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  res.json(db.updateTask(req.params.id, req.user.id, req.body))
})

app.delete('/api/tasks/:id', auth, (req, res) => {
  if (!db.getTask(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteTask(req.params.id, req.user.id); res.json({ ok: true })
})

app.get('/api/tasks/:id/parts', auth, (req, res) => {
  if (!db.getTask(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  res.json(db.getTaskParts(req.params.id))
})

app.put('/api/tasks/:id/parts', auth, (req, res) => {
  if (!db.getTask(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const parts = (req.body ?? []).map((p) => ({
    id: randomUUID(),
    catalog_part_id: p.catalog_part_id ?? null,
    part_name: p.part_name,
    part_number: p.part_number ?? null,
    quantity: p.quantity ?? 1,
    unit_cost: p.unit_cost ?? null,
    supplier: p.supplier ?? null,
    notes: p.notes ?? null,
  }))
  db.replaceTaskParts(req.params.id, req.user.id, parts)
  res.json(db.getTaskParts(req.params.id))
})

app.post('/api/tasks/:id/complete', auth, (req, res) => {
  const task = db.getTask(req.params.id, req.user.id)
  if (!task) return res.status(404).json({ error: 'Not found' })
  const { completed_date, notes, total_cost, labor_cost, parts = [] } = req.body ?? {}
  const date = completed_date ?? new Date().toISOString().slice(0, 10)
  const cid = randomUUID()
  const completion = db.createCompletion({ id: cid, task_id: task.id, user_id: req.user.id, title: task.title, category: task.category, completed_date: date, notes: notes ?? null, total_cost: total_cost ?? null, labor_cost: labor_cost ?? null })
  const mappedParts = parts.map((p) => mapCompletionPart(cid, p))
  if (mappedParts.length) db.replaceCompletionParts(cid, mappedParts)
  const { expenses: inventoryExpenses } = db.syncInventoryFromCompletionChange(req.user.id, [], mappedParts, {
    completionId: cid,
    completedDate: date,
    title: task.title,
  })
  if (task.schedule_type === 'recurring' && task.frequency_days) db.updateTask(task.id, req.user.id, { next_due_date: addDays(date, task.frequency_days) })
  res.status(201).json({ ...completion, parts: db.getCompletionParts(cid), inventory_expenses: inventoryExpenses })
})

// ── Completions ───────────────────────────────────────────────────────────────
app.get('/api/completions', auth, (req, res) => {
  const completions = db.getCompletions(req.user.id, { limit: parseInt(req.query.limit) || 100, offset: parseInt(req.query.offset) || 0, taskId: req.query.task_id })
  res.json(completions.map((c) => ({ ...c, parts: db.getCompletionParts(c.id) })))
})

app.post('/api/completions', auth, (req, res) => {
  const { task_id, title, category, completed_date, notes, total_cost, labor_cost, parts = [] } = req.body ?? {}
  if (!title?.trim() || !completed_date) return res.status(400).json({ error: 'title and completed_date required' })
  const id = randomUUID()
  const c = db.createCompletion({ id, task_id: task_id ?? null, user_id: req.user.id, title: title.trim(), category: category ?? null, completed_date, notes: notes ?? null, total_cost: total_cost ?? null, labor_cost: labor_cost ?? null })
  const mappedParts = parts.map((p) => mapCompletionPart(id, p))
  if (mappedParts.length) db.replaceCompletionParts(id, mappedParts)
  const { expenses: inventoryExpenses } = db.syncInventoryFromCompletionChange(req.user.id, [], mappedParts, {
    completionId: id,
    completedDate: completed_date,
    title: title.trim(),
  })
  res.status(201).json({ ...c, parts: db.getCompletionParts(id), inventory_expenses: inventoryExpenses })
})

app.put('/api/completions/:id', auth, (req, res) => {
  if (!db.getCompletion(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const oldParts = db.getCompletionParts(req.params.id)
  const { parts, ...fields } = req.body ?? {}
  const updated = db.updateCompletion(req.params.id, req.user.id, fields)
  if (Array.isArray(parts)) {
    const mappedParts = parts.map((p) => mapCompletionPart(req.params.id, p))
    db.replaceCompletionParts(req.params.id, mappedParts)
    db.syncInventoryFromCompletionChange(req.user.id, oldParts, mappedParts, {
      completionId: req.params.id,
      completedDate: updated.completed_date,
      title: updated.title,
    })
  }
  res.json({ ...updated, parts: db.getCompletionParts(req.params.id) })
})

app.delete('/api/completions/:id', auth, (req, res) => {
  if (!db.getCompletion(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const oldParts = db.getCompletionParts(req.params.id)
  db.deleteCompletion(req.params.id, req.user.id)
  db.syncInventoryFromCompletionChange(req.user.id, oldParts, [])
  res.json({ ok: true })
})

// ── Task Categories ────────────────────────────────────────────────────────────
app.get('/api/tasks/categories', auth, (req, res) => res.json(db.getTaskCategories(req.user.id)))

app.post('/api/tasks/categories', auth, (req, res) => {
  const { name } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  res.status(201).json(db.createTaskCategory({ id: randomUUID(), user_id: req.user.id, name: name.trim() }))
})

app.put('/api/tasks/categories/:id', auth, (req, res) => {
  const { name } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  res.json(db.updateTaskCategory(req.params.id, req.user.id, name.trim()))
})

app.delete('/api/tasks/categories/:id', auth, (req, res) => {
  db.deleteTaskCategory(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Part Categories ────────────────────────────────────────────────────────────
app.get('/api/parts/categories', auth, (req, res) => res.json(db.getPartCategories(req.user.id)))

app.post('/api/parts/categories', auth, (req, res) => {
  const { name } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  res.status(201).json(db.createPartCategory({ id: randomUUID(), user_id: req.user.id, name: name.trim() }))
})

app.put('/api/parts/categories/:id', auth, (req, res) => {
  const { name } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  res.json(db.updatePartCategory(req.params.id, req.user.id, name.trim()))
})

app.delete('/api/parts/categories/:id', auth, (req, res) => {
  db.deletePartCategory(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Parts Catalog ─────────────────────────────────────────────────────────────
app.get('/api/parts', auth, (req, res) => res.json(db.getParts(req.user.id)))

app.post('/api/parts', auth, (req, res) => {
  const { name, part_number, description, category, supplier, last_purchase_price, purchase_quantity, purchase_unit, purchase_url, notes, group_id } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  res.status(201).json(db.createPart({ id: randomUUID(), user_id: req.user.id, group_id: group_id ?? null, name: name.trim(), part_number: part_number ?? null, description: description ?? null, category: category ?? 'other', supplier: supplier ?? null, last_purchase_price: last_purchase_price ?? null, purchase_quantity: purchase_quantity ?? 1, purchase_unit: purchase_unit ?? 'each', purchase_url: purchase_url ?? null, notes: notes ?? null }))
})

app.put('/api/parts/:id', auth, (req, res) => {
  if (!db.getPart(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  res.json(db.updatePart(req.params.id, req.user.id, req.body))
})

app.delete('/api/parts/:id', auth, (req, res) => {
  if (!db.getPart(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deletePart(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Part Images ───────────────────────────────────────────────────────────────
app.use('/uploads', express.static(UPLOADS_DIR))

app.get('/api/parts/:id/images', auth, (req, res) => {
  res.json(db.getPartImages(req.params.id))
})

app.post('/api/parts/:id/images', auth, imageUpload.single('image'), (req, res) => {
  if (!db.getPart(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  if (!req.file) return res.status(400).json({ error: 'No image file provided' })
  const ext = path.extname(req.file.originalname).toLowerCase()
  const newFilename = req.file.filename + ext
  fs.renameSync(req.file.path, path.join(IMAGES_DIR, newFilename))
  const img = db.addPartImage({ id: randomUUID(), part_id: req.params.id, user_id: req.user.id, filename: newFilename, original_name: req.file.originalname })
  res.status(201).json(img)
})

app.delete('/api/parts/images/:imgId', auth, (req, res) => {
  const row = db.deletePartImage(req.params.imgId, req.user.id)
  if (row) fs.unlink(path.join(IMAGES_DIR, row.filename), () => {})
  res.json({ ok: true })
})

// ── Part Documents ────────────────────────────────────────────────────────────
app.get('/api/parts/:id/documents', auth, (req, res) => {
  res.json(db.getPartDocuments(req.params.id))
})

app.post('/api/parts/:id/documents', auth, docUpload.single('document'), (req, res) => {
  if (!db.getPart(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  if (!req.file) return res.status(400).json({ error: 'No document file provided' })
  const ext = path.extname(req.file.originalname).toLowerCase()
  const newFilename = req.file.filename + ext
  fs.renameSync(req.file.path, path.join(DOCS_DIR, newFilename))
  const doc = db.addPartDocument({ id: randomUUID(), part_id: req.params.id, user_id: req.user.id, filename: newFilename, original_name: req.file.originalname, doc_type: req.body.doc_type ?? null })
  res.status(201).json(doc)
})

app.delete('/api/parts/documents/:docId', auth, (req, res) => {
  const row = db.deletePartDocument(req.params.docId, req.user.id)
  if (row) fs.unlink(path.join(DOCS_DIR, row.filename), () => {})
  res.json({ ok: true })
})

// ── Document Library ──────────────────────────────────────────────────────────
app.get('/api/documents', auth, (req, res) => {
  const category = req.query.category
  res.json(db.getLibraryDocuments(req.user.id, category))
})

app.post('/api/documents', auth, libraryUpload.single('file'), (req, res) => {
  const { title, category, description, related_to, notes } = req.body ?? {}
  if (!title?.trim()) return res.status(400).json({ error: 'Title required' })
  if (!req.file) return res.status(400).json({ error: 'File required' })
  const ext = path.extname(req.file.originalname).toLowerCase()
  const newFilename = req.file.filename + ext
  fs.renameSync(req.file.path, path.join(LIBRARY_DIR, newFilename))
  const doc = db.createLibraryDocument({
    id: randomUUID(),
    user_id: req.user.id,
    title: title.trim(),
    category: category?.trim() || 'other',
    description: description?.trim() || null,
    related_to: related_to?.trim() || null,
    filename: newFilename,
    original_name: req.file.originalname,
    mime_type: req.file.mimetype,
    notes: notes?.trim() || null,
  })
  res.status(201).json(doc)
})

app.put('/api/documents/:id', auth, (req, res) => {
  if (!db.getLibraryDocument(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const { title, category, description, related_to, notes } = req.body ?? {}
  const fields = {}
  if (title !== undefined) {
    if (!title?.trim()) return res.status(400).json({ error: 'Title required' })
    fields.title = title.trim()
  }
  if (category !== undefined) fields.category = category?.trim() || 'other'
  if (description !== undefined) fields.description = description?.trim() || null
  if (related_to !== undefined) fields.related_to = related_to?.trim() || null
  if (notes !== undefined) fields.notes = notes?.trim() || null
  if (!Object.keys(fields).length) return res.status(400).json({ error: 'No fields to update' })
  res.json(db.updateLibraryDocument(req.params.id, req.user.id, fields))
})

app.post('/api/documents/:id/file', auth, libraryUpload.single('file'), (req, res) => {
  const existing = db.getLibraryDocument(req.params.id, req.user.id)
  if (!existing) return res.status(404).json({ error: 'Not found' })
  if (!req.file) return res.status(400).json({ error: 'File required' })
  const oldPath = path.join(LIBRARY_DIR, existing.filename)
  if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath)
  const ext = path.extname(req.file.originalname).toLowerCase()
  const newFilename = req.file.filename + ext
  fs.renameSync(req.file.path, path.join(LIBRARY_DIR, newFilename))
  res.json(db.updateLibraryDocument(req.params.id, req.user.id, {
    filename: newFilename,
    original_name: req.file.originalname,
    mime_type: req.file.mimetype,
  }))
})

app.delete('/api/documents/:id', auth, (req, res) => {
  const row = db.deleteLibraryDocument(req.params.id, req.user.id)
  if (!row) return res.status(404).json({ error: 'Not found' })
  const filePath = path.join(LIBRARY_DIR, row.filename)
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
  res.json({ ok: true })
})

// ── Campground Log ────────────────────────────────────────────────────────────
app.get('/api/campgrounds', auth, (req, res) => res.json(db.getCampgrounds(req.user.id)))

function syncCampgroundExpense(cg, userId) {
  if (!cg) return
  const location = [cg.name, cg.city, cg.state].filter(Boolean).join(', ')
  const nights = (cg.arrived_date && cg.departed_date)
    ? Math.max(1, Math.round((new Date(cg.departed_date) - new Date(cg.arrived_date)) / 86400000))
    : null
  const cost = cg.total_cost ?? (cg.nightly_rate && nights ? cg.nightly_rate * nights : null)
  const description = `Campground: ${location}${nights ? ` (${nights} night${nights !== 1 ? 's' : ''})` : ''}`
  const existing = db.getExpenseByCampground(cg.id, userId)
  if (cost != null && cost > 0) {
    const expenseDate = cg.departed_date ?? cg.arrived_date
    if (existing) {
      db.updateExpense(existing.id, userId, { description, amount: cost, expense_date: expenseDate, category: 'campground', vendor: cg.name, notes: cg.notes ?? null })
    } else {
      db.createExpense({ id: randomUUID(), user_id: userId, campground_log_id: cg.id, description, amount: cost, category: 'campground', expense_date: expenseDate, vendor: cg.name, notes: cg.notes ?? null })
    }
  } else if (existing) {
    db.deleteExpense(existing.id, userId)
  }
}

app.post('/api/campgrounds', auth, (req, res) => {
  const { name, arrived_date } = req.body ?? {}
  if (!name?.trim() || !arrived_date) return res.status(400).json({ error: 'name and arrived_date required' })
  const { city, state, site_number, site_type, hookups, departed_date, nightly_rate, total_cost, overall_rating, wifi_rating, amenities, notes } = req.body
  const cg = db.createCampground({ id: randomUUID(), user_id: req.user.id, name: name.trim(), city: city ?? null, state: state ?? null, site_number: site_number ?? null, site_type: site_type ?? null, hookups: hookups ?? null, arrived_date, departed_date: departed_date ?? null, nightly_rate: nightly_rate ?? null, total_cost: total_cost ?? null, overall_rating: overall_rating ?? null, wifi_rating: wifi_rating ?? null, amenities: amenities ?? null, notes: notes ?? null })
  syncCampgroundExpense(cg, req.user.id)
  res.status(201).json(cg)
})

app.put('/api/campgrounds/:id', auth, (req, res) => {
  if (!db.getCampground(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const cg = db.updateCampground(req.params.id, req.user.id, req.body)
  syncCampgroundExpense(cg, req.user.id)
  res.json(cg)
})

app.delete('/api/campgrounds/:id', auth, (req, res) => {
  const cg = db.getCampground(req.params.id, req.user.id)
  if (!cg) return res.status(404).json({ error: 'Not found' })
  const linked = db.getExpenseByCampground(req.params.id, req.user.id)
  if (linked) db.deleteExpense(linked.id, req.user.id)
  db.deleteCampground(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Mileage & Travel ──────────────────────────────────────────────────────────
app.get('/api/travel', auth, (req, res) => res.json(db.getTravelLogs(req.user.id)))

app.post('/api/travel', auth, (req, res) => {
  const { travel_date, to_location } = req.body ?? {}
  if (!travel_date || !to_location?.trim()) return res.status(400).json({ error: 'travel_date and to_location required' })
  const { from_location, miles, fuel_gallons, fuel_cost, fuel_price_per_gal, odometer_start, odometer_end, drive_time_hrs, road_conditions, notes } = req.body
  res.status(201).json(db.createTravelLog({ id: randomUUID(), user_id: req.user.id, travel_date, from_location: from_location ?? null, to_location: to_location.trim(), miles: miles ?? null, fuel_gallons: fuel_gallons ?? null, fuel_cost: fuel_cost ?? null, fuel_price_per_gal: fuel_price_per_gal ?? null, odometer_start: odometer_start ?? null, odometer_end: odometer_end ?? null, drive_time_hrs: drive_time_hrs ?? null, road_conditions: road_conditions ?? null, notes: notes ?? null }))
})

app.put('/api/travel/:id', auth, (req, res) => {
  if (!db.getTravelLog(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  res.json(db.updateTravelLog(req.params.id, req.user.id, req.body))
})

app.delete('/api/travel/:id', auth, (req, res) => {
  if (!db.getTravelLog(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteTravelLog(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Service Directory ─────────────────────────────────────────────────────────
const SERVICE_CENTER_TYPES = ['local', 'multi_location', 'national']
function serviceTypeOr(value, fallback = 'local') {
  return SERVICE_CENTER_TYPES.includes(value) ? value : fallback
}

app.get('/api/service-centers', auth, (req, res) => res.json(db.getServiceCenters(req.user.id)))

app.post('/api/service-centers', auth, (req, res) => {
  try {
    const { name, center_type, contact_name, phone, email, website, address, city, state, zip, specialties, rating, used_before, would_use_again, notes } = req.body ?? {}
    if (!name?.trim()) return res.status(400).json({ error: 'name required' })
    const row = db.createServiceCenter({
      id: randomUUID(), user_id: req.user.id, name: name.trim(),
      center_type: serviceTypeOr(center_type), contact_name: contact_name ?? null,
      phone: phone ?? null, email: email ?? null, website: website ?? null,
      address: address ?? null, city: city ?? null, state: state ?? null, zip: zip ?? null,
      specialties: specialties ?? null, rating: rating ?? null,
      used_before: used_before ? 1 : 0, would_use_again: would_use_again === false || would_use_again === 0 ? 0 : 1,
      notes: notes ?? null,
    })
    res.status(201).json(row)
  } catch (e) {
    console.error('Create service center error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.put('/api/service-centers/:id', auth, (req, res) => {
  try {
    if (!db.getServiceCenter(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    const fields = { ...req.body }
    if (fields.center_type !== undefined) fields.center_type = serviceTypeOr(fields.center_type, undefined)
    if (fields.center_type === undefined) delete fields.center_type
    if (fields.used_before !== undefined) fields.used_before = fields.used_before ? 1 : 0
    if (fields.would_use_again !== undefined) fields.would_use_again = fields.would_use_again ? 1 : 0
    res.json(db.updateServiceCenter(req.params.id, req.user.id, fields))
  } catch (e) {
    console.error('Update service center error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.delete('/api/service-centers/:id', auth, (req, res) => {
  if (!db.getServiceCenter(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteServiceCenter(req.params.id, req.user.id); res.json({ ok: true })
})

app.get('/api/service-technicians', auth, (req, res) => res.json(db.getServiceTechnicians(req.user.id)))

app.post('/api/service-technicians', auth, (req, res) => {
  try {
    const { name, company, phone, email, website, address, city, state, zip, service_area, specialties, is_shop, is_mobile, rating, used_before, would_use_again, notes } = req.body ?? {}
    if (!name?.trim()) return res.status(400).json({ error: 'name required' })
    const row = db.createServiceTechnician({
      id: randomUUID(), user_id: req.user.id, name: name.trim(), company: company ?? null,
      phone: phone ?? null, email: email ?? null, website: website ?? null,
      address: address ?? null, city: city ?? null, state: state ?? null, zip: zip ?? null,
      service_area: service_area ?? null,
      specialties: specialties ?? null,
      is_shop: is_shop ? 1 : 0, is_mobile: is_mobile ? 1 : 0,
      rating: rating ?? null,
      used_before: used_before ? 1 : 0, would_use_again: would_use_again === false || would_use_again === 0 ? 0 : 1,
      notes: notes ?? null,
    })
    res.status(201).json(row)
  } catch (e) {
    console.error('Create service technician error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.put('/api/service-technicians/:id', auth, (req, res) => {
  try {
    if (!db.getServiceTechnician(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    const fields = { ...req.body }
    if (fields.used_before !== undefined) fields.used_before = fields.used_before ? 1 : 0
    if (fields.would_use_again !== undefined) fields.would_use_again = fields.would_use_again ? 1 : 0
    if (fields.is_shop !== undefined) fields.is_shop = fields.is_shop ? 1 : 0
    if (fields.is_mobile !== undefined) fields.is_mobile = fields.is_mobile ? 1 : 0
    res.json(db.updateServiceTechnician(req.params.id, req.user.id, fields))
  } catch (e) {
    console.error('Update service technician error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.delete('/api/service-technicians/:id', auth, (req, res) => {
  if (!db.getServiceTechnician(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteServiceTechnician(req.params.id, req.user.id); res.json({ ok: true })
})

app.get('/api/service-dealerships', auth, (req, res) => res.json(db.getServiceDealerships(req.user.id)))

app.post('/api/service-dealerships', auth, (req, res) => {
  try {
    const { name, brands, contact_name, phone, email, website, address, city, state, zip, departments, membership_name, membership_number, service_type, rating, used_before, would_use_again, notes } = req.body ?? {}
    if (!name?.trim()) return res.status(400).json({ error: 'name required' })
    const row = db.createServiceDealership({
      id: randomUUID(), user_id: req.user.id, name: name.trim(), brands: brands ?? null,
      contact_name: contact_name ?? null, phone: phone ?? null, email: email ?? null, website: website ?? null,
      address: address ?? null, city: city ?? null, state: state ?? null, zip: zip ?? null,
      departments: departments ?? null, membership_name: membership_name ?? null,
      membership_number: membership_number ?? null, service_type: serviceTypeOr(service_type), rating: rating ?? null,
      used_before: used_before ? 1 : 0, would_use_again: would_use_again === false || would_use_again === 0 ? 0 : 1,
      notes: notes ?? null,
    })
    res.status(201).json(row)
  } catch (e) {
    console.error('Create service dealership error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.put('/api/service-dealerships/:id', auth, (req, res) => {
  try {
    if (!db.getServiceDealership(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    const fields = { ...req.body }
    if (fields.service_type !== undefined) fields.service_type = serviceTypeOr(fields.service_type, undefined)
    if (fields.service_type === undefined) delete fields.service_type
    if (fields.used_before !== undefined) fields.used_before = fields.used_before ? 1 : 0
    if (fields.would_use_again !== undefined) fields.would_use_again = fields.would_use_again ? 1 : 0
    res.json(db.updateServiceDealership(req.params.id, req.user.id, fields))
  } catch (e) {
    console.error('Update service dealership error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.delete('/api/service-dealerships/:id', auth, (req, res) => {
  if (!db.getServiceDealership(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteServiceDealership(req.params.id, req.user.id); res.json({ ok: true })
})

const PARTS_STORE_TYPES = ['online', 'online_physical', 'location']

app.get('/api/parts-stores', auth, (req, res) => res.json(db.getPartsStores(req.user.id)))

app.post('/api/parts-stores', auth, (req, res) => {
  try {
    const { name, store_type, service_type, categories, membership_name, membership_number, contact_name, phone, email, website, address, city, state, zip, locations, rating, used_before, would_use_again, notes } = req.body ?? {}
    if (!name?.trim()) return res.status(400).json({ error: 'name required' })
    const row = db.createPartsStore({
      id: randomUUID(), user_id: req.user.id, name: name.trim(),
      store_type: PARTS_STORE_TYPES.includes(store_type) ? store_type : 'online',
      service_type: serviceTypeOr(service_type),
      categories: categories ?? null,
      membership_name: membership_name ?? null, membership_number: membership_number ?? null,
      contact_name: contact_name ?? null, phone: phone ?? null, email: email ?? null, website: website ?? null,
      address: address ?? null, city: city ?? null, state: state ?? null, zip: zip ?? null,
      locations: locations ?? null, rating: rating ?? null,
      used_before: used_before ? 1 : 0, would_use_again: would_use_again === false || would_use_again === 0 ? 0 : 1,
      notes: notes ?? null,
    })
    res.status(201).json(row)
  } catch (e) {
    console.error('Create parts store error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.put('/api/parts-stores/:id', auth, (req, res) => {
  try {
    if (!db.getPartsStore(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
    const fields = { ...req.body }
    if (fields.store_type !== undefined && !PARTS_STORE_TYPES.includes(fields.store_type)) delete fields.store_type
    if (fields.service_type !== undefined) fields.service_type = serviceTypeOr(fields.service_type, undefined)
    if (fields.service_type === undefined) delete fields.service_type
    if (fields.used_before !== undefined) fields.used_before = fields.used_before ? 1 : 0
    if (fields.would_use_again !== undefined) fields.would_use_again = fields.would_use_again ? 1 : 0
    res.json(db.updatePartsStore(req.params.id, req.user.id, fields))
  } catch (e) {
    console.error('Update parts store error:', e.message)
    res.status(500).json({ error: e.message })
  }
})

app.delete('/api/parts-stores/:id', auth, (req, res) => {
  if (!db.getPartsStore(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deletePartsStore(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Utilities ─────────────────────────────────────────────────────────────────
app.get('/api/utilities', auth, (req, res) => res.json(db.getUtilityLogs(req.user.id)))

const UTILITY_LABELS = { propane: 'Propane', electric: 'Electric', water: 'Water', diesel: 'Diesel / Gasoline', gasoline: 'Diesel / Gasoline', sewer: 'Sewer', internet: 'Internet', tv_streaming: 'TV / Streaming', other: 'Utility' }

function syncUtilityExpense(utilLog, userId) {
  if (!utilLog) return
  const label = UTILITY_LABELS[utilLog.util_type] ?? 'Utility'
  const description = `${label}${utilLog.location ? ` — ${utilLog.location}` : ''}${utilLog.amount && utilLog.unit ? ` (${utilLog.amount} ${utilLog.unit})` : ''}`
  const existing = db.getExpenseByUtilityLog(utilLog.id, userId)
  if (utilLog.cost != null && utilLog.cost > 0) {
    if (existing) {
      db.updateExpense(existing.id, userId, { description, amount: utilLog.cost, expense_date: utilLog.log_date, category: 'utilities', notes: utilLog.notes ?? null })
    } else {
      db.createExpense({ id: randomUUID(), user_id: userId, utility_log_id: utilLog.id, description, amount: utilLog.cost, category: 'utilities', expense_date: utilLog.log_date, vendor: null, notes: utilLog.notes ?? null })
    }
  } else if (existing) {
    db.deleteExpense(existing.id, userId)
  }
}

app.post('/api/utilities', auth, (req, res) => {
  const { log_date, util_type, amount } = req.body ?? {}
  if (!log_date || !util_type || amount == null) return res.status(400).json({ error: 'log_date, util_type, amount required' })
  const { unit, cost, location, notes } = req.body
  const log = db.createUtilityLog({ id: randomUUID(), user_id: req.user.id, log_date, util_type, amount, unit: unit ?? null, cost: cost ?? null, location: location ?? null, notes: notes ?? null })
  syncUtilityExpense(log, req.user.id)
  res.status(201).json(log)
})

app.put('/api/utilities/:id', auth, (req, res) => {
  if (!db.getUtilityLog(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const log = db.updateUtilityLog(req.params.id, req.user.id, req.body)
  syncUtilityExpense(log, req.user.id)
  res.json(log)
})

app.delete('/api/utilities/:id', auth, (req, res) => {
  const log = db.getUtilityLog(req.params.id, req.user.id)
  if (!log) return res.status(404).json({ error: 'Not found' })
  const linked = db.getExpenseByUtilityLog(req.params.id, req.user.id)
  if (linked) db.deleteExpense(linked.id, req.user.id)
  db.deleteUtilityLog(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Budget ────────────────────────────────────────────────────────────────────
app.get('/api/budget/categories', auth, (req, res) => res.json(db.getBudgetCategories(req.user.id)))

app.post('/api/budget/categories', auth, (req, res) => {
  const { name, type, color } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  res.status(201).json(db.createBudgetCategory({ id: randomUUID(), user_id: req.user.id, name: name.trim(), type: type ?? 'expense', color: color ?? null, sort_order: 0 }))
})

app.put('/api/budget/categories/:id', auth, (req, res) => {
  db.updateBudgetCategory(req.params.id, req.user.id, req.body); res.json({ ok: true })
})

app.delete('/api/budget/categories/:id', auth, (req, res) => {
  db.deleteBudgetCategory(req.params.id, req.user.id); res.json({ ok: true })
})

app.get('/api/budget/transactions', auth, (req, res) => {
  res.json(db.getBudgetTransactions(req.user.id, { limit: parseInt(req.query.limit) || 300, month: req.query.month }))
})

app.post('/api/budget/transactions', auth, (req, res) => {
  const { description, amount, type, txn_date } = req.body ?? {}
  if (!description?.trim() || amount == null || !txn_date) return res.status(400).json({ error: 'description, amount, txn_date required' })
  const { category_id, vendor, notes } = req.body
  res.status(201).json(db.createBudgetTransaction({ id: randomUUID(), user_id: req.user.id, category_id: category_id ?? null, description: description.trim(), amount: parseFloat(amount), type: type ?? 'expense', txn_date, vendor: vendor ?? null, notes: notes ?? null }))
})

app.put('/api/budget/transactions/:id', auth, (req, res) => {
  if (!db.getBudgetTransaction(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  res.json(db.updateBudgetTransaction(req.params.id, req.user.id, req.body))
})

app.delete('/api/budget/transactions/:id', auth, (req, res) => {
  if (!db.getBudgetTransaction(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteBudgetTransaction(req.params.id, req.user.id); res.json({ ok: true })
})

app.get('/api/budget/targets', auth, (req, res) => {
  const month = req.query.month ?? new Date().toISOString().slice(0, 7)
  res.json(db.getBudgetTargets(req.user.id, month))
})

app.post('/api/budget/targets', auth, (req, res) => {
  const { category_id, month, amount } = req.body ?? {}
  if (!category_id || !month || amount == null) return res.status(400).json({ error: 'category_id, month, amount required' })
  const id = db.upsertBudgetTarget({ id: randomUUID(), user_id: req.user.id, category_id, month, amount: parseFloat(amount) })
  res.json({ id })
})

// ── Checklists ────────────────────────────────────────────────────────────────
app.get('/api/checklists', auth, (req, res) => {
  const templates = db.getChecklistTemplates(req.user.id)
  res.json(templates.map((t) => ({ ...t, items: db.getChecklistItems(t.id) })))
})

app.post('/api/checklists', auth, (req, res) => {
  const { name, description, template_type, items = [] } = req.body ?? {}
  if (!name?.trim()) return res.status(400).json({ error: 'name required' })
  const id = randomUUID()
  const template = db.createChecklistTemplate({ id, user_id: req.user.id, name: name.trim(), description: description ?? null, template_type: template_type ?? 'custom' })
  if (items.length) db.replaceChecklistItems(id, items.map((item, i) => ({ id: randomUUID(), template_id: id, label: item.label, notes: item.notes ?? null, sort_order: i })))
  res.status(201).json({ ...template, items: db.getChecklistItems(id) })
})

app.put('/api/checklists/:id', auth, (req, res) => {
  if (!db.getChecklistTemplate(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  const { items, ...fields } = req.body ?? {}
  db.updateChecklistTemplate(req.params.id, req.user.id, fields)
  if (Array.isArray(items)) db.replaceChecklistItems(req.params.id, items.map((item, i) => ({ id: item.id ?? randomUUID(), template_id: req.params.id, label: item.label, notes: item.notes ?? null, sort_order: i })))
  res.json({ ok: true })
})

app.delete('/api/checklists/:id', auth, (req, res) => {
  db.deleteChecklistTemplate(req.params.id, req.user.id); res.json({ ok: true })
})

app.get('/api/checklists/runs', auth, (req, res) => res.json(db.getChecklistRuns(req.user.id)))

// Lists are saved separately from templates: a template only seeds the items.
app.post('/api/checklists/lists', auth, (req, res) => {
  const { name, template_id, items, run_date } = req.body ?? {}
  let listName = name?.trim()
  let listItems = Array.isArray(items)
    ? items.filter((i) => i?.label?.trim()).map((i) => ({ label: i.label.trim(), notes: i.notes?.trim() || null }))
    : null
  let templateId = null

  if (template_id) {
    const template = db.getChecklistTemplate(template_id, req.user.id)
    if (!template) return res.status(404).json({ error: 'Template not found' })
    templateId = template.id
    if (!listName) listName = template.name
    if (!listItems) {
      listItems = db.getChecklistItems(template.id).map((i) => ({ item_id: i.id, label: i.label, notes: i.notes }))
    }
  }

  if (!listName) return res.status(400).json({ error: 'name required' })
  if (!listItems?.length) return res.status(400).json({ error: 'At least one item is required' })

  const list = db.createChecklistList({
    id: randomUUID(),
    user_id: req.user.id,
    template_id: templateId,
    name: listName,
    run_date: run_date ?? new Date().toISOString().slice(0, 10),
    items: listItems,
  })
  res.status(201).json({ ...list, items: db.getChecklistRunItems(list.id) })
})

app.delete('/api/checklists/runs/:runId', auth, (req, res) => {
  db.deleteChecklistRun(req.params.runId, req.user.id)
  res.json({ ok: true })
})

app.get('/api/checklists/runs/:runId', auth, (req, res) => {
  const run = db.getChecklistRun(req.params.runId, req.user.id)
  if (!run) return res.status(404).json({ error: 'Not found' })
  res.json({ ...run, items: db.getChecklistRunItems(run.id) })
})

app.patch('/api/checklists/runs/:runId/items/:itemId', auth, (req, res) => {
  const run = db.getChecklistRun(req.params.runId, req.user.id)
  if (!run) return res.status(404).json({ error: 'Not found' })
  db.updateChecklistRunItem(req.params.itemId, req.params.runId, req.body.checked)
  const items = db.getChecklistRunItems(req.params.runId)
  const allDone = items.length > 0 && items.every((i) => i.checked)
  if (allDone !== !!run.completed) db.updateChecklistRun(req.params.runId, req.user.id, { completed: allDone ? 1 : 0 })
  res.json({ ok: true })
})

// ── Expenses ──────────────────────────────────────────────────────────────────
app.get('/api/expenses', auth, (req, res) => {
  const expenses = db.getExpenses(req.user.id, { limit: parseInt(req.query.limit) || 200, year: req.query.year ? parseInt(req.query.year) : undefined })
  res.json(expenses.map((e) => ({ ...e, receipts: db.getExpenseReceipts(e.id) })))
})

app.post('/api/expenses', auth, (req, res) => {
  const { description, amount, expense_date } = req.body ?? {}
  if (!description?.trim() || amount == null || !expense_date) return res.status(400).json({ error: 'description, amount, expense_date required' })
  const { category, fuel_usage, vendor, notes, completion_id, inventory_item_id } = req.body
  if (category === 'fuel' && !fuel_usage) return res.status(400).json({ error: 'fuel_usage required for Gas / Diesel expenses' })
  res.status(201).json(db.createExpense({
    id: randomUUID(),
    user_id: req.user.id,
    completion_id: completion_id ?? null,
    inventory_item_id: inventory_item_id ?? null,
    description: description.trim(),
    amount: parseFloat(amount),
    category: category ?? 'other',
    fuel_usage: category === 'fuel' ? fuel_usage : null,
    expense_date,
    vendor: vendor ?? null,
    notes: notes ?? null,
  }))
})

app.put('/api/expenses/:id', auth, (req, res) => {
  if (!db.getExpense(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  res.json(db.updateExpense(req.params.id, req.user.id, req.body))
})

app.delete('/api/expenses/:id', auth, (req, res) => {
  if (!db.getExpense(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  db.deleteExpense(req.params.id, req.user.id); res.json({ ok: true })
})

// ── Expense Receipts ──────────────────────────────────────────────────────────
app.get('/api/expenses/:id/receipts', auth, (req, res) => {
  if (!db.getExpense(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  res.json(db.getExpenseReceipts(req.params.id))
})

app.post('/api/expenses/:id/receipts', auth, receiptUpload.single('file'), (req, res) => {
  if (!db.getExpense(req.params.id, req.user.id)) return res.status(404).json({ error: 'Not found' })
  if (!req.file) return res.status(400).json({ error: 'No file provided' })
  const receipt = db.createExpenseReceipt({
    id: randomUUID(), expense_id: req.params.id, user_id: req.user.id,
    filename: req.file.filename, original_name: req.file.originalname,
    mime_type: req.file.mimetype,
  })
  res.status(201).json(receipt)
})

app.delete('/api/expenses/:id/receipts/:rid', auth, (req, res) => {
  const r = db.deleteExpenseReceipt(req.params.rid, req.user.id)
  if (!r) return res.status(404).json({ error: 'Not found' })
  const filePath = path.join(RECEIPTS_DIR, r.filename)
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
  res.json({ ok: true })
})

app.use('/uploads/receipts', express.static(RECEIPTS_DIR))

// Serve built frontend in production (same origin as /api — no Nginx proxy needed for API)
const DIST_DIR = path.join(__dirname, '..', 'dist')
if (process.env.NODE_ENV === 'production' || process.env.SERVE_STATIC === '1') {
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR))
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'))
    })
    console.log(`Serving frontend from ${DIST_DIR}`)
  } else {
    console.warn(`dist/ not found at ${DIST_DIR} — run "npm run build" in the project root`)
  }
}

// ── Backfill existing campground & utility entries that have no linked expense ─
function backfillExpenses() {
  try {
    const database = db.getDb()
    const users = database.prepare('SELECT id FROM users').all()
    let fixed = 0
    for (const u of users) {
      // Remove orphaned campground expenses (campground_log_id IS NULL, category = campground)
      // so we can re-create them with the correct link
      database.prepare(`DELETE FROM expenses WHERE user_id = ? AND category = 'campground' AND campground_log_id IS NULL`).run(u.id)
      // Remove orphaned utility expenses (utility_log_id IS NULL, category = utilities) same reason
      database.prepare(`DELETE FROM expenses WHERE user_id = ? AND category = 'utilities' AND utility_log_id IS NULL`).run(u.id)

      // Re-sync all campgrounds that have a cost
      const campgrounds = database.prepare('SELECT * FROM campground_logs WHERE user_id = ?').all(u.id)
      for (const cg of campgrounds) {
        const nights = (cg.arrived_date && cg.departed_date)
          ? Math.max(1, Math.round((new Date(cg.departed_date) - new Date(cg.arrived_date)) / 86400000))
          : null
        const cost = cg.total_cost ?? (cg.nightly_rate && nights ? cg.nightly_rate * nights : null)
        if (cost == null || cost <= 0) continue
        syncCampgroundExpense(cg, u.id); fixed++
      }
      // Re-sync all utility logs that have a cost
      const utilities = database.prepare('SELECT * FROM utility_logs WHERE user_id = ?').all(u.id)
      for (const ul of utilities) {
        if (!ul.cost || ul.cost <= 0) continue
        syncUtilityExpense(ul, u.id); fixed++
      }
    }
    if (fixed > 0) console.log(`Synced ${fixed} campground/utility expense(s)`)
  } catch (e) { console.error('Backfill error:', e.message) }
}

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`FullTimeRV Wizard API → http://localhost:${PORT}`)
  backfillExpenses()
})
