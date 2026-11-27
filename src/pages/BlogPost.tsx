import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { OpenLoginButton } from '../context/PublicLoginContext'
import * as api from '../api'
import BlogPostView from '../components/BlogPostView'
import type { BlogPostRecord } from '../types'

export default function BlogPost() {
  const { slug } = useParams<{ slug: string }>()
  const [post, setPost] = useState<BlogPostRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    if (!slug) return
    setLoading(true)
    api.fetchPublishedBlogPost(slug)
      .then(setPost)
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false))
  }, [slug])

  if (!slug || notFound) return <Navigate to="/blog" replace />
  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <p className="text-gray-500">Loading…</p>
      </div>
    )
  }
  if (!post) return <Navigate to="/blog" replace />

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <Link to="/blog" className="text-sm font-medium text-brand-600 hover:text-brand-700">
        ← Back to Blog
      </Link>
      <div className="mt-6">
        <BlogPostView post={post} />
      </div>
      <div className="mt-12 pt-8 border-t border-gray-200">
        <p className="text-gray-600 mb-4">Ready to organize your RV life?</p>
        <OpenLoginButton
          mode="register"
          className="inline-flex bg-brand-600 hover:bg-brand-700 text-white font-semibold px-6 py-3 rounded-lg transition-colors"
        >
          Get Started — Free
        </OpenLoginButton>
      </div>
    </div>
  )
}
