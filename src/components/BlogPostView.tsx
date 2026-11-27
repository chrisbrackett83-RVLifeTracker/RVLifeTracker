import Markdown from 'react-markdown'
import type { BlogPostRecord } from '../types'
import { estimateReadMinutes, formatPublicDate } from '../utils/blog'

const markdownComponents = {
  img: ({ src, alt }: { src?: string; alt?: string }) => (
    <img
      src={src}
      alt={alt ?? ''}
      className="my-6 w-full rounded-xl border border-gray-200 shadow-sm"
      loading="lazy"
    />
  ),
}

export default function BlogPostView({
  post,
  draft = false,
}: {
  post: BlogPostRecord
  draft?: boolean
}) {
  const readMin = estimateReadMinutes(post.content)

  return (
    <article>
      {draft && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Draft preview</strong> — this post is not visible to the public until you publish it.
        </div>
      )}
      <p className="text-sm text-gray-500">
        {formatPublicDate(post.display_date)}
        <span className="mx-2">·</span>
        {readMin} min read
      </p>
      <h1 className="mt-2 text-3xl font-bold text-gray-900">{post.title}</h1>
      {post.excerpt && (
        <p className="mt-4 text-lg text-gray-600 leading-relaxed">{post.excerpt}</p>
      )}
      <div className="mt-8 space-y-4 text-gray-700 leading-relaxed text-lg [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h2]:mt-8 [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:text-gray-900 [&_h3]:mt-6 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_a]:text-brand-600 [&_a]:underline [&_strong]:font-semibold [&_code]:text-sm [&_code]:bg-gray-100 [&_code]:px-1 [&_code]:rounded">
        <Markdown components={markdownComponents}>{post.content}</Markdown>
      </div>
    </article>
  )
}
