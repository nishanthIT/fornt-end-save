import { useQueryClient } from "@tanstack/react-query";
import socketService from "@/services/socketService";
import { logger } from "@/utils/logger";
import { getSessionToken, setSessionToken, clearSessionToken } from "@/utils/sessionToken";
import { isConfiguredApiUrl } from '@/utils/apiFetch';



import { createContext, useContext, useState, ReactNode, useEffect } from "react";
import axios from "axios";

export type CompanyPermission =
  | "catalog.read"
  | "catalog.write"
  | "new_products.manage"
  | "shops.manage"
  | "list_items.manage"
  | "price_reports.review"
  | "customers.view"
  | "customers.manage"
  | "staff.manage"
  | "content.manage";

interface CompanyAccess {
  role: string;
  permissions: CompanyPermission[];
}

interface User {
  id: number;
  email: string;
  userType: "ADMIN" | "EMPLOYEE" | "CUSTOMER";
  name?: string;
  // Only company staff membership (or the Admin table) grants access to this dashboard.
  companyAccess: CompanyAccess | null;
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string, userType: "ADMIN" | "EMPLOYEE" | "CUSTOMER") => Promise<void>;
  logout: () => Promise<void>;
  loading: boolean;
  checkAuthStatus: () => Promise<boolean>;
  can: (permission: CompanyPermission) => boolean;
}

export class NoCompanyAccessError extends Error {}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Configure axios
axios.defaults.baseURL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api";
axios.defaults.withCredentials = true;

// Add request interceptor to include token in Authorization header
axios.interceptors.request.use(
  (config) => {
    const token = getSessionToken();
    const url = new URL(config.url?.replace(/^\/(?!\/)/, '') || '', `${config.baseURL?.replace(/\/$/, '')}/`).href;
    if (token && isConfiguredApiUrl(url)) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Check authentication status on mount
  useEffect(() => {
    checkAuthStatus();
  }, []);

  const checkAuthStatus = async (): Promise<boolean> => {
    setLoading(true);
    try {
      
      const response = await axios.get("/auth/me");
      
      if (response.data.user?.companyAccess) {
        setUser(response.data.user);
        return true;
      }
      // Shop owners and shop employees have no business in the company dashboard.
      clearSessionToken();
      queryClient.clear();
      socketService.disconnect();
      setUser(null);
      return false;
    } catch (err) {
      logger.error("Auth check failed");
      clearSessionToken();
      queryClient.clear();
      socketService.disconnect();
      setUser(null);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const login = async (email: string, password: string, userType: "ADMIN" | "EMPLOYEE" | "CUSTOMER") => {
    setLoading(true);
    try {
      const response = await axios.post("/auth/login", {
        email,
        password,
        userType,
      });
      
      if (!response.data.user?.companyAccess) {
        await axios.post("/auth/logout").catch(() => undefined);
        throw new NoCompanyAccessError(
          "This account has no company staff access. Shop employees should use the Paymi app."
        );
      }

      // Keep bearer credentials in memory; HttpOnly cookies restore same-site sessions.
      if (response.data.token) {
        setSessionToken(response.data.token);
      }
      
      
      queryClient.clear();
      socketService.disconnect();
      setUser(response.data.user);
    } catch (err) {
      logger.error("Login failed");
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await axios.post("/auth/logout");
      queryClient.clear();
      socketService.disconnect();
      // Erase in-memory credentials
      clearSessionToken();
      setUser(null);
      window.location.href = "/login";
    } catch (err) {
      logger.error("Logout failed");
      queryClient.clear();
      socketService.disconnect();
      // Clear local state even when the server cannot confirm logout
      clearSessionToken();
      setUser(null);
      window.location.href = "/login";
    } finally {
      setLoading(false);
    }
  };

  const can = (permission: CompanyPermission) =>
    !!user?.companyAccess?.permissions?.includes(permission);

  return (
    <AuthContext.Provider value={{ user, login, logout, loading, checkAuthStatus, can }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
