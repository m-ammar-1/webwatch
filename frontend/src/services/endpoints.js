import api from './api';

export const authService = {
  async register(payload) {
    const { data } = await api.post('/auth/register', payload);
    return data;
  },
  async verifyEmail(payload) {
    const { data } = await api.post('/auth/verify-email', payload);
    return data;
  },
  async resendOtp(payload) {
    const { data } = await api.post('/auth/resend-otp', payload);
    return data;
  },
  async forgotPassword(payload) {
    const { data } = await api.post('/auth/forgot-password', payload);
    return data;
  },
  async resetPassword(payload) {
    const { data } = await api.post('/auth/reset-password', payload);
    return data;
  },
  async updateNotifications(emailNotificationsEnabled) {
    const { data } = await api.patch('/auth/notifications', { emailNotificationsEnabled });
    return data;
  },
  async login(payload) {
    const { data } = await api.post('/auth/login', payload);
    return data;
  },
  async logout() {
    const { data } = await api.post('/auth/logout');
    return data;
  },
  async getProfile() {
    const { data } = await api.get('/auth/profile');
    return data;
  },
};

export const targetsService = {
  async getAll() {
    const { data } = await api.get('/targets');
    return data;
  },
  async getById(id) {
    const { data } = await api.get(`/targets/${id}`);
    return data;
  },
  async create(payload) {
    const { data } = await api.post('/targets', payload);
    return data;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/targets/${id}`, payload);
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/targets/${id}`);
    return data;
  },
  async toggleActive(id) {
    const { data } = await api.patch(`/targets/${id}/toggle`);
    return data;
  },
};

export const monitoringService = {
  async checkNow(targetId) {
    const { data } = await api.post(`/targets/${targetId}/check`);
    return data;
  },
  async getChecks(targetId, params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null),
    );
    const { data } = await api.get(`/targets/${targetId}/checks`, { params: cleanParams });
    return data;
  },
  async getUptime(targetId, period = '24h') {
    const { data } = await api.get(`/targets/${targetId}/uptime`, { params: { period } });
    return data;
  },
  async getResponseTimes(targetId, period = '24h') {
    const { data } = await api.get(`/targets/${targetId}/response-times`, { params: { period } });
    return data;
  },
};

export const incidentsService = {
  async getAll(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null),
    );
    const { data } = await api.get('/incidents', { params: cleanParams });
    return data;
  },
  async getByTarget(targetId, params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null),
    );
    const { data } = await api.get(`/targets/${targetId}/incidents`, { params: cleanParams });
    return data;
  },
};

export const dashboardService = {
  async getSummary() {
    const { data } = await api.get('/dashboard/summary');
    return data;
  },
};

export const publicStatusService = {
  async getBySlug(slug) {
    const { data } = await api.get(`/public/status/${encodeURIComponent(slug)}`);
    return data;
  },
};

export const adminService = {
  async getOverview() {
    const { data } = await api.get('/admin/overview');
    return data;
  },
  async listUsers(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null),
    );
    const { data } = await api.get('/admin/users', { params: cleanParams });
    return data;
  },
  async updateUserStatus(userId, isActive) {
    const { data } = await api.patch(`/admin/users/${userId}/status`, { isActive });
    return data;
  },
  async updateUserRole(userId, role) {
    const { data } = await api.patch(`/admin/users/${userId}/role`, { role });
    return data;
  },
  async listTargets(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null),
    );
    const { data } = await api.get('/admin/targets', { params: cleanParams });
    return data;
  },
  async listIncidents(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null),
    );
    const { data } = await api.get('/admin/incidents', { params: cleanParams });
    return data;
  },
  async getHealth(forceRefresh = false) {
    const { data } = await api.get('/admin/health', {
      params: forceRefresh ? { refresh: 'true' } : undefined,
    });
    return data;
  },
};
