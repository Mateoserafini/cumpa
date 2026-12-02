import { ENV } from '@/config/env.config';

export const OAUTH_NONCE_KEY = 'cumpa_oauth_nonce';

export function generateOAuthNonce(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildGoogleAuthUrl(role?: string): string {
  const nonce = generateOAuthNonce();
  try {
    sessionStorage.setItem(OAUTH_NONCE_KEY, nonce);
  } catch {
    // Sin sessionStorage el login con Google no podrá validarse y fallará de forma segura
  }
  const params = new URLSearchParams({ nonce });
  if (role) params.set('role', role);
  return `${ENV.API_URL}/auth/google?${params.toString()}`;
}

export function consumeOAuthNonce(received: string | null | undefined): boolean {
  let expected: string | null = null;
  try {
    expected = sessionStorage.getItem(OAUTH_NONCE_KEY);
    sessionStorage.removeItem(OAUTH_NONCE_KEY);
  } catch {
    return false;
  }
  return Boolean(expected && received && expected === received);
}
