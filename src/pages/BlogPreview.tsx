import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import * as api from '../api'
import BlogPostView from '../components/BlogPostView'
import type { BlogPostRecord } from '../types'

export default function BlogPreview() {
  const { slug } = useParams<{ slug: string }>()
  const [post, setPost] = useState<BlogPostRecord | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!slug) return
    api.fetchBlogPostPreview(slug)
      .then(setPost)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load preview.'))
      .finally(() => setLoading(false))
  }, [slug])

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <Link to="/blog/manage" className="text-sm font-medium text-brand-600 hover:text-brand-700">
          ← Back to Blog Manager
        </Link>
        {post && (
          <Link
            to={`/blog/edit/${post.id}`}
            className="text-sm font-medium text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50"
          >
            Edit post
          </Link>
        )}
      </div>

      {loading ? (
        <p className="text-gray-500">Loading preview…</p>
      ) : error ? (
        <p className="text-red-600">{error}</p>
      ) : post ? (
        <BlogPostView post={post} draft={!post.is_published} />
      ) : null}
    </div>
  )
}
