export type ServiceDirectorySort = 'name' | 'rating' | 'distance'

export const SERVICE_DIRECTORY_SORT_LABELS: Record<ServiceDirectorySort, string> = {
  name: 'Name (A–Z)',
  rating: 'Rating (high to low)',
  distance: 'Distance (from your location)',
}

type SortableEntry = {
  id?: string
  name: string
  rating: number | null
  distance_miles: number | null
}

export function sortServiceDirectory<T extends SortableEntry>(
  items: T[],
  sort: ServiceDirectorySort,
  computedDistances?: Record<string, number>,
): T[] {
  const sorted = [...items]
  if (sort === 'name') {
    sorted.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    return sorted
  }
  if (sort === 'rating') {
    sorted.sort((a, b) => {
      const ar = a.rating ?? -1
      const br = b.rating ?? -1
      if (br !== ar) return br - ar
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    })
    return sorted
  }
  const resolveDistance = (item: T) => {
    if (item.id && computedDistances?.[item.id] != null) return computedDistances[item.id]
    return item.distance_miles
  }
  sorted.sort((a, b) => {
    const ad = resolveDistance(a)
    const bd = resolveDistance(b)
    if (ad == null && bd == null) return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    if (ad == null) return 1
    if (bd == null) return -1
    if (ad !== bd) return ad - bd
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  })
  return sorted
}

export function loadServiceDirectorySort(tab: string): ServiceDirectorySort {
  const stored = localStorage.getItem(`service-dir-sort-${tab}`)
  if (stored === 'name' || stored === 'rating' || stored === 'distance') return stored
  return 'name'
}

export function saveServiceDirectorySort(tab: string, sort: ServiceDirectorySort) {
  localStorage.setItem(`service-dir-sort-${tab}`, sort)
}
