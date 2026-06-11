import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

const API_ORIGIN = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const API_BASE_URL = API_ORIGIN.endsWith("/api") ? API_ORIGIN : `${API_ORIGIN}/api`;

const api = axios.create({ baseURL: API_BASE_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) {
    config.headers.set?.("Authorization", `Bearer ${token}`);
    if (!config.headers.set) (config.headers as any).Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem("refresh_token");
  if (!refreshToken) return null;
  try {
    const { data } = await api.post("/auth/refresh", { refresh_token: refreshToken });
    if (data?.access_token) localStorage.setItem("access_token", data.access_token);
    if (data?.refresh_token) localStorage.setItem("refresh_token", data.refresh_token);
    return data?.access_token ?? null;
  } catch {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    sessionStorage.clear();
    return null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (!original || error.response?.status !== 401 || original._retry || original.url?.includes("/auth/refresh")) {
      throw error;
    }
    original._retry = true;
    refreshPromise ??= refreshAccessToken().finally(() => (refreshPromise = null));
    const token = await refreshPromise;
    if (!token) throw error;
    original.headers.set?.("Authorization", `Bearer ${token}`);
    if (!original.headers.set) (original.headers as any).Authorization = `Bearer ${token}`;
    return api(original);
  }
);

export const authAPI = {
  login: (email: string, password: string) => api.post("/auth/login", { email, password }),
  register: (data: { email: string; password: string; full_name: string; role?: string }) => api.post("/auth/register", data),
  refresh: (refreshToken: string) => api.post("/auth/refresh", { refresh_token: refreshToken }),
  me: () => api.get("/auth/me"),
  updateMe: (data: any) => api.patch("/auth/me", data),
  changePassword: (data: any) => api.patch("/auth/me/password", data),
  logout: () => api.post("/auth/logout"),
};

export const ticketsAPI = {
  getAll: () => api.get("/tickets"),
  list: (status?: string, priority?: string, channel?: string) => api.get("/tickets", { params: { status, priority, channel } }),
  getById: (id: string | number) => api.get(`/tickets/${id}`),
  create: (data: any) => api.post("/tickets", data),
  update: (id: string | number, data: any) => api.patch(`/tickets/${id}`, data),
  delete: (id: string | number) => api.delete(`/tickets/${id}`),
  assign: (id: string | number) => api.post(`/tickets/${id}/assign`),
  sendMessage: (id: string | number, payload: any) => api.post(`/tickets/${id}/messages`, payload),
  submitFeedback: (ticketId: string | number, payload: any) => api.post(`/tickets/${ticketId}/csat`, payload),
  messageFeedback: (ticketId: string | number, messageId: string | number, payload: any) => api.post(`/tickets/${ticketId}/messages/${messageId}/feedback`, payload),
  uploadAttachments: (formData: FormData) => api.post("/tickets/attachments", formData, { headers: { "Content-Type": "multipart/form-data" } }),
};

export const chatAPI = {
  message: (message, sessionId, attachments = [], selectedOrderId = null) =>
    api.post('/chat/message', {
      message,
      session_id: sessionId,
      selected_order_id: selectedOrderId,
      attachments,
    }),
  history: (session_id?: string) => api.get("/chat/history", { params: { session_id } }),
  clearHistory: (session_id?: string) => api.delete("/chat/history", { params: { session_id } }),
  memory: () => api.get("/chat/memory"),
  clearMemory: () => api.delete("/chat/memory"),
  // Backward-compatible names used by older components.
  async createAndSend(message: string) {
    return api.post("/chat/message", { message });
  },
  async send(_ticketId: string | number, payload: any) {
    const message = typeof payload === "string" ? payload : payload?.content || "";
    return api.post("/chat/message", { message });
  },
};

export const handoffAPI = {
  escalate: (ticketId: string | number) => api.post(`/handoff/tickets/${ticketId}/escalate`),
  takeover: (ticketId: string | number) => api.post(`/handoff/tickets/${ticketId}/takeover`),
  resumeBot: (ticketId: string | number) => api.post(`/handoff/tickets/${ticketId}/resume-bot`),
};

export const ordersAPI = {
  products: (params?: any) => api.get("/orders/products", { params }),
  mine: () => api.get("/orders/my"),
  get: (id: string | number) => api.get(`/orders/${id}`),
  cart: () => api.get("/orders/cart"),
  addToCart: (product_id: number, quantity = 1) => api.post("/orders/cart/add", { product_id, quantity }),
  updateCart: (cart_item_id: string | number, quantity: number) => api.patch(`/orders/cart/${cart_item_id}`, { quantity }),
  removeCart: (cart_item_id: string | number) => api.delete(`/orders/cart/${cart_item_id}`),
  checkout: (data: any) => api.post("/orders/checkout", data),
};

export const analyticsAPI = {
  getDashboard: () => api.get("/analytics/dashboard"),
  overview: () => api.get("/analytics/overview"),
  byStatus: () => api.get("/analytics/tickets/by-status"),
  byPriority: () => api.get("/analytics/tickets/by-priority"),
  channelMix: () => api.get("/analytics/channels/mix"),
};

export const adminAPI = {
  getUsers: () => api.get("/admin/users"),
  users: () => api.get("/admin/users"),
  createUser: (data: any) => api.post("/admin/users", data),
  updateUser: (id: string | number, data: any) => api.patch(`/admin/users/${id}`, data),
  getDashboard: () => api.get("/admin/dashboard"),
  getConfig: () => api.get("/admin/config"),
};

export const channelsAPI = {
  getAll: () => api.get("/channels/status"),
  status: () => api.get("/channels/status"),
};

export const knowledgeAPI = {
  getAll: () => api.get("/knowledge"),
  list: () => api.get("/knowledge"),
  search: (query: string, n_results = 3) => api.post("/knowledge/search", { query, n_results }),
  create: (data: any) => api.post("/knowledge", data),
  uploadDocuments: (formData: FormData) => api.post("/knowledge/upload", formData, { headers: { "Content-Type": "multipart/form-data" } }),
  update: (id: string | number, data: any) => api.patch(`/knowledge/${id}`, data),
  delete: (id: string | number) => api.delete(`/knowledge/${id}`),
};

export default api;
