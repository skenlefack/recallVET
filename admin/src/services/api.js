import { getCachedRecords, getCachedRecord, cacheRecords, queueMutation } from './offlineDb';
import { getStoreForEndpoint, getOnlineStatus } from './syncEngine';

const API_URL = import.meta.env.VITE_API_URL || '/api';

function getToken() {
  try {
    const data = localStorage.getItem('rv_user');
    if (data) {
      const parsed = JSON.parse(data);
      return parsed.token || null;
    }
  } catch (e) {
    console.error('Error getting token:', e);
  }
  return null;
}

function getRefreshToken() {
  try {
    const data = localStorage.getItem('rv_user');
    if (data) {
      const parsed = JSON.parse(data);
      return parsed.refreshToken || null;
    }
  } catch (e) {}
  return null;
}

function getTenantId() {
  try {
    const data = localStorage.getItem('rv_tenant');
    if (data) {
      const parsed = JSON.parse(data);
      return parsed.id || null;
    }
  } catch (e) {}
  return null;
}

async function safeJson(res) {
  try {
    const text = await res.text();
    return text ? JSON.parse(text) : { success: false, message: 'Empty response' };
  } catch (e) {
    return { success: false, message: 'Invalid JSON response' };
  }
}

function buildHeaders(token, isJson = true) {
  const headers = {};
  // Callers that omit the token still send the stored one, instead of a 401 followed by a refresh
  token = token || getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (isJson) headers['Content-Type'] = 'application/json';
  const tenantId = getTenantId();
  if (tenantId) headers['X-Tenant-Id'] = tenantId;
  // The API returns reference names (species, breeds, diseases…) in this language; i18n.js keeps <html lang> current
  headers['Accept-Language'] = document.documentElement.lang || 'fr';
  return headers;
}

// --- Token refresh logic ---
let refreshPromise = null;

async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const refreshToken = getRefreshToken();
      if (!refreshToken) throw new Error('No refresh token available');

      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });

      if (!res.ok) throw new Error('Refresh failed');

      const json = await res.json();
      // Backend answers { success, data: { token, refreshToken } }
      const data = json.data || json;
      if (!data.token) throw new Error('No token in refresh response');

      const stored = localStorage.getItem('rv_user');
      if (stored) {
        const parsed = JSON.parse(stored);
        parsed.token = data.token;
        parsed.refreshToken = data.refreshToken;
        localStorage.setItem('rv_user', JSON.stringify(parsed));
      }

      return data.token;
    } catch (e) {
      localStorage.removeItem('rv_user');
      localStorage.removeItem('rv_tenant');
      window.location.href = '/login';
      throw e;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function fetchWithRefresh(endpoint, options, isRetry = false) {
  const res = await fetch(`${API_URL}${endpoint}`, options);

  if (res.status === 401 && !isRetry) {
    if (endpoint === '/auth/refresh' || endpoint === '/auth/login' || endpoint === '/auth/register') {
      return res;
    }
    try {
      const newToken = await refreshAccessToken();
      const newOptions = { ...options, headers: { ...options.headers, Authorization: `Bearer ${newToken}` } };
      return fetch(`${API_URL}${endpoint}`, newOptions);
    } catch (e) {
      return res;
    }
  }

  return res;
}

// --- Offline-aware GET: try network, fallback to IndexedDB ---

async function offlineGet(endpoint, token) {
  const store = getStoreForEndpoint(endpoint);

  if (getOnlineStatus()) {
    try {
      const res = await fetchWithRefresh(endpoint, {
        method: 'GET',
        headers: buildHeaders(token)
      });
      const json = await safeJson(res);

      // Cache successful list responses in IndexedDB
      if (json.success && store && Array.isArray(json.data)) {
        cacheRecords(store, json.data).catch(() => {});
      }

      return json;
    } catch (e) {
      // Network error — fall through to offline
    }
  }

  // Offline fallback: serve from IndexedDB
  if (store) {
    const tenantId = getTenantId();

    // Detail endpoint: /v1/clinic/animals/123
    const idMatch = endpoint.match(/\/(\d+)$/);
    if (idMatch) {
      const record = await getCachedRecord(store, parseInt(idMatch[1]));
      if (record) {
        return { success: true, data: record, _offline: true };
      }
      return { success: false, message: 'Not available offline', _offline: true };
    }

    // List endpoint
    const records = await getCachedRecords(store, tenantId);
    return {
      success: true,
      data: records,
      pagination: { total: records.length, page: 1, limit: records.length, totalPages: 1 },
      _offline: true
    };
  }

  return { success: false, message: 'You are offline', _offline: true };
}

// --- Offline-aware mutation: try network, queue if offline ---

async function offlineMutate(endpoint, method, data, token) {
  if (getOnlineStatus()) {
    try {
      const res = await fetchWithRefresh(endpoint, {
        method,
        headers: buildHeaders(token),
        body: JSON.stringify(data)
      });
      return safeJson(res);
    } catch (e) {
      // Network error — fall through to queue
    }
  }

  // Queue mutation for later sync
  await queueMutation(endpoint, method, data, token);
  return {
    success: true,
    message: 'Saved offline — will sync when connection returns',
    _offline: true,
    _queued: true
  };
}

/**
 * Server-side logout: revoke the user's refresh tokens (POST /auth/logout).
 * Best effort and never queued offline. Uses plain fetch (no auto-refresh/redirect);
 * if the access token has expired, the refresh token is rotated first (which revokes it)
 * and the logout is retried with the new access token so nothing stays valid server-side.
 */
async function serverLogout(accessToken = getToken(), refreshToken = getRefreshToken()) {
  if (!getOnlineStatus() || (!accessToken && !refreshToken)) return { success: false, _offline: !getOnlineStatus() };
  const post = (path, token, body) => fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {}),
    keepalive: true // let the request finish even if the page navigates away
  });
  try {
    let res = accessToken ? await post('/auth/logout', accessToken) : null;
    if ((!res || res.status === 401) && refreshToken) {
      const r = await post('/auth/refresh', null, { refreshToken });
      if (!r.ok) return { success: false };
      const json = await safeJson(r);
      const fresh = (json.data || json).token;
      if (!fresh) return { success: false };
      res = await post('/auth/logout', fresh);
    }
    return res ? safeJson(res) : { success: false };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

const api = {
  logout: serverLogout,

  async get(endpoint, token) {
    return offlineGet(endpoint, token);
  },

  async post(endpoint, data, token) {
    return offlineMutate(endpoint, 'POST', data, token);
  },

  async put(endpoint, data, token) {
    return offlineMutate(endpoint, 'PUT', data, token);
  },

  async delete(endpoint, token) {
    if (getOnlineStatus()) {
      try {
        const res = await fetchWithRefresh(endpoint, {
          method: 'DELETE',
          headers: buildHeaders(token)
        });
        return safeJson(res);
      } catch (e) {
        return { success: false, message: e.message };
      }
    }
    await queueMutation(endpoint, 'DELETE', null, token);
    return { success: true, message: 'Delete queued offline', _offline: true, _queued: true };
  },

  /**
   * Online-only mutation: never queued offline nor replayed later.
   * For actions that must not run twice (payment requests, connector tests...).
   */
  async send(endpoint, method, data, token) {
    if (!getOnlineStatus()) {
      return { success: false, message: 'Cette action nécessite une connexion internet', _offline: true };
    }
    try {
      const res = await fetchWithRefresh(endpoint, {
        method,
        headers: buildHeaders(token),
        body: data === undefined ? undefined : JSON.stringify(data)
      });
      return safeJson(res);
    } catch (e) {
      return { success: false, message: `Connexion impossible : ${e.message}` };
    }
  },

  async upload(endpoint, formData, token) {
    // Uploads require network — cannot be queued offline
    if (!getOnlineStatus()) {
      return { success: false, message: 'File uploads require an internet connection', _offline: true };
    }
    try {
      const headers = { 'Authorization': `Bearer ${token}` };
      const tenantId = getTenantId();
      if (tenantId) headers['X-Tenant-Id'] = tenantId;
      const res = await fetchWithRefresh(endpoint, {
        method: 'POST',
        headers,
        body: formData
      });
      return safeJson(res);
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  /**
   * Authenticated file download (CSV exports, PDFs, attachments).
   * Plain <a href> links cannot send the Authorization header, so we fetch the blob ourselves.
   * Images and PDFs open in a new tab (inline: true), everything else is saved with its filename.
   */
  async download(endpoint, { filename, inline = false, targetWindow = null } = {}) {
    if (!getOnlineStatus()) {
      return { success: false, message: 'Le téléchargement nécessite une connexion internet', _offline: true };
    }
    try {
      const res = await fetchWithRefresh(endpoint, { method: 'GET', headers: buildHeaders(getToken(), false) });
      if (!res.ok) {
        const body = await safeJson(res);
        return { success: false, message: body.message || `Erreur ${res.status}` };
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      if (inline) {
        // targetWindow is opened synchronously by the caller on click, so popup blockers allow it
        if (targetWindow) targetWindow.location.href = url;
        else window.open(url, '_blank');
      } else {
        // Prefer the server-provided filename (Content-Disposition), then the caller's
        const disposition = res.headers.get('Content-Disposition') || '';
        const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
        const serverName = match ? decodeURIComponent(match[1] || match[2]) : null;
        const a = document.createElement('a');
        a.href = url;
        a.download = serverName || filename || 'export';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return { success: true };
    } catch (e) {
      return { success: false, message: e.message };
    }
  }
};

export { api, getToken, getTenantId, API_URL };
export default api;
