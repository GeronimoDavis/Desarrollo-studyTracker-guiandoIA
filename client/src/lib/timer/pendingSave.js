import { buildSessionPayload } from './engine.js';
import { restoreSnapshot } from './snapshot.js';

export function payloadFromSnapshot(snapshot, now = Date.now()) {
  if (!snapshot || snapshot.state?.status !== 'finished') {
    return null;
  }

  return buildSessionPayload(restoreSnapshot(snapshot, now));
}
