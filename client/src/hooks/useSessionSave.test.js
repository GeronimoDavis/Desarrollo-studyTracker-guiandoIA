import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { useSessionSave } from './useSessionSave.js';
import { createSession } from '../api/sessions.js';

vi.mock('../api/sessions.js', () => ({ createSession: vi.fn() }));

const payload = {
  clientId: 'cliente-123',
  subjectId: 1,
  startedAt: '2026-11-26T10:00:00',
  endedAt: '2026-11-26T11:05:00',
  effectiveSeconds: 3600
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useSessionSave', () => {
  it('guarda y no deja nada pendiente cuando tiene éxito', async () => {
    createSession.mockResolvedValue({ session: { id: 1 } });

    const { result } = renderHook(() => useSessionSave());

    await act(async () => {
      await result.current.save(payload);
    });

    expect(createSession).toHaveBeenCalledWith(payload);
    expect(result.current.savedSession).toEqual({ id: 1 });
    expect(result.current.pendingPayload).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('conserva el payload tras un fallo de autenticación y lo reutiliza', async () => {
    createSession
      .mockRejectedValueOnce({ code: 'UNAUTHENTICATED', message: 'Venció' })
      .mockResolvedValueOnce({ session: { id: 2 } });

    const { result } = renderHook(() => useSessionSave());

    await act(async () => {
      await expect(result.current.save(payload)).rejects.toMatchObject({
        code: 'UNAUTHENTICATED'
      });
    });

    expect(result.current.pendingPayload).toBe(payload);
    expect(result.current.isAuthError(result.current.error)).toBe(true);

    await act(async () => {
      await result.current.retry();
    });

    expect(createSession).toHaveBeenLastCalledWith(payload);
    expect(result.current.pendingPayload).toBeNull();
    expect(result.current.savedSession).toEqual({ id: 2 });
  });

  it('conserva el pendiente ante errores que no son de autenticación', async () => {
    createSession.mockRejectedValue({ code: 'SESSION_OVERLAP' });

    const { result } = renderHook(() => useSessionSave());

    await act(async () => {
      await expect(result.current.save(payload)).rejects.toMatchObject({
        code: 'SESSION_OVERLAP'
      });
    });

    expect(result.current.pendingPayload).toBe(payload);
    expect(result.current.isAuthError(result.current.error)).toBe(false);
  });

  it('limpia el pendiente con reset', async () => {
    createSession.mockRejectedValue({ code: 'UNAUTHENTICATED' });

    const { result } = renderHook(() => useSessionSave());

    await act(async () => {
      await expect(result.current.save(payload)).rejects.toBeTruthy();
    });
    expect(result.current.pendingPayload).toBe(payload);

    act(() => result.current.reset());

    expect(result.current.pendingPayload).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
