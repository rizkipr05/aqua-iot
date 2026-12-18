/**
 * Aqua Guardian - REST API Client for SQLite Backend
 */

const Api = {
  getBaseUrl() {
    if (typeof window !== 'undefined') {
      if (window.AQUA_API_BASE_URL) {
        return String(window.AQUA_API_BASE_URL).replace(/\/+$/, '');
      }
      if (window.location && window.location.protocol === 'file:') {
        return 'http://127.0.0.1:3000';
      }
    }
    return '';
  },

  async request(path, options = {}) {
    const url = `${this.getBaseUrl()}${path}`;
    const config = {
      method: options.method || 'GET',
      headers: {
        'Accept': 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    };

    if (options.body !== undefined) {
      config.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }

    const response = await fetch(url, config);
    const contentType = response.headers.get('Content-Type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      const msg = isJson && data && data.error ? data.error : `HTTP ${response.status}`;
      throw new Error(msg);
    }

    return data;
  },

  getHealth() {
    return this.request('/api/health');
  },

  getBootstrap() {
    return this.request('/api/bootstrap');
  },

  getPonds() {
    return this.request('/api/ponds');
  },

  updatePond(pondId, payload) {
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}`, {
      method: 'PATCH',
      body: payload
    });
  },

  getHistory(pondId, range = '24h') {
    const q = encodeURIComponent(range);
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}/history?range=${q}`);
  },

  postTelemetry(payload) {
    return this.request('/api/telemetry', {
      method: 'POST',
      body: payload
    });
  },

  triggerTelemetryTick(pondId) {
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}/telemetry/tick`, {
      method: 'POST',
      body: {}
    });
  },

  submitManualSampling(pondId, payload) {
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}/sampling`, {
      method: 'POST',
      body: payload
    });
  },

  getAlerts(filter = 'all', pondId = null) {
    const params = new URLSearchParams({ filter });
    if (pondId) params.set('pondId', pondId);
    return this.request(`/api/alerts?${params.toString()}`);
  },

  updateAlert(alertId, payload) {
    return this.request(`/api/alerts/${encodeURIComponent(alertId)}`, {
      method: 'PATCH',
      body: payload
    });
  },

  getSettings() {
    return this.request('/api/settings');
  },

  updateSettings(partial) {
    return this.request('/api/settings', {
      method: 'PATCH',
      body: partial
    });
  },

  getExportCsvUrl(pondId, range = '24h') {
    const q = encodeURIComponent(range);
    return `${this.getBaseUrl()}/api/ponds/${encodeURIComponent(pondId)}/export.csv?range=${q}`;
  },

  getHardware() {
    return this.request('/api/hardware');
  },

  getFeederEvents(pondId) {
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}/feeder`);
  },

  triggerFeeder(pondId, payload = {}) {
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}/feed`, {
      method: 'POST',
      body: payload
    });
  },

  getLatestCamera(pondId) {
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}/camera/latest`);
  },

  uploadCameraSnapshot(pondId, payload) {
    return this.request(`/api/ponds/${encodeURIComponent(pondId)}/camera/upload`, {
      method: 'POST',
      body: payload
    });
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Api;
}
