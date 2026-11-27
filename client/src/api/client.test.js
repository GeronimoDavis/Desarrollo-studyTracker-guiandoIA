import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  apiRequest,
  setAuthFailureHandler,
  setAuthRestoredHandler
} from './client.js';

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) =>
        name.toLowerCase() === 'content-type' ? 'application/json' : null
    },
    json: async () => body
  };
}

function unauthorized(code = 'UNAUTHENTICATED') {
  return jsonResponse(401, {
    error: { code, message: 'La sesión venció.' }
  });
}

let fetchMock;
let failureHandler;
let restoredHandler;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  failureHandler = vi.fn();
  restoredHandler = vi.fn();
  setAuthFailureHandler(failureHandler);
  setAuthRestoredHandler(restoredHandler);
});

afterEach(() => {
  setAuthFailureHandler(null);
  setAuthRestoredHandler(null);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('apiRequest con sesión vencida', () => {
  it('renueva ante UNAUTHENTICATED y reintenta la petición', async () => {
    fetchMock
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(
        jsonResponse(200, { data: { user: { id: 1 } } })
      )
      .mockResolvedValueOnce(
        jsonResponse(201, { data: { session: { id: 9 } } })
      );

    const result = await apiRequest('/sessions', {
      method: 'POST',
      body: { clientId: 'abc' }
    });

    expect(result).toEqual({ session: { id: 9 } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/refresh');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/sessions');
    expect(restoredHandler).toHaveBeenCalledTimes(1);
    expect(failureHandler).not.toHaveBeenCalled();
  });

  it('renueva ante TOKEN_EXPIRED', async () => {
    fetchMock
      .mockResolvedValueOnce(unauthorized('TOKEN_EXPIRED'))
      .mockResolvedValueOnce(jsonResponse(200, { data: { user: { id: 1 } } }))
      .mockResolvedValueOnce(jsonResponse(200, { data: { ok: true } }));

    await expect(apiRequest('/dashboard')).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/refresh');
  });

  it('no renueva dos veces si el reintento vuelve a fallar', async () => {
    fetchMock
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(jsonResponse(200, { data: { user: { id: 1 } } }))
      .mockResolvedValueOnce(unauthorized());

    await expect(apiRequest('/dashboard')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED'
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      fetchMock.mock.calls.filter((call) => call[0] === '/api/auth/refresh')
    ).toHaveLength(1);
    expect(failureHandler).toHaveBeenCalledTimes(1);
  });

  it('avisa una sola vez si el refresh falla', async () => {
    fetchMock
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(unauthorized());

    await expect(apiRequest('/dashboard')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED'
    });

    expect(failureHandler).toHaveBeenCalledTimes(1);
    expect(restoredHandler).not.toHaveBeenCalled();
  });

  it('no renueva en peticiones marcadas con skipAuthRefresh', async () => {
    fetchMock.mockResolvedValueOnce(unauthorized());

    await expect(
      apiRequest('/auth/login', {
        method: 'POST',
        skipAuthRefresh: true
      })
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(failureHandler).toHaveBeenCalledTimes(1);
  });

  it('notifica la restauración cuando login, registro o refresh tienen éxito', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { data: { user: { id: 1 } } }));

    await apiRequest('/auth/login', {
      method: 'POST',
      skipAuthRefresh: true
    });
    await apiRequest('/auth/refresh', {
      method: 'POST',
      skipAuthRefresh: true
    });
    await apiRequest('/dashboard');

    expect(restoredHandler).toHaveBeenCalledTimes(2);
  });

  it('compartes una sola renovación entre peticiones simultáneas', async () => {
    let resolveRefresh;
    const refreshPending = new Promise((resolve) => {
      resolveRefresh = resolve;
    });

    fetchMock
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(unauthorized())
      .mockReturnValueOnce(refreshPending)
      .mockResolvedValue(jsonResponse(200, { data: { ok: true } }));

    const first = apiRequest('/dashboard');
    const second = apiRequest('/reports');

    await new Promise((resolve) => setTimeout(resolve, 0));
    resolveRefresh(jsonResponse(200, { data: { user: { id: 1 } } }));

    await Promise.all([first, second]);

    expect(
      fetchMock.mock.calls.filter((call) => call[0] === '/api/auth/refresh')
    ).toHaveLength(1);
  });
});
