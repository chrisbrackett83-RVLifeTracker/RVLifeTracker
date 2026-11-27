import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import * as api from '../api'
import BlogPostView from '../components/BlogPostView'
import type { BlogPostRecord } from '../types'
import { slugifyTitle } from '../utils/blog'

type Tab = 'edit' | 'preview'

export default function BlogEditor() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isEdit = Boolean(id)

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [excerpt, setExcerpt] = useState('')
  const [content, setContent] = useState('')
  const [isPublished, setIsPublished] = useState(false)
  const [slugTouched, setSlugTouched] = useState(false)
  const [tab, setTab] = useState<Tab>('edit')
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    setLoading(true)
    api.fetchAllBlogPosts()
      .then((posts) => {
        const post = posts.find((p) => p.id === id)
        if (!post) throw new Error('Post not found')
        setTitle(post.title)
        setSlug(post.slug)
        setExcerpt(post.excerpt ?? '')
        setContent(post.content)
        setIsPublished(post.is_published)
        setSlugTouched(true)
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load post.'))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (!slugTouched && title) setSlug(slugifyTitle(title))
  }, [title, slugTouched])

  const previewPost = useMemo<BlogPostRecord>(() => ({
    id: id ?? 'preview',
    slug: slug || 'preview',
    title: title || 'Untitled post',
    excerpt: excerpt || null,
    content: content || '_Nothing to preview yet._',
    is_published: isPublished,
    published_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    author_user_id: null,
    display_date: new Date().toISOString().slice(0, 10),
  }), [id, slug, title, excerpt, content, isPublished])

  async function insertImage(file: File) {
    setUploading(true)
    setError('')
    try {
      const { url } = await api.uploadBlogImage(file)
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
      const markdown = `\n\n![${alt}](${url})\n\n`
      setContent((prev) => prev + markdown)
      setTab('preview')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Image upload failed.')
    } finally {
      setUploading(false)
    }
  }

  async function save(publish?: boolean) {
    if (!title.trim() || !content.trim()) {
      setError('Title and content are required.')
      return
    }
    setSaving(true)
    setError('')
    const publishNow = publish ?? isPublished
    try {
      const payload = {
        title: title.trim(),
        slug: slug.trim() || slugifyTitle(title),
        excerpt: excerpt.trim() || undefined,
        content: content.trim(),
        is_published: publishNow,
      }
      if (isEdit && id) {
        const saved = await api.updateBlogPost(id, payload)
        if (publishNow) {
          navigate(`/blog/preview/${saved.slug}`)
        } else {
          navigate('/blog/manage')
        }
      } else {
        const saved = await api.createBlogPost(payload)
        navigate(publishNow ? `/blog/${saved.slug}` : `/blog/preview/${saved.slug}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="max-w-5xl mx-auto px-4 py-8"><p className="text-gray-500">Loading…</p></div>
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <Link to="/blog/manage" className="text-sm font-medium text-brand-600 hover:text-brand-700">
          ← Back to Blog Manager
        </Link>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('edit')}
            className={`text-sm font-medium px-3 py-1.5 rounded-lg border ${
              tab === 'edit' ? 'bg-brand-600 text-white border-brand-600' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
            }`}
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setTab('preview')}
            className={`text-sm font-medium px-3 py-1.5 rounded-lg border ${
              tab === 'preview' ? 'bg-brand-600 text-white border-brand-600' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
            }`}
          >
            Preview
          </button>
        </div>
      </div>

      <h1 className="text-2xl font-bold text-gray-900 mb-6">
        {isEdit ? 'Edit blog post' : 'New blog post'}
      </h1>

      {error && (
        <p className="mb-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
      )}

      {tab === 'preview' ? (
        <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
          <BlogPostView post={previewPost} draft={!isPublished} />
        </div>
      ) : (
        <div className="space-y-4 bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">URL slug</span>
            <input
              value={slug}
              onChange={(e) => { setSlug(e.target.value); setSlugTouched(true) }}
              className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Excerpt</span>
            <textarea
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              rows={2}
              className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Content (Markdown)</span>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={18}
              className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 border border-brand-300 rounded-lg px-3 py-2 hover:bg-brand-50 cursor-pointer">
              {uploading ? 'Uploading…' : 'Insert image'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void insertImage(file)
                  e.target.value = ''
                }}
              />
            </label>
            <span className="text-xs text-gray-500">Images are stored on the server and inserted as Markdown.</span>
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
            />
            Publish immediately (visible on public blog)
          </label>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => save(false)}
          className="text-sm font-medium text-gray-700 border border-gray-300 rounded-lg px-4 py-2 hover:bg-gray-50 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save draft'}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => save(true)}
          className="text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg px-4 py-2 disabled:opacity-50"
        >
          {saving ? 'Saving…' : isPublished ? 'Save & publish' : 'Save & publish now'}
        </button>
      </div>
    </div>
  )
}
