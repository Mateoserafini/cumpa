import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { HamburgerButton, MobileMenu, MOBILE_MENU_ID } from '@/layouts/MobileMenu';
import type { User } from '@/features/auth/types/auth.types';

const mockUseAuth = vi.fn();
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('@/features/exploration/hooks/usePrefetchCatalog', () => ({
  usePrefetchCatalog: vi.fn(),
  loadCatalogPage: vi.fn(),
}));

const particular: User = {
  id: 'u1',
  email: 'ana@cumpa.org',
  name: 'Ana Pérez',
  role: 'PARTICULAR',
  isEmailVerified: true,
};

function renderMenu(props: Partial<React.ComponentProps<typeof MobileMenu>> = {}) {
  const onClose = vi.fn();
  const onLogout = vi.fn();
  render(
    <MemoryRouter>
      <MobileMenu
        isOpen
        onClose={onClose}
        isAuthenticated={false}
        isAdmin={false}
        canPublish={false}
        user={null}
        onLogout={onLogout}
        {...props}
      />
    </MemoryRouter>
  );
  return { onClose, onLogout };
}

describe('HamburgerButton', () => {
  it('es un botón de 44×44 con tres barras que expone el estado abierto/cerrado', async () => {
    const onToggle = vi.fn();
    const { rerender } = render(<HamburgerButton isOpen={false} onToggle={onToggle} />);

    const button = screen.getByRole('button', { name: 'Abrir menú' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('aria-controls', MOBILE_MENU_ID);
    expect(button.className).toContain('h-11');
    expect(button.className).toContain('w-11');
    expect(button.querySelectorAll('span[aria-hidden="true"]')).toHaveLength(3);

    await userEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<HamburgerButton isOpen onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: 'Cerrar menú' })).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('MobileMenu', () => {
  it('no renderiza nada cuando está cerrado', () => {
    render(
      <MemoryRouter>
        <MobileMenu isOpen={false} onClose={vi.fn()} isAuthenticated={false} isAdmin={false} canPublish={false} user={null} onLogout={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.queryByRole('navigation', { name: 'Menú principal' })).not.toBeInTheDocument();
  });

  it('visitante: muestra los enlaces en columna y los accesos de login y registro', () => {
    renderMenu();
    const nav = screen.getByRole('navigation', { name: 'Menú principal' });
    const links = within(nav).getAllByRole('link').map((l) => l.textContent?.trim());
    expect(links).toEqual(['Inicio', 'Explorar Mascotas', 'Contacto y Soporte', 'Iniciar Sesión', 'Registrarse']);
    within(nav).getAllByRole('listitem').forEach((li) => {
      expect(li.firstElementChild?.className).toContain('w-full');
      expect(li.firstElementChild?.className).toContain('py-3');
    });
  });

  it('usuario autenticado: mantiene todos los accesos, agrega Publicar y permite cerrar sesión', async () => {
    const { onClose, onLogout } = renderMenu({ isAuthenticated: true, user: particular, canPublish: true });
    const nav = screen.getByRole('navigation', { name: 'Menú principal' });

    for (const name of ['Inicio', 'Explorar Mascotas', 'Mis Publicaciones', 'Solicitudes', 'Seguimientos', 'Mi Perfil', 'Publicar Mascota']) {
      expect(within(nav).getByRole('link', { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(within(nav).queryByRole('link', { name: /Panel Administrador/ })).not.toBeInTheDocument();
    expect(within(nav).getByText('Ana Pérez')).toBeInTheDocument();
    const dialog = screen.getByRole('dialog', { name: 'Menú de navegación' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('right-0');
    expect(dialog.className).toContain('z-[60]');
    expect(screen.getByTestId('mobile-menu-overlay').className).toContain('z-50');

    await userEvent.click(within(nav).getByRole('button', { name: /Cerrar Sesión/ }));
    expect(onClose).toHaveBeenCalled();
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('muestra el avatar del usuario en la tarjeta del drawer cuando avatarUrl es seguro y cierra con el botón X', async () => {
    const { onClose } = renderMenu({
      isAuthenticated: true,
      user: { ...particular, avatarUrl: 'https://cdn.example.com/avatar.jpg' },
    });

    const avatar = screen.getByRole('img', { name: 'Ana Pérez' });
    expect(avatar).toHaveAttribute('src', 'https://cdn.example.com/avatar.jpg');

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar menú lateral' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('descarta avatarUrl HTTP no seguro en el drawer mobile', () => {
    renderMenu({
      isAuthenticated: true,
      user: { ...particular, avatarUrl: 'http://cdn.example.com/avatar.jpg' },
    });

    expect(screen.queryByRole('img', { name: 'Ana Pérez' })).not.toBeInTheDocument();
  });

  it('administrador: muestra el acceso al panel', () => {
    renderMenu({ isAuthenticated: true, isAdmin: true, user: { ...particular, role: 'ADMIN' } });
    expect(screen.getByRole('link', { name: /Panel Administrador/ })).toHaveAttribute('href', '/admin');
  });

  it('se cierra con Escape, tocando el fondo o eligiendo un enlace', async () => {
    const { onClose } = renderMenu();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByTestId('mobile-menu-overlay'));
    expect(onClose).toHaveBeenCalledTimes(2);

    await userEvent.click(screen.getByRole('link', { name: /Explorar Mascotas/ }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('bloquea el scroll del fondo mientras está abierto y lo restaura al cerrarse', () => {
    document.body.style.overflow = '';
    const { unmount } = render(
      <MemoryRouter>
        <MobileMenu isOpen onClose={vi.fn()} isAuthenticated={false} isAdmin={false} canPublish={false} user={null} onLogout={vi.fn()} />
      </MemoryRouter>
    );
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});

describe('MainLayout + menú mobile', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({
      user: particular,
      isAuthenticated: true,
      isAdmin: false,
      isInstitution: false,
      logout: vi.fn(),
    });
  });

  it('abre con la hamburguesa y se cierra solo al navegar a otra página', async () => {
    const { MainLayout } = await import('@/layouts/MainLayout');
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<div>Página de inicio</div>} />
            <Route path="/seguimientos" element={<div>Página de seguimientos</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
    const nav = screen.getByRole('navigation', { name: 'Menú principal' });
    await userEvent.click(within(nav).getByRole('link', { name: /Seguimientos/ }));

    expect(await screen.findByText('Página de seguimientos')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Menú principal' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute('aria-expanded', 'false');
  });
});
