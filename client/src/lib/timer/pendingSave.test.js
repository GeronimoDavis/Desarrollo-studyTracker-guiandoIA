import { describe, expect, it } from 'vitest';

import { payloadFromSnapshot } from './pendingSave.js';
import { finishFreeSession, startFreeSession } from './engine.js';

const START = 1_700_000_000_000;

function finishedSnapshot() {
  const started = startFreeSession({
    clientId: 'cliente-original',
    subjectId: 3,
    startedAt: START
  });

  return {
    version: 1,
    userId: 1,
    savedAt: START + 120_000,
    state: finishFreeSession(started, START + 120_000)
  };
}

describe('payloadFromSnapshot', () => {
  it('reconstruye el payload con el clientId original', () => {
    const snapshot = finishedSnapshot();

    expect(payloadFromSnapshot(snapshot, START + 120_000)).toMatchObject({
      clientId: 'cliente-original',
      subjectId: 3,
      status: 'completed',
      effectiveSeconds: 120
    });
  });

  it('no produce payload si la sesión no terminó', () => {
    const snapshot = finishedSnapshot();

    expect(
      payloadFromSnapshot(
        { ...snapshot, state: { ...snapshot.state, status: 'study' } },
        START + 120_000
      )
    ).toBeNull();
  });

  it('no produce payload con un snapshot inválido', () => {
    expect(payloadFromSnapshot(null)).toBeNull();
    expect(payloadFromSnapshot({}, START)).toBeNull();
  });
});
