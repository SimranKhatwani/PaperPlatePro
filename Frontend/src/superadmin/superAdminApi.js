/**
 * @file Isolated API client for Platform Super Admin (/api/v1/platform/*).
 * Never shares storage keys or tokens with the Tenant ERP client.
 */
const DEFAULT_API_URL = import.meta.env.PROD
  ? 'https://paperplatepro.onrender.com/api/v1'
  : 'http://localhost:5000/api/v1';
const API_BASE_URL = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');
const PLATFORM_TOKEN_KEY = 'paperflow_superadmin_jwt';

export const getPlatformToken = () => {
  try {
    return localStorage.getItem(PLATFORM_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setPlatformToken = (token) => {
  try {
    if (token) localStorage.setItem(PLATFORM_TOKEN_KEY, token);
    else localStorage.removeItem(PLATFORM_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
};

export async function platformRequest(path, { method = 'GET', body, params } = {}) {
  const url = new URL(`${API_BASE_URL}/platform${path.startsWith('/') ? path : `/${path}`}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        url.searchParams.set(k, String(v));
      }
    });
  }

  const token = getPlatformToken();
  const res = await fetch(url.toString(), {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: 'include',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(payload?.message || `Platform request failed (${res.status})`);
    err.statusCode = res.status;
    throw err;
  }
  return payload;
}

export const platformApi = {
  get: (path, opts) => platformRequest(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => platformRequest(path, { ...opts, method: 'POST', body }),
  put: (path, body, opts) => platformRequest(path, { ...opts, method: 'PUT', body }),
  patch: (path, body, opts) => platformRequest(path, { ...opts, method: 'PATCH', body }),
};
