import axios from 'axios'

/**
 * Standardized API base URL resolution.
 * In production (Single-Service Render Deployment), all frontend requests use relative '/api'.
 * In development, defaults to 'http://localhost:5000/api' or custom VITE_API_URL.
 */
const resolveApiBaseUrl = () => {
  if (import.meta.env.PROD) {
    return '/api'
  }

  const envUrl = import.meta.env.VITE_API_URL
  if (envUrl) {
    const cleaned = envUrl.trim().replace(/\/+$/, '')
    return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`
  }

  return 'http://localhost:5000/api'
}

const API_BASE_URL = resolveApiBaseUrl()

export function getStoredAuthToken() {
  try {
    return localStorage.getItem('skillbridge_token') || sessionStorage.getItem('skillbridge_token') || null
  } catch {
    return null
  }
}

export function updateStoredAuthToken(newToken) {
  try {
    if (localStorage.getItem('skillbridge_token') || localStorage.getItem('skillbridge_user')) {
      localStorage.setItem('skillbridge_token', newToken)
      sessionStorage.removeItem('skillbridge_token')
    } else if (sessionStorage.getItem('skillbridge_token') || sessionStorage.getItem('skillbridge_user')) {
      sessionStorage.setItem('skillbridge_token', newToken)
      localStorage.removeItem('skillbridge_token')
    } else {
      localStorage.setItem('skillbridge_token', newToken)
    }
  } catch {
    // ignore storage errors
  }
}

export function clearStoredAuth() {
  try {
    localStorage.removeItem('skillbridge_token')
    localStorage.removeItem('skillbridge_user')
    sessionStorage.removeItem('skillbridge_token')
    sessionStorage.removeItem('skillbridge_user')
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export function getCsrfCookieToken() {
  if (typeof document === 'undefined' || !document.cookie) return null
  const match = document.cookie.match(/(?:^|;\s*)skillbridge_csrf=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

// Create centralized Axios instance
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
})

// Separate clean instance for refresh requests to avoid recursive interceptor loops
export const refreshClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
})

// Request interceptor: attach bearer token, CSRF header for mutations, and preserve multipart boundaries
apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredAuthToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }

    const method = (config.method || 'get').toUpperCase()
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const csrfToken = getCsrfCookieToken()
      if (csrfToken) {
        config.headers['X-CSRF-Token'] = csrfToken
      }
    }

    // Do not force application/json when uploading FormData so browser sets multipart boundary
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      delete config.headers['Content-Type']
    }

    return config
  },
  (error) => Promise.reject(error)
)

// Concurrent 401 refresh coordination state
let isRefreshing = false
let refreshSubscribers = []

function subscribeTokenRefresh(resolve, reject) {
  refreshSubscribers.push({ resolve, reject })
}

function resolveRefreshSubscribers(newToken) {
  refreshSubscribers.forEach(({ resolve }) => resolve(newToken))
  refreshSubscribers = []
}

function rejectRefreshSubscribers(error) {
  refreshSubscribers.forEach(({ reject }) => reject(error))
  refreshSubscribers = []
}

function notifyUnauthorized(code) {
  clearStoredAuth()
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('skillbridge:unauthorized', { detail: { code } }))
  }
}

// Response interceptor: silent access-token refresh with concurrent request coordination
apiClient.interceptors.response.use(
  (response) => response,

  async (error) => {
    const originalRequest = error.config
    const status = error.response?.status
    const code = error.response?.data?.code
    const requestUrl = originalRequest?.url || ''

    const isExcludedAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/refresh') ||
      requestUrl.includes('/auth/logout') ||
      requestUrl.includes('/auth/forgot-password') ||
      requestUrl.includes('/auth/reset-password')

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isExcludedAuthEndpoint &&
      code !== 'TOKEN_REVOKED'
    ) {
      if (isRefreshing) {
        // Queue concurrent 401 requests to wait for the single in-flight refresh
        return new Promise((resolve, reject) => {
          subscribeTokenRefresh(
            (newToken) => {
              originalRequest._retry = true
              originalRequest.headers = originalRequest.headers || {}
              originalRequest.headers.Authorization = `Bearer ${newToken}`
              resolve(apiClient(originalRequest))
            },
            (refreshErr) => reject(refreshErr)
          )
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        const csrfToken = getCsrfCookieToken()
        const headers = csrfToken ? { 'X-CSRF-Token': csrfToken } : {}
        const refreshResponse = await refreshClient.post('/auth/refresh', {}, { headers })
        const newToken = refreshResponse.data?.token

        if (!newToken) {
          throw new Error('Refresh response did not contain a new access token.')
        }

        updateStoredAuthToken(newToken)
        resolveRefreshSubscribers(newToken)

        originalRequest.headers = originalRequest.headers || {}
        originalRequest.headers.Authorization = `Bearer ${newToken}`
        return apiClient(originalRequest)
      } catch (refreshError) {
        rejectRefreshSubscribers(refreshError)
        notifyUnauthorized(refreshError.response?.data?.code || code || 'SESSION_EXPIRED')
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    if (status === 401 && (!isExcludedAuthEndpoint || code === 'TOKEN_EXPIRED' || code === 'TOKEN_REVOKED' || code === 'INVALID_TOKEN')) {
      notifyUnauthorized(code)
    }

    console.error(
      'API Error:',
      status,
      requestUrl,
      error.response?.data || error.message
    )

    return Promise.reject(error)
  }
)

export default apiClient
