import Database from 'better-sqlite3'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { randomUUID } from 'crypto'
import 'dotenv/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_PATH = process.env.DB_PATH ?? path.join(__dirname, 'data.sqlite')
const IN_PATH = process.argv[2] ?? path.join(__dirname, 'content', 'blog-export.json')

if (!fs.existsSync(IN_PATH)) {
  console.error(`File not found: ${IN_PATH}`)
  process.exit(1)
}

const posts = JSON.parse(fs.readFileSync(IN_PATH, 'utf8'))
const db = new Database(DB_PATH)
const exists = db.prepare('SELECT id FROM blog_posts WHERE slug = ?')
const ins = db.prepare(`INSERT INTO blog_posts
  (id, slug, title, excerpt, content, is_published, published_at, created_at, updated_at)
  VALUES (@id, @slug, @title, @excerpt, @content, @is_published, @published_at, @created_at, @updated_at)`)
const upd = db.prepare(`UPDATE blog_posts SET
  title = @title, excerpt = @excerpt, content = @content, is_published = @is_published,
  published_at = @published_at, updated_at = @updated_at
  WHERE slug = @slug`)

let added = 0
let updated = 0
for (const post of posts) {
  const row = exists.get(post.slug)
  const payload = {
    id: row?.id ?? randomUUID(),
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt ?? null,
    content: post.content,
    is_published: post.is_published ? 1 : 0,
    published_at: post.published_at ?? null,
    created_at: post.created_at ?? new Date().toISOString(),
    updated_at: post.updated_at ?? new Date().toISOString(),
  }
  if (row) {
    upd.run(payload)
    updated += 1
  } else {
    ins.run(payload)
    added += 1
  }
}

console.log(`Import complete: ${added} added, ${updated} updated from ${IN_PATH}`)
