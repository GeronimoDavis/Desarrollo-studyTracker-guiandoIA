import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';

import { env } from '../config/env.js';
import {
  ACCESS_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
  TokenTypeError,
  buildAccessPayload,
  buildRefreshPayload,
  isExpired,
  isValidTokenUserId,
  signAccessToken,
  signRefreshToken,
  ttlSeconds,
  verifyAccessToken,
  verifyRefreshToken
} from '../services/token.service.js';

describe('token TTLs', () => {
  it('el access dura 1 hora y el refresh 30 días', () => {
    expect(ACCESS_TOKEN_TTL_MS).toBe(60 * 60 * 1000);
    expect(REFRESH_TOKEN_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(ttlSeconds(ACCESS_TOKEN_TTL_MS)).toBe(3600);
    expect(ttlSeconds(REFRESH_TOKEN_TTL_MS)).toBe(2592000);
  });

  it('los tokens firmados usan esos TTL', () => {
    const access = signAccessToken(12);
    const refresh = signRefreshToken(12);
    const accessPayload = jwt.decode(access);
    const refreshPayload = jwt.decode(refresh.token);

    expect(accessPayload.exp - accessPayload.iat).toBe(3600);
    expect(refreshPayload.exp - refreshPayload.iat).toBe(2592000);
    expect(accessPayload.typ).toBe('access');
    expect(refreshPayload.typ).toBe('refresh');
  });

  it('la fecha de expiración del refresh acompaña al token', () => {
    const before = Date.now();
    const { expiresAt } = signRefreshToken(12);
    const after = Date.now();

    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + REFRESH_TOKEN_TTL_MS);
    expect(expiresAt.getTime()).toBeLessThanOrEqual(after + REFRESH_TOKEN_TTL_MS);
  });
});

describe('token helpers', () => {
  it('construye los payloads con el usuario como texto', () => {
    expect(buildAccessPayload(7)).toEqual({ sub: '7', typ: 'access' });
    expect(buildRefreshPayload(7)).toEqual({ sub: '7', typ: 'refresh' });
  });

  it('acepta sólo ids de usuario enteros positivos y seguros', () => {
    expect(isValidTokenUserId(7)).toBe(true);
    expect(isValidTokenUserId('7')).toBe(true);
    expect(isValidTokenUserId(0)).toBe(false);
    expect(isValidTokenUserId('-1')).toBe(false);
    expect(isValidTokenUserId('1.5')).toBe(false);
    expect(isValidTokenUserId('abc')).toBe(false);
    expect(isValidTokenUserId(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
  });

  it('detecta expiración inclusiva', () => {
    const now = Date.now();

    expect(isExpired(now - 1, now)).toBe(true);
    expect(isExpired(now, now)).toBe(true);
    expect(isExpired(new Date(now + 1000), now)).toBe(false);
  });

  it('verifica cada token con su secreto y tipo', () => {
    const access = signAccessToken(7);
    const { token: refresh } = signRefreshToken(7);

    expect(verifyAccessToken(access).sub).toBe('7');
    expect(verifyRefreshToken(refresh).sub).toBe('7');
    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(() => verifyRefreshToken(access)).toThrow();
    expect(() => jwt.verify(access, env.JWT_REFRESH_SECRET)).toThrow();

    const wrongType = jwt.sign(
      { sub: '7', typ: 'refresh' },
      env.JWT_ACCESS_SECRET
    );

    expect(() => verifyAccessToken(wrongType)).toThrow(TokenTypeError);
  });

  it('emite refresh tokens distintos', () => {
    const first = signRefreshToken(7);
    const second = signRefreshToken(7);

    expect(first.token).not.toBe(second.token);
  });
});
