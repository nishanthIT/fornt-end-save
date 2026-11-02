import { getSessionToken } from "@/utils/sessionToken";
import axios from "axios";
import { isConfiguredApiUrl } from './apiFetch';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api",
    withCredentials: true, // Ensures cookies (if used) are sent with requests
  });

// Add request interceptor to include the token in headers
api.interceptors.request.use(
  (config) => {
    const token = getSessionToken();


    const url = new URL(config.url?.replace(/^\/(?!\/)/, '') || '', `${config.baseURL?.replace(/\/$/, '')}/`).href;
    if (token && isConfiguredApiUrl(url)) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

export default api;
