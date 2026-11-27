export const SESSION_TIMEOUT_KEY = 'rv_mt_session_timeout'
export const LAST_ACTIVITY_KEY = 'rv_mt_last_activity'

export type SessionTimeoutHours = 0 | 1 | 6 | 12 | 24

export const SESSION_TIMEOUT_OPTIONS: { value: SessionTimeoutHours; label: string }[] = [
  { value: 1, label: '1 hour' },
  { value: 6, label: '6 hours' },
  { value: 12, label: '12 hours' },
  { value: 24, label: '24 hours' },
  { value: 0, label: 'Never' },
]

const VALID = new Set<number>([0, 1, 6, 12, 24])

export function getSessionTimeoutHours(): SessionTimeoutHours {
  const raw = localStorage.getItem(SESSION_TIMEOUT_KEY)
  const n = raw ? parseInt(raw, 10) : 24
  return VALID.has(n) ? (n as SessionTimeoutHours) : 24
}

export function setSessionTimeoutHours(hours: SessionTimeoutHours) {
  localStorage.setItem(SESSION_TIMEOUT_KEY, String(hours))
  touchActivity()
}

export function touchActivity() {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()))
}

export function checkSessionExpired(): boolean {
  const hours = getSessionTimeoutHours()
  if (hours === 0) return false
  const last = parseInt(localStorage.getItem(LAST_ACTIVITY_KEY) ?? '0', 10)
  if (!last) return false
  return Date.now() - last > hours * 60 * 60 * 1000
}

export function clearActivityTracking() {
  localStorage.removeItem(LAST_ACTIVITY_KEY)
}
