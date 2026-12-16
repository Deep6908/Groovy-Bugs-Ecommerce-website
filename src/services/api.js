import axios from 'axios';
import { ClerkOfflineError } from '@clerk/react/errors';
import { adminProductAvailability } from './catalogDisplay';
const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || '', timeout: 20000, headers: { 'Content-Type': 'application/json' } });
let session = { getter: null, userId: null, generation: 0 };
export function setTokenGetter(getter, userId = null) { session = { getter, userId, generation: session.generation + 1 }; }
api.interceptors.request.use(async config => {
  const current = session; config.sessionGeneration = current.generation;
  if (config.expectedUser !== undefined && current.userId !== config.expectedUser) throw new axios.CanceledError('Account changed');
  if (!config.publicCall) {
    let token;
    try { token = await current.getter?.(); } catch (error) {
      if (current.generation !== session.generation) throw new axios.CanceledError('Account changed');
      if (ClerkOfflineError.is(error)) throw new axios.AxiosError('You’re offline. Reconnect and try again.', 'SESSION_OFFLINE');
    }
    if (current.generation !== session.generation) throw new axios.CanceledError('Account changed');
    if (!token) throw new axios.AxiosError('Sign in again to continue with your account.', 'SESSION_REQUIRED');
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
api.interceptors.response.use(response => {
  if ((!response.config.publicCall || response.config.expectedUser !== undefined) && response.config.sessionGeneration !== session.generation) throw new axios.CanceledError('Account changed');
  return response;
});
export const sessionFailed = error => error?.code === 'SESSION_REQUIRED' || error?.response?.status === 401;
export const errorMessage = error => error?.response?.data?.message || (['SESSION_REQUIRED', 'SESSION_OFFLINE'].includes(error?.code) ? error.message : error?.code === 'ECONNABORTED' ? 'The response timed out. Please retry.' : 'Service unavailable. Please retry.');

async function filterLegacyAdminProducts(load, { search, category, availability, page = 1, limit = 20 }) {
  const phrase = search?.trim().toLowerCase();
  const start = (page - 1) * limit;
  const products = [];
  const seen = new Set();
  let totalProducts = 0;
  let totalPages = 1;
  for (let sourcePage = 1; sourcePage <= totalPages; sourcePage++) {
    const catalog = await load({ page: sourcePage, limit: 100 });
    if (!Number.isSafeInteger(catalog.pagination?.totalPages) || catalog.pagination.currentPage !== sourcePage) throw new Error('Invalid catalog pagination');
    totalPages = catalog.pagination.totalPages;
    for (const product of catalog.products) {
      if (seen.has(product._id)) continue;
      seen.add(product._id);
      if (category && product.category !== category) continue;
      if (availability && adminProductAvailability(product) !== availability) continue;
      if (phrase && ![product.name, product.designName, product.catalogKey, product.seo?.slug]
        .some(value => value?.toLowerCase().includes(phrase))) continue;
      if (totalProducts >= start && products.length < limit) products.push(product);
      totalProducts++;
    }
  }
  return { products, pagination: { currentPage: page, totalPages: Math.ceil(totalProducts / limit), totalProducts } };
}

export const productAPI = {
  getAll: async (params = {}, signal) => (await api.get('/api/products', { params, signal, publicCall: true })).data,
  getFeatured: async () => (await api.get('/api/products/featured', { publicCall: true })).data,
  getByCategory: async category => (await api.get(`/api/products/category/${encodeURIComponent(category)}`, { publicCall: true })).data,
  getById: async (id, signal) => (await api.get(`/api/products/${encodeURIComponent(id)}`, { signal, publicCall: true })).data,
  getFacets: async (params, signal) => (await api.get('/api/products/facets', { params, signal, publicCall: true })).data,
  getAllAdmin: async (filters = {}, signal) => {
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '' && value != null));
    const { userId, generation } = session;
    const load = async query => {
      if (session.generation !== generation) throw new axios.CanceledError('Account changed');
      return (await api.get('/api/products/admin/all', { params: query, signal, expectedUser: userId })).data;
    };
    try { return await load(params); }
    catch (error) {
      const rejectedFilters = (params.search || params.category || params.availability)
        && error.response?.status === 400 && error.response.data?.message === 'Unsupported field';
      if (!rejectedFilters) throw error;
      return filterLegacyAdminProducts(load, params);
    }
  },
  setAvailability: async (id, inStock) => (await api.patch(`/api/products/${id}/stock`, { inStock })).data,
};
let guestSessionRequest;
export async function getGuestSession() {
  const load = async () => {
    const key = 'groovy-guest-session';
    // Preserve an existing tab's upload and request-retry scope during the upgrade.
    const persisted = localStorage.getItem(key);
    const token = sessionStorage.getItem(key) || persisted || (await orderAPI.guestSession()).guestToken;
    if (!persisted) localStorage.setItem(key, token);
    return token;
  };
  guestSessionRequest ??= (navigator.locks?.request('groovy-guest-session', load) ?? load())
    .finally(() => { guestSessionRequest = undefined; });
  return guestSessionRequest;
}
export const referenceAPI = {
  capabilities: async signal => (await api.get('/api/references', { signal, publicCall: true })).data,
  upload: async (file, guestToken, expectedUser, signal, onUploadProgress) => (await api.post('/api/references', file, { signal, onUploadProgress, publicCall: !expectedUser, expectedUser, headers: { 'Content-Type': file.type, ...(guestToken ? { 'X-Guest-Token': guestToken } : {}) } })).data,
  get: async (orderId, id) => (await api.get(`/api/references/${orderId}/${id}`, { responseType: 'blob' })).data,
};
export const cartAPI = {
  getCart: async (id, signal) => (await api.get(`/api/cart/${id}`, { signal, expectedUser: id })).data,
  updateCart: async (id, items, revision) => (await api.put(`/api/cart/${id}`, { items, revision }, { expectedUser: id })).data,
  mergeGuest: async (id, { items, mergeKey, guestToken }, signal) => (await api.post(`/api/cart/${id}/guest-merge`, { items, mergeKey }, {
    signal, expectedUser: id, headers: guestToken ? { 'X-Guest-Token': guestToken } : {},
  })).data,
};
export const orderAPI = {
  guestSession: async () => (await api.post('/api/orders/guest-session', {}, { publicCall: true })).data,
  createRequest: async (payload, key, guestToken, expectedUser) => (await api.post('/api/orders', payload, {
    publicCall: !expectedUser, expectedUser, headers: { 'Idempotency-Key': key, ...(guestToken ? { 'X-Guest-Token': guestToken } : {}) },
  })).data,
  getById: async (id, requestToken, signal) => (await api.get(`/api/orders/${id}`, {
    publicCall: !!requestToken, expectedUser: requestToken ? null : undefined, headers: requestToken ? { 'X-Request-Token': requestToken } : {}, signal,
  })).data,
  claim: async (id, requestToken, expectedUser) => (await api.post(`/api/orders/${id}/claim`, {}, { expectedUser, headers: { 'X-Request-Token': requestToken } })).data,
  issueClaimCode: async (id, expectedUser) => (await api.post(`/api/orders/${id}/claim-code`, {}, { expectedUser })).data,
  getByUserId: async (id, params = {}) => (await api.get(`/api/orders/user/${id}`, { params, expectedUser: id })).data,
  getAll: async (filters = {}, signal) => {
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '' && value != null));
    return (await api.get('/api/orders', { params, signal })).data;
  },
  updateStatus: async (id, status, expectedStatus, note = '') => (await api.put(`/api/orders/${id}/status`, { status, expectedStatus, note })).data,
  retryNotification: async id => (await api.post(`/api/orders/${id}/notification-retry`, {})).data,
};
export const userAPI = {
  sync: async id => (await api.post('/api/users/clerk-sync', {}, { expectedUser: id })).data,
  me: async signal => (await api.get('/api/auth/me', { signal })).data,
  completeProfile: async profile => (await api.post('/api/users/profile-details', profile)).data,
};
export default api;
