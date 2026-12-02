import { useCallback, useEffect, useMemo, useState } from "react";
import api, { tokenStore } from "../api/client.js";
import { AuthContext } from "./authContext.js";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Load the logged-in user (if we have a token) when the app opens.
  const refreshUser = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get("/auth/me");
      setUser(res.data.data);
    } catch {
      tokenStore.clear();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // The API client fires this event when the server returns 401.
  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener("erp:unauthorized", onUnauthorized);
    return () => window.removeEventListener("erp:unauthorized", onUnauthorized);
  }, []);

  // Returns the user, or { twoFactor: true, challenge } when the authenticator code is needed.
  const login = useCallback(async (email, password) => {
    const res = await api.post("/auth/login", { email, password });
    if (res.data.data.twoFactorRequired) return { twoFactor: true, challenge: res.data.data.challenge };
    tokenStore.set(res.data.data.token);
    setUser(res.data.data.user);
    return res.data.data.user;
  }, []);

  const loginTwoFactor = useCallback(async (challenge, code) => {
    const res = await api.post("/auth/login/2fa", { challenge, code });
    tokenStore.set(res.data.data.token);
    setUser(res.data.data.user);
    return res.data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      /* already logged out on the server */
    }
    tokenStore.clear();
    setUser(null);
  }, []);

  // can("users.create") -> true/false. Super Admin can do everything.
  // NOTE: this only hides buttons. The backend checks permissions again.
  const can = useCallback(
    (...permissions) => {
      if (!user) return false;
      if (user.isSuperAdmin) return true;
      return permissions.some((p) => user.permissions?.includes(p));
    },
    [user]
  );

  const value = useMemo(
    () => ({ user, loading, login, loginTwoFactor, logout, can, refreshUser, setUser }),
    [user, loading, login, loginTwoFactor, logout, can, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
