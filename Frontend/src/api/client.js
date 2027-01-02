/**
 * @file Centralized HTTP API client for Paper Plate Manufacturing ERP Backend.
 * Features:
 *  - In-flight GET request deduplication (prevents simultaneous identical calls)
 *  - Short-TTL GET response cache (auto-invalidated on any write mutation)
 *  - HTTP 429 Retry-After cooldown protection (never immediately retries rate-limited calls)
 *  - Bearer JWT + x-branch-id header + credentials: 'include'
 */
const DEFAULT_API_URL = import.meta.env.PROD
  ? 'https://paperplatepro.onrender.com/api/v1'
  : 'http://localhost:5000/api/v1';
const API_BASE_URL = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');
const TOKEN_KEY = 'paperflow_jwt_token';
// 60s cache for instant module/tab switching; every write mutation immediately clears the entire cache.
const DEFAULT_GET_TTL_MS = 60 * 1000;

const inflightGets = new Map();
const getCache = new Map();
let globalRateLimitUntil = 0;
let dataChangedTimer = null;

const notifyDataChanged = (method, path, payload) => {
  if (typeof window === 'undefined') return;
  const cleanPath = String(path || '');
  if (cleanPath.startsWith('/auth')) return;
  // Emit instant mutation event immediately so the Notification Bell never misses an action
  window.dispatchEvent(
    new CustomEvent('paperflow:mutation', { detail: { method, path: cleanPath, payload } })
  );
  if (dataChangedTimer) clearTimeout(dataChangedTimer);
  dataChangedTimer = setTimeout(() => {
    dataChangedTimer = null;
    window.dispatchEvent(new CustomEvent('paperflow:data-changed', { detail: { method, path: cleanPath } }));
  }, 600);
};

export const getStoredToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setStoredToken = (token, rememberMe = true) => {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (token) {
      if (rememberMe) localStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.setItem(TOKEN_KEY, token);
    }
    clearApiCache();
  } catch {
    // ignore storage errors
  }
};

export const clearApiCache = () => {
  getCache.clear();
  inflightGets.clear();
};

const buildCacheKey = (urlStr, branchId, token) => {
  const tokenHint = token ? token.slice(-12) : 'anon';
  return `${urlStr}::${branchId || ''}::${tokenHint}`;
};

const parseRetryAfterSeconds = (res, payload) => {
  const headerVal = res.headers.get('Retry-After');
  if (headerVal) {
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs);
  }
  const bodySecs = Number(payload?.retryAfterSeconds);
  if (Number.isFinite(bodySecs) && bodySecs > 0) return Math.ceil(bodySecs);
  return 15;
};

export async function apiRequest(path, { method = 'GET', body, branchId, params, skipCache = false, cacheTtlMs = DEFAULT_GET_TTL_MS } = {}) {
  const upperMethod = method.toUpperCase();
  const url = new URL(`${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        url.searchParams.set(k, String(v));
      }
    });
  }

  const token = getStoredToken();
  const urlStr = url.toString();
  const isGet = upperMethod === 'GET';
  const cacheKey = buildCacheKey(urlStr, branchId, token);

  // Respect active 429 cooldown window (never hammer the server immediately)
  if (globalRateLimitUntil > Date.now()) {
    const waitSecs = Math.max(1, Math.ceil((globalRateLimitUntil - Date.now()) / 1000));
    const err = new Error(`Too many requests. Please wait ${waitSecs}s before trying again.`);
    err.statusCode = 429;
    err.code = 'RATE_LIMIT_COOLDOWN';
    err.retryAfterSeconds = waitSecs;
    throw err;
  }

  if (isGet && !skipCache) {
    const cached = getCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const pending = inflightGets.get(cacheKey);
    if (pending) {
      return pending;
    }
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(branchId ? { 'x-branch-id': branchId } : {}),
  };

  const execute = async () => {
    const res = await fetch(urlStr, {
      method: upperMethod,
      headers,
      credentials: 'include',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      const err = new Error(payload?.message || `Request failed (${res.status})`);
      err.statusCode = res.status;
      err.code = payload?.code || null;
      err.errors = payload?.errors || null;

      if (res.status === 429) {
        const retrySecs = parseRetryAfterSeconds(res, payload);
        err.retryAfterSeconds = retrySecs;
        // Apply a brief cooldown (capped at 15s on client side so UI recovers cleanly)
        globalRateLimitUntil = Date.now() + Math.min(retrySecs, 15) * 1000;
      }
      throw err;
    }

    if (isGet) {
      if (!skipCache && cacheTtlMs > 0) {
        getCache.set(cacheKey, { data: payload, expiresAt: Date.now() + cacheTtlMs });
      }
    } else {
      // Any write mutation invalidates cached GET responses so lists stay fresh
      getCache.clear();
      notifyDataChanged(upperMethod, path, payload);
    }

    return payload;
  };

  if (isGet && !skipCache) {
    const promise = execute().finally(() => {
      inflightGets.delete(cacheKey);
    });
    inflightGets.set(cacheKey, promise);
    return promise;
  }

  return execute();
}

export const api = {
  get: (path, opts) => apiRequest(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => apiRequest(path, { ...opts, method: 'POST', body }),
  put: (path, body, opts) => apiRequest(path, { ...opts, method: 'PUT', body }),
  patch: (path, body, opts) => apiRequest(path, { ...opts, method: 'PATCH', body }),
  delete: (path, opts) => apiRequest(path, { ...opts, method: 'DELETE' }),
  clearCache: clearApiCache,
};
