export const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh'];
export const AUTH_ERROR_CODES = [
  'UNAUTHENTICATED',
  'TOKEN_EXPIRED',
  'INVALID_REFRESH'
];

export const SESSION_EXPIRED_MESSAGE =
  'Tu sesión terminó. Guardaremos tu estudio cuando vuelvas a entrar.';

export function isAuthEndpoint(path) {
  return AUTH_ENDPOINTS.includes(path);
}

export function shouldRenewOn401({ status, skipAuthRefresh, isRetry }) {
  return status === 401 && !skipAuthRefresh && !isRetry;
}

export function isAuthFailure(error) {
  return AUTH_ERROR_CODES.includes(error?.code);
}

export function sessionExpiredMessage(error) {
  return isAuthFailure(error) ? SESSION_EXPIRED_MESSAGE : null;
}
