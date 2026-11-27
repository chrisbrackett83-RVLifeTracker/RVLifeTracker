/** Edit this file to update the public homepage and videos. Blog posts are managed via Blog Manager (/blog/manage). */

export interface SiteFeature {
  icon: string
  title: string
  description: string
}

export interface InfoSection {
  id: string
  title: string
  paragraphs: string[]
}

export interface FeaturedVideo {
  id: string
  title: string
  /** YouTube video ID (the part after v= in the URL). Leave empty for a placeholder card. */
  youtubeId?: string
  description: string
}

export const siteInfo = {
  name: 'FullTimeRV Wizard',
  tagline: 'Your complete full-time RV life companion',
  heroTitle: 'Manage your RV life in one place',
  heroSubtitle:
    'Track maintenance, campgrounds, budgets, inventory, and more — built for full-time RVers who want less paperwork and more road time.',
}

export const features: SiteFeature[] = [
  {
    icon: '🔧',
    title: 'Maintenance & Tasks',
    description: 'Schedule service, log completions, and never miss an oil change or filter swap.',
  },
  {
    icon: '🏕️',
    title: 'Life on the Road',
    description: 'Log campgrounds, mileage, utilities, and keep your service directory handy.',
  },
  {
    icon: '💰',
    title: 'Budget & Expenses',
    description: 'Track income, spending, and maintenance costs so you always know where you stand.',
  },
  {
    icon: '📦',
    title: 'Parts & Inventory',
    description: 'Catalog parts, track on-hand stock, and know what to order before you run out.',
  },
]

export const infoSections: InfoSection[] = [
  {
    id: 'about',
    title: 'Built for full-time RVers',
    paragraphs: [
      'FullTimeRV Wizard brings together the tools you need to maintain your rig, manage your finances, and document life on the road — without juggling spreadsheets and paper folders.',
      'Create a free account to get started, then walk through the setup wizard to configure your RV profile, appliances, and maintenance schedule.',
    ],
  },
]

export const featuredVideos: FeaturedVideo[] = [
  {
    id: 'intro',
    title: 'Introduction to FullTimeRV Wizard',
    youtubeId: '',
    description: 'A quick overview of the app and how to get started. Add your YouTube video ID in publicContent.ts when ready.',
  },
]
