import { ENV } from '@/config/env.config';

/**
 * Protección del login con Google contra "login CSRF".
 *
 * Antes de salir hacia Google se genera un nonce aleatorio que se guarda en sessionStorage
 * (solo esta pestaña lo conoce) y se envía al backend, que lo firma dentro del `state`.
 * Al volver, el backend devuelve el nonce junto al token en el fragmento de la URL y el
 * frontend solo acepta el token si el nonce coincide con el que generó. Así, un enlace
 * armado por un tercero (con su propio token) no puede iniciar sesión en nuestra pestaña.
 */
export const OAUTH_NONCE_KEY = 'cumpa_oauth_nonce';

export function generateOAuthNonce(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Genera y guarda el nonce, y devuelve la URL del backend que inicia el flujo de Google. */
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

/**
 * Compara el nonce recibido con el guardado y lo elimina (uso único).
 * Devuelve true solo si coinciden.
 */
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
