import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { login as apiLogin, register as apiRegister, me as apiMe } from '../api'
import type { User } from '../types'
import { checkSessionExpired, clearActivityTracking, touchActivity } from '../utils/sessionTimeout'

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  async function loadUser() {
    const token = localStorage.getItem('rv_mt_token')
    if (!token) { setLoading(false); return }
    if (checkSessionExpired()) {
      localStorage.removeItem('rv_mt_token')
      clearActivityTracking()
      setLoading(false)
      return
    }
    try {
      const u = await apiMe()
      setUser(u)
      touchActivity()
    } catch {
      localStorage.removeItem('rv_mt_token')
      clearActivityTracking()
    }
    setLoading(false)
  }

  useEffect(() => { loadUser() }, [])

  useEffect(() => {
    if (!user) return

    touchActivity()

    const onActivity = () => touchActivity()
    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))

    const onVisible = () => {
      if (checkSessionExpired()) logout()
      else touchActivity()
    }
    document.addEventListener('visibilitychange', onVisible)

    const interval = setInterval(() => {
      if (checkSessionExpired()) logout()
    }, 60_000)

    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity))
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(interval)
    }
  }, [user])

  async function login(email: string, password: string) {
    const { token, user: u } = await apiLogin(email, password)
    if (!token || !u) throw new Error('Invalid server response — check that /api is proxied to the backend.')
    localStorage.setItem('rv_mt_token', token)
    touchActivity()
    setUser(u)
  }

  async function register(email: string, password: string) {
    const { token, user: u } = await apiRegister(email, password)
    if (!token || !u) throw new Error('Invalid server response — check that /api is proxied to the backend.')
    localStorage.setItem('rv_mt_token', token)
    touchActivity()
    setUser(u)
  }

  function logout() {
    localStorage.removeItem('rv_mt_token')
    clearActivityTracking()
    setUser(null)
  }

  async function refreshUser() {
    try {
      const u = await apiMe()
      setUser(u)
    } catch { /* ignore */ }
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
