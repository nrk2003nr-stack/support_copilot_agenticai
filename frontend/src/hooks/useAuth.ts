import { useState, useEffect, useCallback } from 'react'
import { authAPI } from '../api/client'

export function useAuth() {
  const [user, setUser] = useState<any>(null)
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('access_token'))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setUser(null)
      setLoading(false)
      return
    }
    setLoading(true)
    authAPI.me().then(res => {
      setUser(res.data)
      setError(null)
    }).catch(() => {
      localStorage.removeItem('access_token')
      localStorage.removeItem('refresh_token')
      setToken(null)
      setUser(null)
    }).finally(() => setLoading(false))
  }, [token])

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await authAPI.login(email, password)
      localStorage.setItem('access_token', res.data.access_token)
      localStorage.setItem('refresh_token', res.data.refresh_token)
      setToken(res.data.access_token)
      setUser(res.data.user)
      return res.data.user
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Login failed.'
      setError(msg)
      throw new Error(msg)
    } finally {
      setLoading(false)
    }
  }, [])

  const register = useCallback(async (email: string, full_name: string, password: string, role = 'user') => {
    setLoading(true)
    setError(null)
    try {
      const res = await authAPI.register({ email, full_name, password, role })
      localStorage.setItem('access_token', res.data.access_token)
      localStorage.setItem('refresh_token', res.data.refresh_token)
      setToken(res.data.access_token)
      setUser(res.data.user)
      return res.data.user
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Registration failed.'
      setError(msg)
      throw new Error(msg)
    } finally {
      setLoading(false)
    }
  }, [])

  const logout = useCallback(() => {
    authAPI.logout().catch(() => {})
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('ticket_id')
    sessionStorage.clear()
    setToken(null)
    setUser(null)
    setError(null)
  }, [])

  return {
    user, token, loading, error, login, register, logout,
    isAdmin: user?.role === 'admin',
    isAgent: user?.role === 'agent' || user?.role === 'admin',
    isCustomer: user?.role === 'user',
    isAuthenticated: !!user,
  }
}
