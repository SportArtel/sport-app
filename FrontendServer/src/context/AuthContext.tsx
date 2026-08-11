import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { api, setAccessToken } from '@/lib/api'
import { setClientLogUser } from '@/lib/clientLog'
import type { UserProfile } from '@/types'

interface AuthContextValue {
  user: UserProfile | null
  loading: boolean
  setUser: (u: UserProfile | null) => void
  refetch: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  setUser: () => {},
  refetch: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)

  // Диагностика с телефона уходит без авторизации, поэтому кто её прислал — знает только
  // клиент. Без этого сбой отправки видно, а спросить у человека, что он видел, не у кого.
  useEffect(() => { setClientLogUser(user?.id ?? null) }, [user?.id])

  const fetchMe = async () => {
    try {
      const res = await api.get<UserProfile>('/me')
      setUser(res.data)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // On app load: try to get a fresh access token via the refresh cookie,
    // then fetch user profile. If refresh fails, user stays null (not logged in).
    const init = async () => {
      try {
        const res = await api.post<{ accessToken: string }>('/auth/token/refresh')
        setAccessToken(res.data.accessToken)
        await fetchMe()
      } catch {
        setUser(null)
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, setUser, refetch: fetchMe }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
