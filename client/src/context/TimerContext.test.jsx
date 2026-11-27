import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from './authContext.js';
import { TimerProvider } from './TimerContext.jsx';
import { useTimer } from './useTimer.js';
import { createSession } from '../api/sessions.js';
import { finishFreeSession, startFreeSession } from '../lib/timer/engine.js';
import {
  clearSnapshot,
  getSnapshotKey,
  readSnapshot,
  writeSnapshot
} from '../lib/timer/snapshot.js';

vi.mock('../api/sessions.js', () => ({ createSession: vi.fn() }));

const BASE = 1_700_000_000_000;
const USER = { id: 1, name: 'Ana', email: 'ana@example.com' };
const CLIENT_ID = '6f0f1e6d-0f6c-4e9b-9d1c-2f0a7c4b8e11';

function Probe() {
  const timer = useTimer();

  return (
    <div>
      <span data-testid="status">{timer.timer?.status ?? 'none'}</span>
      <span data-testid="effective">{timer.metrics?.effectiveSeconds ?? 0}</span>
      <span data-testid="recovery">
        {timer.recovery?.state.status ?? 'none'}
      </span>
      <span data-testid="notice">{timer.notice ?? ''}</span>
      <button
        type="button"
        onClick={() => timer.updateConfig({ subjectId: 1 })}
      >
        subject
      </button>
      <button type="button" onClick={timer.start}>
        start
      </button>
      <button type="button" onClick={timer.pause}>
        pause
      </button>
      <button type="button" onClick={timer.resume}>
        resume
      </button>
      <button type="button" onClick={timer.finish}>
        finish
      </button>
      <button type="button" onClick={timer.resumeRecovery}>
        resume-recovery
      </button>
      <button type="button" onClick={timer.discardRecovery}>
        discard-recovery
      </button>
    </div>
  );
}

function Provider({ user = USER, authEpoch = 0 }) {
  return (
    <AuthContext.Provider value={{ user, authEpoch }}>
      <TimerProvider>
        <Probe />
      </TimerProvider>
    </AuthContext.Provider>
  );
}

function renderProvider(auth = {}) {
  const view = render(<Provider {...auth} />);

  return {
    ...view,
    setAuth: (next) => view.rerender(<Provider {...next} />)
  };
}

function advanceTo(nextTime) {
  act(() => {
    vi.setSystemTime(nextTime - 1000);
    vi.advanceTimersByTime(1000);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(BASE);
  window.localStorage.clear();
  createSession.mockReset();
  createSession.mockResolvedValue({ session: { id: 7 } });
});

afterEach(() => {
  cleanup();
  clearSnapshot(USER.id);
  window.localStorage.clear();
  vi.useRealTimers();
});

describe('TimerContext', () => {
  it('inicia, pausa, reanuda y finaliza una sesión libre', () => {
    renderProvider();

    fireEvent.click(screen.getByRole('button', { name: 'subject' }));
    fireEvent.click(screen.getByRole('button', { name: 'start' }));

    expect(screen.getByTestId('status')).toHaveTextContent('study');
    expect(screen.getByTestId('effective')).toHaveTextContent('0');

    advanceTo(BASE + 60_000);
    expect(screen.getByTestId('effective')).toHaveTextContent('60');

    fireEvent.click(screen.getByRole('button', { name: 'pause' }));
    expect(screen.getByTestId('status')).toHaveTextContent('paused');
    expect(screen.getByTestId('effective')).toHaveTextContent('60');

    advanceTo(BASE + 180_000);
    expect(screen.getByTestId('effective')).toHaveTextContent('60');

    fireEvent.click(screen.getByRole('button', { name: 'resume' }));
    advanceTo(BASE + 210_000);
    fireEvent.click(screen.getByRole('button', { name: 'finish' }));

    expect(screen.getByTestId('status')).toHaveTextContent('finished');
    expect(screen.getByTestId('effective')).toHaveTextContent('90');
  });

  it('recupera un snapshot sin contar el tiempo cerrado', () => {
    const state = startFreeSession({
      clientId: CLIENT_ID,
      subjectId: 1,
      startedAt: BASE
    });

    writeSnapshot(USER.id, state, BASE + 30_000);
    vi.setSystemTime(BASE + 130_000);

    renderProvider();

    expect(screen.getByTestId('recovery')).toHaveTextContent('study');

    fireEvent.click(screen.getByRole('button', { name: 'resume-recovery' }));

    expect(screen.getByTestId('status')).toHaveTextContent('study');
    expect(screen.getByTestId('effective')).toHaveTextContent('30');

    advanceTo(BASE + 140_000);
    expect(screen.getByTestId('effective')).toHaveTextContent('40');
  });

  it('descarta un snapshot y limpia el almacenamiento', () => {
    const state = startFreeSession({
      clientId: CLIENT_ID,
      subjectId: 1,
      startedAt: BASE
    });

    writeSnapshot(USER.id, state, BASE + 30_000);
    renderProvider();

    expect(screen.getByTestId('recovery')).toHaveTextContent('study');

    fireEvent.click(screen.getByRole('button', { name: 'discard-recovery' }));

    expect(screen.getByTestId('recovery')).toHaveTextContent('none');
    expect(screen.getByTestId('status')).toHaveTextContent('none');
    expect(window.localStorage.getItem(getSnapshotKey(USER.id))).toBeNull();
  });

  it('guarda automáticamente al restaurarse la sesión, sin duplicados', async () => {
    const started = startFreeSession({
      clientId: CLIENT_ID,
      subjectId: 1,
      startedAt: BASE
    });
    writeSnapshot(USER.id, finishFreeSession(started, BASE + 120_000), BASE + 120_000);

    const view = renderProvider();
    expect(createSession).not.toHaveBeenCalled();

    await act(async () => {
      view.setAuth({ authEpoch: 1 });
      await Promise.resolve();
    });

    expect(createSession).toHaveBeenCalledTimes(1);
    expect(createSession.mock.calls[0][0]).toMatchObject({
      clientId: CLIENT_ID,
      status: 'completed',
      effectiveSeconds: 120
    });
    expect(readSnapshot(USER.id)).toBeNull();
    expect(screen.getByTestId('notice')).toHaveTextContent(
      'guardada automáticamente'
    );

    await act(async () => {
      view.setAuth({ authEpoch: 2 });
      await Promise.resolve();
    });

    expect(createSession).toHaveBeenCalledTimes(1);
  });

  it('no guarda el snapshot pendiente con una cuenta distinta', async () => {
    const started = startFreeSession({
      clientId: CLIENT_ID,
      subjectId: 1,
      startedAt: BASE
    });
    writeSnapshot(2, finishFreeSession(started, BASE + 120_000), BASE + 120_000);

    const view = renderProvider();

    await act(async () => {
      view.setAuth({ authEpoch: 1 });
      await Promise.resolve();
    });

    expect(createSession).not.toHaveBeenCalled();
  });

  it('mantiene el pendiente y avisa si falla por un error que no es de auth', async () => {
    const started = startFreeSession({
      clientId: CLIENT_ID,
      subjectId: 1,
      startedAt: BASE
    });
    writeSnapshot(USER.id, finishFreeSession(started, BASE + 120_000), BASE + 120_000);
    createSession.mockRejectedValueOnce({ code: 'SESSION_OVERLAP' });

    const view = renderProvider();

    await act(async () => {
      view.setAuth({ authEpoch: 1 });
      await Promise.resolve();
    });

    expect(createSession).toHaveBeenCalledTimes(1);
    expect(readSnapshot(USER.id)).toBeTruthy();
    expect(screen.getByTestId('notice')).toHaveTextContent('No se pudo guardar');
  });

  it('no muestra un error de guardado si la falla fue de autenticación', async () => {
    const started = startFreeSession({
      clientId: CLIENT_ID,
      subjectId: 1,
      startedAt: BASE
    });
    writeSnapshot(USER.id, finishFreeSession(started, BASE + 120_000), BASE + 120_000);
    createSession.mockRejectedValueOnce({ code: 'UNAUTHENTICATED' });

    const view = renderProvider();

    await act(async () => {
      view.setAuth({ authEpoch: 1 });
      await Promise.resolve();
    });

    expect(createSession).toHaveBeenCalledTimes(1);
    expect(readSnapshot(USER.id)).toBeTruthy();
    expect(screen.getByTestId('notice')).toHaveTextContent('');
  });
});
