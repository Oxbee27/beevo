import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  getCurrentUserService,
  loginService,
  googleLoginService,
  logoutService,
} from '../features/authentication/services/auth.service.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const authVersionRef = useRef(0)

  useEffect(() => {
    let active = true
    const restoreVersion = authVersionRef.current

    async function restoreSession() {
      try {
        const currentUser = await getCurrentUserService()

        if (active && authVersionRef.current === restoreVersion) {
          setUser(currentUser)
        }
      } catch {

        if (active && authVersionRef.current === restoreVersion) {
          setUser(null)
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    restoreSession()

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (credentials) => {
    authVersionRef.current += 1
    const authenticatedUser = await loginService(credentials)
    setUser(authenticatedUser)
    return authenticatedUser
  }, [])

  const googleLogin = useCallback(async (credential) => {
    authVersionRef.current += 1
    const authenticatedUser = await googleLoginService(credential)
    setUser(authenticatedUser)
    return authenticatedUser
  }, [])

  const logout = useCallback(async () => {
    authVersionRef.current += 1

    try {
      await logoutService()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      googleLogin,
      logout,
    }),
    [user, isLoading, login, googleLogin, logout],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

// This module also exports the shared authentication hook.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.')
  }

  return context
}
