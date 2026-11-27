import { useCallback, useContext, useEffect, useMemo, useState } from 'react';

import * as authApi from '../api/auth.js';
import {
  setAuthFailureHandler,
  setAuthRestoredHandler
} from '../api/client.js';
import { SESSION_EXPIRED_MESSAGE } from '../lib/authRetry.js';
import { AuthContext } from './authContext.js';
import { ToastContext } from './toastContext.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');
  const [bootstrapError, setBootstrapError] = useState(null);
  const [authEpoch, setAuthEpoch] = useState(0);
  const toast = useContext(ToastContext);
  const showToast = toast?.showToast;

  const clearAuth = useCallback(() => {
    setUser(null);
    setStatus('anonymous');
  }, []);

  const handleAuthFailure = useCallback(() => {
    clearAuth();
    showToast?.({ message: SESSION_EXPIRED_MESSAGE, type: 'error' });
  }, [clearAuth, showToast]);

  const handleAuthRestored = useCallback(() => {
    setAuthEpoch((current) => current + 1);
  }, []);

  useEffect(() => {
    setAuthFailureHandler(handleAuthFailure);
    setAuthRestoredHandler(handleAuthRestored);

    return () => {
      setAuthFailureHandler(null);
      setAuthRestoredHandler(null);
    };
  }, [handleAuthFailure, handleAuthRestored]);

  useEffect(() => {
    let active = true;

    authApi
      .getMe()
      .then((data) => {
        if (!active) {
          return;
        }

        setUser(data.user);
        setStatus('authenticated');
      })
      .catch((error) => {
        if (!active) {
          return;
        }

        if (error.code === 'UNAUTHENTICATED' || error.code === 'TOKEN_EXPIRED') {
          setUser(null);
          setStatus('anonymous');
          return;
        }

        setBootstrapError(error);
        setUser(null);
        setStatus('anonymous');
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const data = await authApi.login(credentials);
    setBootstrapError(null);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await authApi.register(payload);
    setBootstrapError(null);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const refresh = useCallback(async () => {
    try {
      const data = await authApi.refresh();
      setUser(data.user);
      setStatus('authenticated');
      return data.user;
    } catch (error) {
      clearAuth();
      throw error;
    }
  }, [clearAuth]);

  const updateProfile = useCallback(async (payload) => {
    const data = await authApi.updateMe(payload);
    setUser(data.user);
    return data.user;
  }, []);

  const changePassword = useCallback(async (payload) => {
    await authApi.changePassword(payload);
    clearAuth();
  }, [clearAuth]);

  const value = useMemo(
    () => ({
      user,
      status,
      bootstrapError,
      authEpoch,
      isLoading: status === 'loading',
      isAuthenticated: status === 'authenticated',
      login,
      register,
      logout,
      refresh,
      updateProfile,
      changePassword
    }),
    [
      user,
      status,
      bootstrapError,
      authEpoch,
      login,
      register,
      logout,
      refresh,
      updateProfile,
      changePassword
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
