import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import {
  compressImage,
  prepareImagesForUpload,
  MAX_UPLOAD_TOTAL_BYTES,
  type ImageEncoder,
} from '@/utils/imageCompression';
import { buildGoogleAuthUrl, consumeOAuthNonce, OAUTH_NONCE_KEY } from '@/utils/oauth';
import { resolveApiUrl, ENV } from '@/config/env.config';
import { toSafeImageUrl } from '@/utils/url';
import { storage, AUTH_TOKEN_STORAGE_KEY } from '@/utils/storage';

const mockUseAuth = vi.fn();

vi.mock('@/features/auth/services/authService', () => ({
  authService: {
    login: vi.fn(),
    register: vi.fn(),
    getMe: vi.fn(),
    logout: vi.fn(() => localStorage.removeItem('cumpa_auth_token')),
    resendVerification: vi.fn(),
  },
}));
vi.mock('@/features/adoptions/services/adoptionService', () => ({
  adoptionService: { apply: vi.fn() },
}));
vi.mock('@/features/admin/services/adminService', () => ({
  adminService: {
    getStats: vi.fn(),
    getPendingInstitutions: vi.fn(),
    getReports: vi.fn(),
  },
}));

const MB = 1024 * 1024;
const fileOfSize = (bytes: number, name = 'foto.jpg', type = 'image/jpeg') =>
  new File([new Uint8Array(bytes)], name, { type });

describe('Compresión de fotos antes de subir (límite de 4,5 MB de Vercel)', () => {
  it('reemplaza la foto por la versión comprimida en WebP cuando pesa menos', async () => {
    const encoder: ImageEncoder = vi.fn(async () => new Blob([new Uint8Array(300_000)], { type: 'image/webp' }));
    const result = await compressImage(fileOfSize(4 * MB, 'IMG_2026.jpg'), {}, encoder);
    expect(result.size).toBe(300_000);
    expect(result.type).toBe('image/webp');
    expect(result.name).toBe('IMG_2026.webp');
  });

  it('conserva el original si no puede comprimir o si el resultado pesa más', async () => {
    const original = fileOfSize(200_000);
    expect(await compressImage(original, {}, async () => null)).toBe(original);
    expect(await compressImage(original, {}, async () => new Blob([new Uint8Array(400_000)]))).toBe(original);
  });

  it('no toca archivos que no son imágenes (PDF de constancia)', async () => {
    const pdf = fileOfSize(1 * MB, 'constancia.pdf', 'application/pdf');
    const encoder = vi.fn();
    expect(await compressImage(pdf, {}, encoder as unknown as ImageEncoder)).toBe(pdf);
    expect(encoder).not.toHaveBeenCalled();
  });

  it('cinco fotos de celular (5 MB c/u) terminan dentro del presupuesto total', async () => {
    const encoder: ImageEncoder = async (_file, opts) =>
      new Blob([new Uint8Array(opts.maxDimension >= 1600 ? 1.2 * MB : 600_000)], { type: 'image/webp' });
    const files = Array.from({ length: 5 }, (_, i) => fileOfSize(5 * MB, `foto${i}.jpg`));

    const prepared = await prepareImagesForUpload(files, MAX_UPLOAD_TOTAL_BYTES, encoder);

    const total = prepared.reduce((acc, f) => acc + f.size, 0);
    expect(total).toBeLessThanOrEqual(MAX_UPLOAD_TOTAL_BYTES);
    expect(MAX_UPLOAD_TOTAL_BYTES).toBeLessThan(4.5 * MB);
  });

  it('si ni comprimiendo entra en el límite, informa un error claro en lugar de fallar con "error de red"', async () => {
    const encoder: ImageEncoder = async () => new Blob([new Uint8Array(2 * MB)], { type: 'image/webp' });
    const files = Array.from({ length: 5 }, () => fileOfSize(5 * MB));
    await expect(prepareImagesForUpload(files, MAX_UPLOAD_TOTAL_BYTES, encoder)).rejects.toThrow(/demasiado pesadas/);
  });
});

describe('Login con Google: nonce anti login-CSRF y token en el fragmento', () => {
  it('buildGoogleAuthUrl guarda un nonce aleatorio y lo envía junto al rol', () => {
    const url = new URL(buildGoogleAuthUrl('INSTITUCION'));
    const nonce = sessionStorage.getItem(OAUTH_NONCE_KEY);
    expect(nonce).toMatch(/^[a-f0-9]{48}$/);
    expect(url.searchParams.get('nonce')).toBe(nonce);
    expect(url.searchParams.get('role')).toBe('INSTITUCION');
    expect(buildGoogleAuthUrl()).not.toContain(nonce!);
  });

  it('consumeOAuthNonce solo acepta el nonce propio y es de un solo uso', () => {
    sessionStorage.setItem(OAUTH_NONCE_KEY, 'nonce-propio-123456');
    expect(consumeOAuthNonce('nonce-de-otro')).toBe(false);
    sessionStorage.setItem(OAUTH_NONCE_KEY, 'nonce-propio-123456');
    expect(consumeOAuthNonce('nonce-propio-123456')).toBe(true);
    expect(consumeOAuthNonce('nonce-propio-123456')).toBe(false);
  });

  it('OAuthSuccessPage rechaza un enlace con token ajeno (sin nonce propio) y no guarda la sesión', async () => {
    const { AuthProvider } = await import('@/context/AuthContext');
    const { OAuthSuccessPage } = await import('@/pages/auth/OAuthSuccessPage');
    render(
      <MemoryRouter initialEntries={['/oauth-success#token=jwt-del-atacante&nonce=nonce-del-atacante-1234']}>
        <AuthProvider>
          <Routes>
            <Route path="/oauth-success" element={<OAuthSuccessPage />} />
            <Route path="/login" element={<div>Pantalla de login</div>} />
            <Route path="/" element={<div>Inicio con sesión</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Pantalla de login')).toBeInTheDocument();
    expect(storage.getToken()).toBeNull();
  });

  it('OAuthSuccessPage ya no acepta el token por query string (?token=)', async () => {
    sessionStorage.setItem(OAUTH_NONCE_KEY, 'nonce-ok-123456789');
    const { AuthProvider } = await import('@/context/AuthContext');
    const { OAuthSuccessPage } = await import('@/pages/auth/OAuthSuccessPage');
    render(
      <MemoryRouter initialEntries={['/oauth-success?token=jwt-en-query&nonce=nonce-ok-123456789']}>
        <AuthProvider>
          <Routes>
            <Route path="/oauth-success" element={<OAuthSuccessPage />} />
            <Route path="/login" element={<div>Pantalla de login</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Pantalla de login')).toBeInTheDocument();
    expect(storage.getToken()).toBeNull();
  });
});

describe('Formulario de contacto honesto', () => {
  it('no finge un envío: abre el correo del usuario con la consulta redactada', async () => {
    const { ContactPage, buildSupportMailto, SUPPORT_EMAIL } = await import('@/pages/ContactPage');
    const href = buildSupportMailto({ name: 'Ana', email: 'ana@x.com', subject: 'Denuncias', message: 'Hola equipo de Cumpa' });
    expect(href.startsWith(`mailto:${SUPPORT_EMAIL}?`)).toBe(true);
    const params = new URLSearchParams(href.split('?')[1]);
    expect(params.get('subject')).toBe('[Cumpa] Denuncias');
    expect(params.get('body')).toContain('Hola equipo de Cumpa');
    expect(params.get('body')).toContain('ana@x.com');

    Object.defineProperty(window, 'location', { writable: true, value: { href: 'http://localhost/contacto' } });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ContactPage />
      </MemoryRouter>
    );
    await user.type(screen.getByLabelText(/Tu Nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/Correo Electrónico/i), 'ana@x.com');
    await user.type(screen.getByLabelText(/Mensaje/i), 'Necesito ayuda con mi cuenta.');
    await user.click(screen.getByRole('button', { name: /Enviar mensaje/i }));

    expect(window.location.href.startsWith(`mailto:${SUPPORT_EMAIL}`)).toBe(true);
    expect(screen.queryByText(/Consulta registrada/i)).not.toBeInTheDocument();
  });
});

describe('Postulación: datos de vivienda declarados, nunca asumidos', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ user: { id: 'u9', name: 'Ana', phone: '1122334455' }, isAuthenticated: true });
  });

  async function renderModal() {
    vi.doMock('@/hooks/useAuth', () => ({ useAuth: () => mockUseAuth() }));
    const { AdoptionModal } = await import('@/features/adoptions/components/AdoptionModal');
    const { adoptionService } = await import('@/features/adoptions/services/adoptionService');
    vi.mocked(adoptionService.apply).mockResolvedValue({ message: 'ok', requestId: 'r1', status: 'PENDIENTE' } as never);
    render(
      <MemoryRouter>
        <AdoptionModal isOpen onClose={vi.fn()} animalId="a1" animalName="Luna" defaultModality="ADOPCION_DEFINITIVA" publisherId="p1" />
      </MemoryRouter>
    );
    return adoptionService;
  }

  it('por defecto no declara patio ni permiso del propietario', async () => {
    const service = await renderModal();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Mensaje y Motivación/i), 'Tengo mucho tiempo y amor para darle a Luna.');
    await user.click(screen.getByRole('button', { name: /Enviar Postulación/i }));
    await waitFor(() => expect(service.apply).toHaveBeenCalled());
    const payload = vi.mocked(service.apply).mock.calls[0][0];
    expect(payload.hasYard).toBe(false);
    expect(payload.landlordAllowsPets).toBeUndefined();
  });

  it('envía la respuesta elegida sobre el permiso del propietario', async () => {
    const service = await renderModal();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText(/propietario permite mascotas/i), 'NO');
    await user.type(screen.getByLabelText(/Mensaje y Motivación/i), 'Alquilo y todavía no lo consulté con el dueño.');
    await user.click(screen.getByRole('button', { name: /Enviar Postulación/i }));
    await waitFor(() => expect(service.apply).toHaveBeenCalled());
    expect(vi.mocked(service.apply).mock.calls[0][0].landlordAllowsPets).toBe(false);
  });

  it('se cierra con Escape y se anuncia como diálogo', async () => {
    vi.doMock('@/hooks/useAuth', () => ({ useAuth: () => mockUseAuth() }));
    const { AdoptionModal } = await import('@/features/adoptions/components/AdoptionModal');
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <AdoptionModal isOpen onClose={onClose} animalId="a1" animalName="Luna" defaultModality="ADOPCION_DEFINITIVA" publisherId="p1" />
      </MemoryRouter>
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('limpia isSuccess al cerrar desde Ver Mis Solicitudes (handleClose uniforme)', async () => {
    vi.doMock('@/hooks/useAuth', () => ({ useAuth: () => mockUseAuth() }));
    const { AdoptionModal } = await import('@/features/adoptions/components/AdoptionModal');
    const { adoptionService } = await import('@/features/adoptions/services/adoptionService');
    vi.mocked(adoptionService.apply).mockResolvedValueOnce({ message: 'ok', requestId: 'r1', status: 'PENDIENTE' } as never);
    const onClose = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <AdoptionModal isOpen onClose={onClose} animalId="a1" animalName="Luna" defaultModality="ADOPCION_DEFINITIVA" publisherId="p1" />
      </MemoryRouter>
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Mensaje y Motivación/i), 'Tengo mucho tiempo y amor para darle a Luna.');
    await user.click(screen.getByRole('button', { name: /Enviar Postulación/i }));
    await waitFor(() => expect(screen.getByText(/¡Postulación enviada!/i)).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Ver Mis Solicitudes/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <MemoryRouter>
        <AdoptionModal isOpen onClose={onClose} animalId="a1" animalName="Luna" defaultModality="ADOPCION_DEFINITIVA" publisherId="p1" />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: /Enviar Postulación/i })).toBeInTheDocument();
  });
});

describe('Panel de administración: los errores se muestran', () => {
  it('si fallan las métricas se avisa al admin en lugar de mostrar un panel vacío o la pestaña equivocada', async () => {
    const { adminService } = await import('@/features/admin/services/adminService');
    vi.mocked(adminService.getStats).mockRejectedValue(new Error('Acceso denegado'));
    vi.mocked(adminService.getPendingInstitutions).mockResolvedValue([]);
    vi.mocked(adminService.getReports).mockResolvedValue({ total: 0, totalPages: 1, page: 1, limit: 20, data: [] } as never);
    const { AdminDashboardPage } = await import('@/pages/admin/AdminDashboardPage');

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/No se pudieron cargar las métricas \(Acceso denegado\)/)).toBeInTheDocument();
    expect(screen.getByText(/Las métricas no están disponibles/)).toBeInTheDocument();
    expect(screen.queryByText(/No hay denuncias/i)).not.toBeInTheDocument();
  });
});

describe('Configuración y utilidades', () => {
  it('resolveApiUrl normaliza la URL de la API y usa localhost solo como valor de desarrollo', () => {
    expect(resolveApiUrl({ VITE_API_URL: 'https://api.cumpa.org/' })).toBe('https://api.cumpa.org/api');
    expect(resolveApiUrl({ VITE_API_URL: 'https://api.cumpa.org/api' })).toBe('https://api.cumpa.org/api');
    expect(resolveApiUrl({ VITE_API_BASE_URL: 'https://b.org', VITE_API_URL: 'https://a.org' })).toBe('https://b.org/api');
    expect(resolveApiUrl({})).toBe('http://localhost:3000/api');
    expect(ENV.API_URL).toMatch(/\/api$/);
  });

  it('toSafeImageUrl solo acepta https (sin contenido mixto ni esquemas peligrosos)', () => {
    expect(toSafeImageUrl('https://res.cloudinary.com/x.png')).toBe('https://res.cloudinary.com/x.png');
    expect(toSafeImageUrl('http://tracker.example/pixel.png')).toBeNull();
    expect(toSafeImageUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeImageUrl('data:image/png;base64,AAAA')).toBeNull();
    expect(toSafeImageUrl(null)).toBeNull();
  });
});

describe('Sesión sincronizada entre pestañas', () => {
  it('cerrar sesión en otra pestaña cierra la sesión en esta', async () => {
    const { authService } = await import('@/features/auth/services/authService');
    vi.mocked(authService.getMe).mockResolvedValue({ id: 'u1', email: 'a@b.com', name: 'Ana', role: 'PARTICULAR', isEmailVerified: true });
    localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, 'jwt-valido');

    const { AuthProvider } = await import('@/context/AuthContext');
    const { useAuth } = await vi.importActual<typeof import('@/hooks/useAuth')>('@/hooks/useAuth');
    const Probe = () => {
      const { isAuthenticated } = useAuth();
      return <div>{isAuthenticated ? 'con sesión' : 'sin sesión'}</div>;
    };
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
    expect(await screen.findByText('con sesión')).toBeInTheDocument();

    act(() => {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      window.dispatchEvent(new StorageEvent('storage', { key: AUTH_TOKEN_STORAGE_KEY, newValue: null }));
    });

    expect(await screen.findByText('sin sesión')).toBeInTheDocument();
  });
});
