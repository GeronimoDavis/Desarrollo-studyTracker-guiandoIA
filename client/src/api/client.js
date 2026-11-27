import {
  isAuthEndpoint,
  isAuthFailure,
  shouldRenewOn401
} from '../lib/authRetry.js';

const API_BASE = '/api';

let refreshPromise = null;
let authFailureHandler = null;
let authRestoredHandler = null;

export class ApiError extends Error {
  constructor({ status, code, message, fields }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export function setAuthFailureHandler(handler) {
  authFailureHandler = handler;
}

export function setAuthRestoredHandler(handler) {
  authRestoredHandler = handler;
}

function notifyAuthFailure() {
  authFailureHandler?.();
}

function notifyAuthRestored() {
  authRestoredHandler?.();
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = apiRequest('/auth/refresh', {
      method: 'POST',
      skipAuthRefresh: true
    }).finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

export async function apiRequest(
  path,
  {
    method = 'GET',
    body,
    headers = {},
    signal,
    skipAuthRefresh = false,
    isRetry = false
  } = {}
) {
  const requestHeaders = new Headers(headers);
  let requestBody = body;

  if (
    body !== undefined &&
    body !== null &&
    !(body instanceof FormData) &&
    typeof body !== 'string'
  ) {
    requestBody = JSON.stringify(body);

    if (!requestHeaders.has('Content-Type')) {
      requestHeaders.set('Content-Type', 'application/json');
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    body: requestBody,
    headers: requestHeaders,
    credentials: 'include',
    signal
  });

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : null;

  if (!response.ok) {
    const error = payload?.error ?? {};
    const apiError = new ApiError({
      status: response.status,
      code: error.code ?? 'INTERNAL_ERROR',
      message: error.message ?? 'Ocurrió un error inesperado.',
      fields: error.fields
    });

    if (shouldRenewOn401({ status: response.status, skipAuthRefresh, isRetry })) {
      try {
        await refreshAccessToken();

        return apiRequest(path, {
          method,
          body,
          headers,
          signal,
          skipAuthRefresh,
          isRetry: true
        });
      } catch (refreshError) {
        // La propia petición de /auth/refresh ya avisó del fallo si fue 401.
        if (!isAuthFailure(refreshError)) {
          notifyAuthFailure();
        }

        throw apiError;
      }
    }

    if (response.status === 401) {
      notifyAuthFailure();
    }

    throw apiError;
  }

  if (response.ok && isAuthEndpoint(path)) {
    notifyAuthRestored();
  }

  return payload?.data ?? payload;
}

export const api = {
  get(path, options) {
    return apiRequest(path, { ...options, method: 'GET' });
  },
  post(path, body, options) {
    return apiRequest(path, { ...options, method: 'POST', body });
  },
  put(path, body, options) {
    return apiRequest(path, { ...options, method: 'PUT', body });
  },
  patch(path, body, options) {
    return apiRequest(path, { ...options, method: 'PATCH', body });
  },
  delete(path, options) {
    return apiRequest(path, { ...options, method: 'DELETE' });
  }
};
