import { describe, expect, it } from 'vitest';

import {
  AUTH_ENDPOINTS,
  SESSION_EXPIRED_MESSAGE,
  isAuthEndpoint,
  isAuthFailure,
  sessionExpiredMessage,
  shouldRenewOn401
} from './authRetry.js';

describe('authRetry helpers', () => {
  it('reconoce los endpoints que restauran la sesión', () => {
    for (const path of AUTH_ENDPOINTS) {
      expect(isAuthEndpoint(path)).toBe(true);
    }

    expect(isAuthEndpoint('/sessions')).toBe(false);
    expect(isAuthEndpoint('/auth/me')).toBe(false);
  });

  it('renueva ante cualquier 401 autenticada y una sola vez', () => {
    expect(
      shouldRenewOn401({ status: 401, skipAuthRefresh: false, isRetry: false })
    ).toBe(true);
    expect(
      shouldRenewOn401({ status: 401, skipAuthRefresh: true, isRetry: false })
    ).toBe(false);
    expect(
      shouldRenewOn401({ status: 401, skipAuthRefresh: false, isRetry: true })
    ).toBe(false);
    expect(
      shouldRenewOn401({ status: 422, skipAuthRefresh: false, isRetry: false })
    ).toBe(false);
  });

  it('identifica errores de autenticación', () => {
    for (const code of ['UNAUTHENTICATED', 'TOKEN_EXPIRED', 'INVALID_REFRESH']) {
      expect(isAuthFailure({ code })).toBe(true);
    }

    expect(isAuthFailure({ code: 'SESSION_OVERLAP' })).toBe(false);
    expect(isAuthFailure(null)).toBe(false);
    expect(isAuthFailure(undefined)).toBe(false);
  });

  it('devuelve el aviso en español sólo para errores de autenticación', () => {
    expect(sessionExpiredMessage({ code: 'UNAUTHENTICATED' })).toBe(
      SESSION_EXPIRED_MESSAGE
    );
    expect(sessionExpiredMessage({ code: 'SESSION_OVERLAP' })).toBeNull();
  });
});
