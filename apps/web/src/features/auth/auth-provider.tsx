import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, UNAUTHORIZED_EVENT } from "@/api/client";
import { forgetToken, readToken, rememberToken } from "@/lib/token";

interface AuthState {
  token: string | null;
  login: (token: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(readToken);
  const queryClient = useQueryClient();

  const logout = useCallback(() => {
    forgetToken();
    setToken(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setToken(null);
      queryClient.clear();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [queryClient]);

  const login = useCallback(async (candidate: string) => {
    const { error, response } = await api.GET("/v1/workspace", {
      headers: { Authorization: `Bearer ${candidate}` },
    });
    if (!response.ok) {
      throw new Error(error?.detail ?? `The token check failed with ${response.status}.`);
    }
    rememberToken(candidate);
    setToken(candidate);
  }, []);

  const value = useMemo(() => ({ token, login, logout }), [token, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}
