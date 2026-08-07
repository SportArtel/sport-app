import axios from 'axios'

declare module 'axios' {
  export interface AxiosRequestConfig {
    /**
     * Не уводить на /auth, если обновить токен не удалось.
     *
     * Для обычного экрана переход на вход — правильное поведение. Для отправки видео он
     * означает потерянный подход: страница уходит из-под ног посреди заливки, и со стороны
     * это выглядит как самопроизвольно закрывшаяся вкладка.
     */
    skipAuthRedirect?: boolean
  }
}

export const api = axios.create({
  baseURL: (import.meta.env.VITE_API_URL ?? '') + '/api/v1',
  withCredentials: true,
})

// Access token stored in memory (not localStorage for security)
let accessToken: string | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function getAccessToken(): string | null {
  return accessToken
}

/**
 * Обновляет access-токен заранее, перед долгим запросом.
 *
 * Токен живёт 15 минут, а вкладка с дневником открыта часами. Подпись сервер проверяет по
 * заголовкам — то есть ещё до того, как придёт тело запроса. С протухшим токеном
 * телефон честно отдаёт всё видео до последнего байта, и только потом узнаёт, что его никто
 * не ждал: перехватчик обновляет токен и льёт файл заново, а если обновить не вышло — уводит
 * на страницу входа вместе с несохранённым подходом.
 *
 * Неудача здесь не страшна: запрос уйдёт со старым токеном, а дальше сработает перехватчик.
 */
export async function ensureFreshAccessToken(): Promise<void> {
  try {
    const res = await api.post<{ accessToken: string }>('/auth/token/refresh')
    setAccessToken(res.data.accessToken)
  } catch {
    // Молчим намеренно: это оптимизация, а не проверка входа.
  }
}

// Attach Authorization header if token is set
api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers = config.headers ?? {}
    config.headers['Authorization'] = `Bearer ${accessToken}`
  }
  return config
})

let isRefreshing = false
let failedQueue: Array<{ resolve: (v: unknown) => void; reject: (e: unknown) => void }> = []

function processQueue(error: unknown) {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error)
    else resolve(null)
  })
  failedQueue = []
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config
    const isRefreshRequest = originalRequest.url?.includes('/auth/token/refresh')
    if (error.response?.status === 401 && !originalRequest._retry && !isRefreshRequest) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        }).then(() => api(originalRequest)).catch((e) => Promise.reject(e))
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        const res = await api.post<{ accessToken: string }>('/auth/token/refresh')
        setAccessToken(res.data.accessToken)
        processQueue(null)
        return api(originalRequest)
      } catch (refreshError) {
        processQueue(refreshError)
        setAccessToken(null)
        // Отправка видео просит не уводить её со страницы: пусть лучше покажет ошибку и
        // оставит выбранный файл, чем человек потеряет и подход, и вкладку.
        if (!originalRequest.skipAuthRedirect) window.location.href = '/auth'
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }
    return Promise.reject(error)
  },
)
