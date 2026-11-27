import { useEffect, useState } from 'react'

import { Link } from 'react-router-dom'

import { OpenLoginButton } from '../context/PublicLoginContext'

import { useAuth } from '../context/AuthContext'

import * as api from '../api'

import {

  featuredVideos,

  features,

  infoSections,

  siteInfo,

} from '../content/publicContent'

import type { BlogPostRecord } from '../types'

import { formatPublicDate } from '../utils/blog'



export default function Home() {

  const { user } = useAuth()

  const [latestPosts, setLatestPosts] = useState<BlogPostRecord[]>([])



  useEffect(() => {

    api.fetchPublishedBlogPosts()

      .then((posts) => setLatestPosts(posts.slice(0, 3)))

      .catch(() => setLatestPosts([]))

  }, [])



  return (

    <div>

      {/* Hero */}

      <section className="relative text-white overflow-hidden">

        <img

          src="/rv-banner.png"

          alt=""

          className="absolute inset-0 w-full h-full object-cover object-center"

        />

        <div className="absolute inset-0 bg-gradient-to-r from-brand-900/85 via-brand-900/60 to-brand-900/30" />

        <div className="relative max-w-6xl mx-auto px-4 py-16 sm:py-24">

          <div className="max-w-2xl">

            <p className="text-brand-100 text-sm font-semibold uppercase tracking-wide mb-3">{siteInfo.tagline}</p>

            <h1 className="text-3xl sm:text-4xl font-bold leading-tight drop-shadow-sm">{siteInfo.heroTitle}</h1>

            <p className="mt-4 text-brand-50 text-lg leading-relaxed drop-shadow-sm">{siteInfo.heroSubtitle}</p>

            <div className="mt-8 flex flex-wrap gap-3">

              {user ? (
                <Link
                  to="/"
                  className="inline-flex items-center justify-center bg-white text-brand-700 font-semibold px-6 py-3 rounded-lg hover:bg-brand-50 transition-colors shadow-lg"
                >
                  Go to Dashboard
                </Link>
              ) : (
                <OpenLoginButton
                  mode="register"
                  className="inline-flex items-center justify-center bg-white text-brand-700 font-semibold px-6 py-3 rounded-lg hover:bg-brand-50 transition-colors shadow-lg"
                >
                  Get Started — Free
                </OpenLoginButton>
              )}

              <a

                href="#features"

                className="inline-flex items-center justify-center border border-white/70 text-white font-semibold px-6 py-3 rounded-lg hover:bg-white/10 transition-colors backdrop-blur-sm"

              >

                Learn More

              </a>

            </div>

          </div>

        </div>

      </section>



      {/* Features */}

      <section id="features" className="max-w-6xl mx-auto px-4 py-16 scroll-mt-20">

        <h2 className="text-2xl font-bold text-gray-900 mb-2">Everything you need on the road</h2>

        <p className="text-gray-600 mb-8 max-w-2xl">

          One app for maintenance, travel, finances, and inventory — so you can focus on the journey.

        </p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">

          {features.map((f) => (

            <div key={f.title} className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">

              <span className="text-3xl" aria-hidden>{f.icon}</span>

              <h3 className="mt-3 font-semibold text-gray-900">{f.title}</h3>

              <p className="mt-2 text-sm text-gray-600 leading-relaxed">{f.description}</p>

            </div>

          ))}

        </div>

      </section>



      {/* Videos */}

      <section id="videos" className="bg-white border-y border-gray-200 scroll-mt-20">

        <div className="max-w-6xl mx-auto px-4 py-16">

          <h2 className="text-2xl font-bold text-gray-900 mb-2">Videos</h2>

          <p className="text-gray-600 mb-8">Tutorials, tips, and updates from FullTimeRV Wizard.</p>

          <div className="grid md:grid-cols-2 gap-6">

            {featuredVideos.map((video) => (

              <div key={video.id} className="rounded-xl border border-gray-200 overflow-hidden bg-gray-50">

                {video.youtubeId ? (

                  <div className="aspect-video">

                    <iframe

                      title={video.title}

                      src={`https://www.youtube.com/embed/${video.youtubeId}`}

                      className="w-full h-full"

                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"

                      allowFullScreen

                    />

                  </div>

                ) : (

                  <div className="aspect-video bg-brand-100 flex items-center justify-center">

                    <span className="text-5xl text-brand-300" aria-hidden>▶</span>

                  </div>

                )}

                <div className="p-5">

                  <h3 className="font-semibold text-gray-900">{video.title}</h3>

                  <p className="mt-2 text-sm text-gray-600">{video.description}</p>

                </div>

              </div>

            ))}

          </div>

        </div>

      </section>



      {/* Latest blog */}

      {latestPosts.length > 0 && (

        <section className="max-w-6xl mx-auto px-4 py-16">

          <div className="flex items-center justify-between mb-8">

            <div>

              <h2 className="text-2xl font-bold text-gray-900">From the Blog</h2>

              <p className="text-gray-600 mt-1">Tips, guides, and news for full-time RVers.</p>

            </div>

            <Link to="/blog" className="text-sm font-medium text-brand-600 hover:text-brand-700 shrink-0">

              View all →

            </Link>

          </div>

          <div className="grid md:grid-cols-3 gap-4">

            {latestPosts.map((post) => (

              <Link

                key={post.id}

                to={`/blog/${post.slug}`}

                className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm hover:border-brand-300 hover:shadow-md transition-all group"

              >

                <p className="text-xs text-gray-500">{formatPublicDate(post.display_date)}</p>

                <h3 className="mt-2 font-semibold text-gray-900 group-hover:text-brand-700">{post.title}</h3>

                {post.excerpt && (

                  <p className="mt-2 text-sm text-gray-600 line-clamp-3">{post.excerpt}</p>

                )}

              </Link>

            ))}

          </div>

        </section>

      )}



      {/* Info sections */}

      {infoSections.map((section) => (

        <section key={section.id} id={section.id} className="bg-white border-t border-gray-200 scroll-mt-20">

          <div className="max-w-6xl mx-auto px-4 py-16">

            <h2 className="text-2xl font-bold text-gray-900 mb-4">{section.title}</h2>

            <div className="max-w-3xl space-y-4">

              {section.paragraphs.map((p, i) => (

                <p key={i} className="text-gray-600 leading-relaxed">{p}</p>

              ))}

            </div>

            {user ? (
              <Link
                to="/"
                className="inline-flex mt-8 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-6 py-3 rounded-lg transition-colors"
              >
                Go to Dashboard
              </Link>
            ) : (
              <OpenLoginButton
                mode="register"
                className="inline-flex mt-8 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-6 py-3 rounded-lg transition-colors"
              >
                Create Your Free Account
              </OpenLoginButton>
            )}

          </div>

        </section>

      ))}

    </div>

  )

}


