export type LatLng = { lat: number; lng: number }

export type LocationParts = {
  address?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
}

export type LocationInput = {
  query: string
  parts?: LocationParts
}

export type ComputeDistancesResult = {
  distances: Record<string, number>
  serviceUnavailable: boolean
  unmatched: number
}

const GEO_CACHE_KEY = 'rv-service-geocode-cache'

function trimPart(value?: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed || null
}

export function haversineMiles(a: LatLng, b: LatLng): number {
  const R = 3958.8
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

export function formatDistanceMiles(mi: number): string {
  if (mi < 0.1) return '< 0.1 mi away'
  if (mi < 10) return `${mi.toFixed(1)} mi away`
  return `${Math.round(mi)} mi away`
}

export function buildLocationQuery(parts: LocationParts): string | null {
  const address = trimPart(parts.address)
  const city = trimPart(parts.city)
  const state = trimPart(parts.state)
  const zip = trimPart(parts.zip)
  const hasZip = zip != null && /^\d{5}(-\d{4})?$/.test(zip)
  const hasCityState = city != null && state != null

  if (!hasCityState && !hasZip && !address) return null

  const segments = [address, city, state, zip].filter(Boolean)
  let query = segments.join(', ')
  if (!/,\s*(USA|United States)\b/i.test(query)) query += ', USA'
  return query
}

export function googleMapsDirectionsUrl(
  parts: LocationParts & { service_area?: string | null },
): string | null {
  const query =
    buildLocationQuery(parts) ??
    (parts.service_area?.trim() ? `${parts.service_area.trim()}, USA` : null)
  if (!query) return null
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`
}

function loadCache(): Record<string, LatLng> {
  try {
    return JSON.parse(sessionStorage.getItem(GEO_CACHE_KEY) || '{}') as Record<string, LatLng>
  } catch {
    return {}
  }
}

function saveCache(cache: Record<string, LatLng>) {
  sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache))
}

function isValidCoords(data: unknown): data is LatLng {
  if (!data || typeof data !== 'object') return false
  const { lat, lng } = data as LatLng
  return Number.isFinite(lat) && Number.isFinite(lng)
}

export async function geocodeAddress(
  query: string,
  parts?: LocationParts,
): Promise<{ coords: LatLng | null; serviceUnavailable: boolean }> {
  const cache = loadCache()
  if (cache[query]) return { coords: cache[query], serviceUnavailable: false }

  const params = new URLSearchParams({ q: query })
  const address = trimPart(parts?.address)
  const city = trimPart(parts?.city)
  const state = trimPart(parts?.state)
  const zip = trimPart(parts?.zip)
  if (address) params.set('address', address)
  if (city) params.set('city', city)
  if (state) params.set('state', state)
  if (zip) params.set('zip', zip)

  const token = localStorage.getItem('rv_mt_token')
  const res = await fetch(`/api/geocode?${params}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (res.status === 401) return { coords: null, serviceUnavailable: false }
  if (!res.ok) return { coords: null, serviceUnavailable: true }

  const data = await res.json()
  if (!isValidCoords(data)) return { coords: null, serviceUnavailable: false }

  cache[query] = data
  saveCache(cache)
  return { coords: data, serviceUnavailable: false }
}

export function getUserLocation(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Your browser does not support location services.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Allow location access in your browser to sort by distance.'
            : err.message || 'Could not determine your location.'
        reject(new Error(msg))
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
    )
  })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function computeDistancesForItems<T extends { id: string }>(
  items: T[],
  getLocation: (item: T) => LocationInput | null,
  userLoc: LatLng,
  onProgress?: (done: number, total: number) => void,
): Promise<ComputeDistancesResult> {
  const distances: Record<string, number> = {}
  const cache = loadCache()
  const toGeocode: { id: string; query: string; parts?: LocationParts }[] = []
  let serviceUnavailable = false
  let unmatched = 0

  for (const item of items) {
    const location = getLocation(item)
    if (!location) continue
    if (cache[location.query]) {
      distances[item.id] = haversineMiles(userLoc, cache[location.query])
      continue
    }
    toGeocode.push({ id: item.id, query: location.query, parts: location.parts })
  }

  onProgress?.(items.length - toGeocode.length, items.length)

  for (let i = 0; i < toGeocode.length; i++) {
    const { id, query, parts } = toGeocode[i]
    if (i > 0) await sleep(1100)
    const { coords, serviceUnavailable: failed } = await geocodeAddress(query, parts)
    if (failed) serviceUnavailable = true
    if (coords) distances[id] = haversineMiles(userLoc, coords)
    else unmatched += 1
    onProgress?.(items.length - toGeocode.length + i + 1, items.length)
  }

  return { distances, serviceUnavailable, unmatched }
}
