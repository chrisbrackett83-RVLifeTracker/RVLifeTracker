import { createContext, useContext, type ReactNode } from 'react'

type LoginMode = 'login' | 'register'

interface PublicLoginContextValue {
  openLogin: (mode?: LoginMode) => void
  closeLogin: () => void
}

const PublicLoginContext = createContext<PublicLoginContextValue | null>(null)

export function PublicLoginProvider({
  openLogin,
  closeLogin,
  children,
}: PublicLoginContextValue & { children: ReactNode }) {
  return (
    <PublicLoginContext.Provider value={{ openLogin, closeLogin }}>
      {children}
    </PublicLoginContext.Provider>
  )
}

export function usePublicLogin() {
  const ctx = useContext(PublicLoginContext)
  if (!ctx) throw new Error('usePublicLogin must be used within PublicLoginProvider')
  return ctx
}

export function OpenLoginButton({
  mode = 'login',
  className,
  children,
  onOpen,
}: {
  mode?: LoginMode
  className?: string
  children: ReactNode
  onOpen?: () => void
}) {
  const { openLogin } = usePublicLogin()
  return (
    <button
      type="button"
      onClick={() => {
        openLogin(mode)
        onOpen?.()
      }}
      className={className}
    >
      {children}
    </button>
  )
}
