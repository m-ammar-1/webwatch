import axios from 'axios';

/**
 * Shared Axios instance configured for the NestJS backend.
 * withCredentials: true ensures the HttpOnly JWT cookie is automatically
 * sent on every authenticated API request.
 */
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

/**
 * Extracts a clean, user-readable error message from NestJS validation
 * or HTTP exception payloads.
 */
export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const data = error?.response?.data;
  if (!data) {
    if (error?.code === 'ERR_NETWORK') {
      return 'Cannot reach the WebWatch backend server. Make sure it is running on port 3000.';
    }
    return error?.message || fallback;
  }
  if (Array.isArray(data.message)) {
    return data.message.join('. ');
  }
  if (typeof data.message === 'string' && data.message.trim()) {
    return data.message;
  }
  return fallback;
}

export default api;
