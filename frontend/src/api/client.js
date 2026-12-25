import axios from 'axios';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api'
).replace(/\/+$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('splitwise_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('splitwise_token');
      localStorage.removeItem('splitwise_user');
    }
    return Promise.reject(error);
  }
);

export const extractErrorMessage = (err) => {
  const data = err?.response?.data;
  if (data?.fieldErrors) {
    return Object.entries(data.fieldErrors)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ');
  }
  return data?.message || err?.message || 'Something went wrong';
};

export const authApi = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
};

export const userApi = {
  getAll: () => api.get('/users').then((r) => r.data),
};

export const groupApi = {
  getAll: () => api.get('/groups').then((r) => r.data),
  getById: (groupId) => api.get(`/groups/${groupId}`).then((r) => r.data),
  create: (payload) => api.post('/groups', payload).then((r) => r.data),
  addMember: (groupId, userId) =>
    api.post(`/groups/${groupId}/members`, { userId }).then((r) => r.data),
  joinByInviteCode: (inviteCode) =>
    api.post(`/groups/join/${encodeURIComponent(inviteCode)}`).then((r) => r.data),
  regenerateInviteCode: (groupId) =>
    api.post(`/groups/${groupId}/invite-code/regenerate`).then((r) => r.data),
  rename: (groupId, name) =>
    api.patch(`/groups/${groupId}`, { name }).then((r) => r.data),
  removeMember: (groupId, userId) =>
    api.delete(`/groups/${groupId}/members/${userId}`).then((r) => r.data),
  delete: (groupId) => api.delete(`/groups/${groupId}`),
};

export const expenseApi = {
  getByGroup: (groupId) => api.get(`/expenses/group/${groupId}`).then((r) => r.data),
  create: (payload) => api.post('/expenses', payload).then((r) => r.data),
  update: (expenseId, payload) =>
    api.put(`/expenses/${expenseId}`, payload).then((r) => r.data),
  delete: (expenseId) => api.delete(`/expenses/${expenseId}`),
};

export const settlementApi = {
  getBalances: (groupId) =>
    api.get(`/settlements/group/${groupId}/balances`).then((r) => r.data),
  getByGroup: (groupId) =>
    api.get(`/settlements/group/${groupId}`).then((r) => r.data),
  create: (payload) => api.post('/settlements', payload).then((r) => r.data),
  markPaid: (settlementId, payload) =>
    api.patch(`/settlements/${settlementId}/pay`, payload).then((r) => r.data),
  confirm: (settlementId) =>
    api.patch(`/settlements/${settlementId}/confirm`).then((r) => r.data),
  dispute: (settlementId, reason) =>
    api.patch(`/settlements/${settlementId}/dispute`, { reason }).then((r) => r.data),
  delete: (settlementId) => api.delete(`/settlements/${settlementId}`),
};

export const receiptApi = {
  upload: (file, uploadedByUserId) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('uploadedByUserId', String(uploadedByUserId));
    return api.post('/receipts/upload', formData).then((r) => r.data);
  },
  reprocessOcr: (receiptId) =>
    api.post(`/receipts/${receiptId}/ocr`).then((r) => r.data),
  updateMetadata: (receiptId, payload) =>
    api.patch(`/receipts/${receiptId}`, payload).then((r) => r.data),
  delete: (receiptId) => api.delete(`/receipts/${receiptId}`),
  getByUser: (userId) =>
    api.get(`/receipts/user/${userId}`).then((r) => r.data),
  fetchFileBlobUrl: async (receiptId) => {
    const res = await api.get(`/receipts/${receiptId}/file`, { responseType: 'blob' });
    return URL.createObjectURL(res.data);
  },
};

export const notificationApi = {
  getAll: () => api.get('/notifications').then((r) => r.data),
  markAsRead: (notificationId) =>
    api.patch(`/notifications/${notificationId}/read`).then((r) => r.data),
  markAllRead: () => api.patch('/notifications/read-all').then((r) => r.data),
  delete: (notificationId) => api.delete(`/notifications/${notificationId}`),
  sendReminder: (payload) => api.post('/notifications/remind', payload).then((r) => r.data),
};

export default api;