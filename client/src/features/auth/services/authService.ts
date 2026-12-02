import { apiClient } from '@/services/apiClient';
import { ENDPOINTS } from '@/services/endpoints';
import { storage } from '@/utils/storage';
import type {
  AuthResponse,
  LoginCredentials,
  RegisterCredentials,
  RegisterResponse,
  User,
  ResetPasswordRequest,
} from '../types/auth.types';

export const authService = {
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const response = await apiClient.post<AuthResponse>(
      ENDPOINTS.AUTH.LOGIN,
      credentials
    );
    const data = response.data;
    if (data.token) {
      storage.setToken(data.token);
    }
    return data;
  },

  async register(data: RegisterCredentials): Promise<RegisterResponse> {
    const response = await apiClient.post<RegisterResponse>(
      ENDPOINTS.AUTH.REGISTER,
      data
    );
    return response.data;
  },

  async getMe(): Promise<User> {
    const response = await apiClient.get<User>(ENDPOINTS.AUTH.ME);
    return response.data;
  },

  logout(): void {
    storage.removeToken();
  },

  async resendVerification(email: string): Promise<{ message: string }> {
    const response = await apiClient.post<{ message: string }>(
      ENDPOINTS.AUTH.RESEND_VERIFICATION,
      { email }
    );
    return response.data;
  },

  async verifyEmail(token: string): Promise<{ message: string; verified: boolean }> {
    const response = await apiClient.get<{ message: string; verified: boolean }>(
      ENDPOINTS.AUTH.VERIFY_EMAIL(token)
    );
    return response.data;
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    const response = await apiClient.post<{ message: string }>(
      ENDPOINTS.AUTH.FORGOT_PASSWORD,
      { email }
    );
    return response.data;
  },

  async resetPassword(data: ResetPasswordRequest): Promise<{ message: string }> {
    const response = await apiClient.post<{ message: string }>(
      ENDPOINTS.AUTH.RESET_PASSWORD,
      data
    );
    return response.data;
  },
};

export default authService;
