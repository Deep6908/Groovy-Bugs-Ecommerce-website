import axios from 'axios';
const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || '', timeout: 20000, headers: { 'Content-Type': 'application/json' } });
let session = { getter: null, userId: null, generation: 0 };
export function setTokenGetter(getter, userId = null) { session = { getter, userId, generation: session.generation + 1 }; }
api.interceptors.request.use(async config => {
  const current = session; config.sessionGeneration = current.generation;
  if (current.getter && config.auth !== false) {
    const token = await current.getter();
    if (current.generation !== session.generation) throw new axios.CanceledError('Account changed');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
api.interceptors.response.use(response => {
  if (response.config.auth !== false && response.config.sessionGeneration !== session.generation) throw new axios.CanceledError('Account changed');
  return response;
});
export const errorMessage = error => error?.response?.data?.message || (error?.code === 'ECONNABORTED' ? 'The response timed out. Retry to recover the same saved request.' : 'Service unavailable. Please retry.');
export const productAPI = {
  getAll: async (params = {}, signal) => (await api.get('/api/products', { params, signal, auth: false })).data,
  getFeatured: async () => (await api.get('/api/products/featured')).data,
  getByCategory: async category => (await api.get(`/api/products/category/${encodeURIComponent(category)}`)).data,
  getById: async (id, signal) => (await api.get(`/api/products/${encodeURIComponent(id)}`, { signal, auth: false })).data,
  getFacets: async (params, signal) => (await api.get('/api/products/facets', { params, signal, auth: false })).data,
  getAllAdmin: async (params = {}, signal) => (await api.get('/api/products/admin/all', { params, signal })).data,
  setAvailability: async (id, inStock) => (await api.patch(`/api/products/${id}/stock`, { inStock })).data,
};
let guestSessionRequest;
export async function getGuestSession() {
  const existing = sessionStorage.getItem('groovy-guest-session');
  if (existing) return existing;
  guestSessionRequest ??= orderAPI.guestSession().then(({ guestToken }) => {
    sessionStorage.setItem('groovy-guest-session', guestToken);
    return guestToken;
  }).finally(() => { guestSessionRequest = undefined; });
  return guestSessionRequest;
}
export const referenceAPI = {
  capabilities: async signal => (await api.get('/api/references', { signal, auth: false })).data,
  upload: async (file, guestToken, signal, onUploadProgress) => (await api.post('/api/references', file, { signal, onUploadProgress, headers: { 'Content-Type': file.type, ...(guestToken ? { 'X-Guest-Token': guestToken } : {}) } })).data,
  get: async (orderId, id) => (await api.get(`/api/references/${orderId}/${id}`, { responseType: 'blob' })).data,
};
export const cartAPI = {
  getCart: async (id, signal) => (await api.get(`/api/cart/${id}`, { signal })).data,
  updateCart: async (id, items, revision) => (await api.put(`/api/cart/${id}`, { items, revision })).data,
};
export const orderAPI = {
  guestSession: async () => (await api.post('/api/orders/guest-session', {}, { auth: false })).data,
  createRequest: async (payload, key, guestToken) => (await api.post('/api/orders', payload, { headers: { 'Idempotency-Key': key, ...(guestToken ? { 'X-Guest-Token': guestToken } : {}) } })).data,
  getById: async (id, requestToken, signal) => (await api.get(`/api/orders/${id}`, { headers: requestToken ? { 'X-Request-Token': requestToken } : {}, signal })).data,
  getByUserId: async (id, params = {}) => (await api.get(`/api/orders/user/${id}`, { params })).data,
  getAll: async (filters = {}, signal) => {
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '' && value != null));
    return (await api.get('/api/orders', { params, signal })).data;
  },
  updateStatus: async (id, status, expectedStatus, note = '') => (await api.put(`/api/orders/${id}/status`, { status, expectedStatus, note })).data,
  retryNotification: async id => (await api.post(`/api/orders/${id}/notification-retry`, {})).data,
};
export const userAPI = {
  sync: async () => (await api.post('/api/users/clerk-sync', {})).data,
  me: async signal => (await api.get('/api/auth/me', { signal })).data,
  completeProfile: async profile => (await api.post('/api/users/profile-details', profile)).data,
};
export default api;
