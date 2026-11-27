import Database from 'better-sqlite3'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import 'dotenv/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_PATH = process.env.DB_PATH ?? path.join(__dirname, 'data.sqlite')
const OUT_PATH = path.join(__dirname, 'content', 'blog-export.json')

const db = new Database(DB_PATH)
const posts = db.prepare(
  'SELECT slug, title, excerpt, content, is_published, published_at, created_at, updated_at FROM blog_posts ORDER BY COALESCE(published_at, created_at) DESC',
).all()

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
fs.writeFileSync(OUT_PATH, JSON.stringify(posts, null, 2))
console.log(`Exported ${posts.length} post(s) to ${OUT_PATH}`)
