import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import { authService } from '@/features/auth/services/authService';
import { storage, AUTH_TOKEN_STORAGE_KEY } from '@/utils/storage';
import type {
  User,
  LoginCredentials,
  RegisterCredentials,
  RegisterResponse,
  AuthResponse,
} from '@/features/auth/types/auth.types';

export interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<AuthResponse>;
  register: (data: RegisterCredentials) => Promise<RegisterResponse>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => storage.getToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const sessionVersionRef = useRef(0);

  const logout = useCallback(() => {
    sessionVersionRef.current += 1;
    authService.logout();
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const version = sessionVersionRef.current;
    const currentToken = storage.getToken();
    if (!currentToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return;
    }

    try {
      const currentUser = await authService.getMe();
      if (sessionVersionRef.current !== version) return;
      setUser(currentUser);
      setToken(currentToken);
    } catch (error) {
      if (sessionVersionRef.current !== version) return;
      const status = (error as { status?: number })?.status;
      if (status === 401) {
        console.warn('Sesión no válida o expirada:', error);
        logout();
      } else {
        console.warn('Error transitorio al validar la sesión (se conserva el token):', error);
      }
    } finally {
      if (sessionVersionRef.current === version) {
        setIsLoading(false);
      }
    }
  }, [logout]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      logout();
    };

    window.addEventListener('cumpa:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('cumpa:unauthorized', handleUnauthorized);
    };
  }, [logout]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== AUTH_TOKEN_STORAGE_KEY) return;
      if (!event.newValue) {
        logout();
      } else {
        void refreshUser();
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [logout, refreshUser]);

  const login = async (credentials: LoginCredentials): Promise<AuthResponse> => {
    sessionVersionRef.current += 1;
    setIsLoading(true);
    try {
      const response = await authService.login(credentials);
      sessionVersionRef.current += 1;
      setToken(response.token);
      try {
        const fullProfile = await authService.getMe();
        setUser(fullProfile);
      } catch {
        setUser({
          id: response.user.id,
          email: response.user.email,
          name: response.user.name,
          role: response.user.role,
          isEmailVerified: response.user.isEmailVerified,
          avatarUrl: response.user.avatarUrl,
        });
      }
      return response;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: RegisterCredentials): Promise<RegisterResponse> => {
    return await authService.register(data);
  };

  const value: AuthContextType = {
    user,
    token,
    isAuthenticated: Boolean(token && user),
    isLoading,
    login,
    register,
    logout,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuthContext = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuthContext debe ser utilizado dentro de un AuthProvider');
  }
  return context;
};
