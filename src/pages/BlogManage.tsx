import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import * as api from '../api'
import type { BlogPostRecord } from '../types'
import { formatPublicDate } from '../utils/blog'

export default function BlogManage() {
  const [posts, setPosts] = useState<BlogPostRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError('')
    try {
      setPosts(await api.fetchAllBlogPosts())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load posts.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function togglePublish(post: BlogPostRecord) {
    setBusyId(post.id)
    try {
      await api.updateBlogPost(post.id, { is_published: !post.is_published })
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed.')
    } finally {
      setBusyId(null)
    }
  }

  async function remove(post: BlogPostRecord) {
    if (!confirm(`Delete "${post.title}"? This cannot be undone.`)) return
    setBusyId(post.id)
    try {
      await api.deleteBlogPost(post.id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Blog Manager</h1>
          <p className="mt-1 text-gray-600">
            Create drafts, preview locally, then publish when ready. Drafts are only visible to you.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/blog"
            className="text-sm font-medium text-gray-700 border border-gray-300 rounded-lg px-4 py-2 hover:bg-gray-50"
          >
            View public blog
          </Link>
          <Link
            to="/blog/new"
            className="text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg px-4 py-2"
          >
            New post
          </Link>
        </div>
      </div>

      {error && (
        <p className="mb-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
      )}

      {loading ? (
        <p className="text-gray-500">Loading…</p>
      ) : posts.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
          <p className="text-gray-500 mb-4">No blog posts yet.</p>
          <Link to="/blog/new" className="text-brand-600 font-medium hover:text-brand-700">
            Write your first post →
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <div key={post.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-semibold text-gray-900">{post.title}</h2>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      post.is_published ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {post.is_published ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    /blog/{post.slug}
                    <span className="mx-2">·</span>
                    Updated {formatPublicDate(post.updated_at.slice(0, 10))}
                  </p>
                  {post.excerpt && (
                    <p className="text-sm text-gray-600 mt-2 line-clamp-2">{post.excerpt}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Link
                    to={`/blog/preview/${post.slug}`}
                    className="text-xs font-medium text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50"
                  >
                    Preview
                  </Link>
                  <Link
                    to={`/blog/edit/${post.id}`}
                    className="text-xs font-medium text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50"
                  >
                    Edit
                  </Link>
                  <button
                    type="button"
                    disabled={busyId === post.id}
                    onClick={() => togglePublish(post)}
                    className="text-xs font-medium text-brand-700 border border-brand-300 rounded-lg px-3 py-1.5 hover:bg-brand-50 disabled:opacity-50"
                  >
                    {post.is_published ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === post.id}
                    onClick={() => remove(post)}
                    className="text-xs font-medium text-red-700 border border-red-300 rounded-lg px-3 py-1.5 hover:bg-red-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
