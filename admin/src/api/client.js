import axios from "axios";

const TOKEN_KEY = "erpToken";

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token) => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* storage unavailable */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

// All ERP endpoints live under /api/erp on the backend.
const api = axios.create({
  baseURL: import.meta.env.VITE_ERP_API_URL || "/api/erp",
  timeout: 20000,
});

// Attach the login token to every request.
api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the server says "not logged in", tell the app to log out.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error?.config?.url || "";
    if (error?.response?.status === 401 && !url.includes("/auth/login")) {
      tokenStore.clear();
      window.dispatchEvent(new Event("erp:unauthorized"));
    }
    if (error?.response?.status === 403 && error.response.data?.code === "2FA_SETUP_REQUIRED") {
      window.dispatchEvent(new Event("erp:2fa-setup"));
    }
    return Promise.reject(error);
  }
);

// Turns any API error into a readable sentence for the UI.
export function getErrorMessage(error, fallback = "Something went wrong") {
  if (error?.code === "ECONNABORTED") return "The server took too long to respond. Try again.";
  if (!error?.response) return "Cannot reach the server. Is the backend running?";
  return error.response.data?.message || fallback;
}

export default api;
