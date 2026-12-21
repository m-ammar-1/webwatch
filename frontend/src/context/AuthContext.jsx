import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authService } from '../services/endpoints';

const AuthContext = createContext(null);

/**
 * Manages the active WebWatch user session hydrated from GET /auth/profile
 * via the backend's HttpOnly JWT cookie.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await authService.getProfile();
      setUser(data.user || null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (credentials) => {
    const data = await authService.login(credentials);
    setUser(data.user);
    return data.user;
  };

  /**
   * Registers an unverified account and triggers an email OTP.
   * Does NOT authenticate the user until email verification succeeds.
   */
  const register = async (payload) => {
    const data = await authService.register(payload);
    return data;
  };

  const verifyEmail = async (payload) => {
    return authService.verifyEmail(payload);
  };

  const resendOtp = async (payload) => {
    return authService.resendOtp(payload);
  };

  const logout = async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        verifyEmail,
        resendOtp,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
