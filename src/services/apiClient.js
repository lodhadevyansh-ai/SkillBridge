import axios from 'axios'

/**
 * Standardized API base URL resolution.
 * In production (Single-Service Render Deployment), all frontend requests use the relative '/api' endpoint
 * on the exact same domain, eliminating separate origin dependencies and CORS overhead.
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

// Create centralized Axios instance
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,

  headers: {
    'Content-Type': 'application/json',
  },

  timeout: 30000,
})

/**
 * Read active authentication token from localStorage (persistent) or sessionStorage (session-only).
 */
export function getStoredAuthToken() {
  try {
    return localStorage.getItem('skillbridge_token') || sessionStorage.getItem('skillbridge_token') || null
  } catch {
    return null
  }
}

/**
 * Clear authentication tokens and cached user state from both localStorage and sessionStorage.
 */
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

// Request interceptor: attach bearer token from localStorage or sessionStorage
apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredAuthToken()

    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }

    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor: handle 401 unauthorized, token expiration, and session invalidation
apiClient.interceptors.response.use(
  (response) => response,

  (error) => {
    if (error.response?.status === 401) {
      const code = error.response.data?.code
      const requestUrl = error.config?.url || ''
      const isAuthCredentialAttempt =
        requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register')

      if (!isAuthCredentialAttempt || code === 'TOKEN_EXPIRED' || code === 'TOKEN_REVOKED' || code === 'INVALID_TOKEN') {
        clearStoredAuth()
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('skillbridge:unauthorized', { detail: { code } }))
        }
      }
    }

    console.error(
      'API Error:',
      error.response?.status,
      error.config?.url,
      error.response?.data || error.message
    )

    return Promise.reject(error)
  }
)

export default apiClient
