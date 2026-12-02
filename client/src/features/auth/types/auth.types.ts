export type UserRole = 'PARTICULAR' | 'VETERINARIA' | 'INSTITUCION' | 'ADMIN';

export type InstitutionalVerificationStatus = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';

export interface InstitutionalProfile {
  id: string;
  userId: string;
  legalName: string;
  cuit: string;
  verificationStatus: InstitutionalVerificationStatus;
  verificationNotes?: string | null;
  verifiedAt?: string | null;
  documentUrl?: string | null;
  websiteUrl?: string | null;
  instagramUrl?: string | null;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone?: string | null;
  province?: string;
  city?: string;
  address?: string | null;
  avatarUrl?: string | null;
  isEmailVerified: boolean;
  createdAt?: string;
  updatedAt?: string;
  institutionalProfile?: InstitutionalProfile | null;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    isEmailVerified: boolean;
    avatarUrl: string | null;
  };
}

export interface RegisterCredentials {
  email: string;
  password: string;
  name: string;
  role: 'PARTICULAR' | 'VETERINARIA' | 'INSTITUCION';
  province: string;
  city: string;
  phone?: string;
}

export interface RegisterResponse {
  message: string;
  userId: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}
