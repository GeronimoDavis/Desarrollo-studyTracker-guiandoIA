import { useCallback, useRef, useState } from 'react';

import { createSession } from '../api/sessions.js';
import { SESSION_SAVED_EVENT } from '../lib/events.js';
import { isAuthFailure } from '../lib/authRetry.js';

export function useSessionSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [savedSession, setSavedSession] = useState(null);
  const [pendingPayload, setPendingPayload] = useState(null);
  const lastPayloadRef = useRef(null);

  const send = useCallback(async (payload) => {
    setSaving(true);
    setError(null);

    try {
      const data = await createSession(payload);
      setSavedSession(data.session);
      setPendingPayload(null);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(SESSION_SAVED_EVENT, {
            detail: { session: data.session }
          })
        );
      }

      return data.session;
    } catch (requestError) {
      setError(requestError);
      setPendingPayload(payload);
      throw requestError;
    } finally {
      setSaving(false);
    }
  }, []);

  const save = useCallback(
    (payload) => {
      lastPayloadRef.current = payload;
      return send(payload);
    },
    [send]
  );

  const retry = useCallback(() => {
    if (!lastPayloadRef.current) {
      return Promise.resolve(null);
    }

    return send(lastPayloadRef.current);
  }, [send]);

  const reset = useCallback(() => {
    lastPayloadRef.current = null;
    setSaving(false);
    setError(null);
    setSavedSession(null);
    setPendingPayload(null);
  }, []);

  return {
    save,
    retry,
    reset,
    saving,
    error,
    savedSession,
    pendingPayload,
    isAuthError: isAuthFailure
  };
}
