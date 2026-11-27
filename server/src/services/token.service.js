import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

import { env } from '../config/env.js';

export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000;
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class TokenTypeError extends Error {
  constructor(message = 'Tipo de token inválido.') {
    super(message);
    this.name = 'TokenTypeError';
  }
}

export function ttlSeconds(ms) {
  return Math.floor(ms / 1000);
}

export function buildAccessPayload(userId) {
  return { sub: String(userId), typ: 'access' };
}

export function buildRefreshPayload(userId) {
  return { sub: String(userId), typ: 'refresh' };
}

export function isValidTokenUserId(value) {
  const userId = Number(value);

  return Number.isSafeInteger(userId) && userId > 0;
}

export function isExpired(expiresAt, now) {
  return new Date(expiresAt).getTime() <= now;
}

export function signAccessToken(userId) {
  return jwt.sign(buildAccessPayload(userId), env.JWT_ACCESS_SECRET, {
    expiresIn: ttlSeconds(ACCESS_TOKEN_TTL_MS)
  });
}

export function signRefreshToken(userId) {
  const token = jwt.sign(buildRefreshPayload(userId), env.JWT_REFRESH_SECRET, {
    expiresIn: ttlSeconds(REFRESH_TOKEN_TTL_MS),
    jwtid: randomUUID()
  });

  return {
    token,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS)
  };
}

function verifyTypedToken(token, secret, expectedType) {
  const payload = jwt.verify(token, secret);

  if (typeof payload !== 'object' || payload.typ !== expectedType) {
    throw new TokenTypeError();
  }

  return payload;
}

export function verifyAccessToken(token) {
  return verifyTypedToken(token, env.JWT_ACCESS_SECRET, 'access');
}

export function verifyRefreshToken(token) {
  return verifyTypedToken(token, env.JWT_REFRESH_SECRET, 'refresh');
}
