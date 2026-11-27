import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import * as api from '../api'
import type { BlogPostRecord } from '../types'
import { formatPublicDate } from '../utils/blog'

export default function Blog() {
  const [posts, setPosts] = useState<BlogPostRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api.fetchPublishedBlogPosts()
      .then(setPosts)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load blog posts.'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-gray-900">Blog</h1>
      <p className="mt-2 text-gray-600">Articles, tips, and updates for full-time RVers.</p>

      {loading ? (
        <p className="mt-10 text-gray-500">Loading posts…</p>
      ) : error ? (
        <p className="mt-10 text-red-600">{error}</p>
      ) : posts.length === 0 ? (
        <p className="mt-10 text-gray-500">No posts yet — check back soon.</p>
      ) : (
        <div className="mt-10 space-y-6">
          {posts.map((post) => (
            <article key={post.id} className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
              <p className="text-xs text-gray-500">{formatPublicDate(post.display_date)}</p>
              <h2 className="mt-2 text-xl font-semibold text-gray-900">
                <Link to={`/blog/${post.slug}`} className="hover:text-brand-700">
                  {post.title}
                </Link>
              </h2>
              {post.excerpt && (
                <p className="mt-3 text-gray-600 leading-relaxed">{post.excerpt}</p>
              )}
              <Link
                to={`/blog/${post.slug}`}
                className="inline-block mt-4 text-sm font-medium text-brand-600 hover:text-brand-700"
              >
                Read more →
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
