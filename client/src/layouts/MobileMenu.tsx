import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink } from 'react-router-dom';
import {
  Home,
  Search,
  PlusCircle,
  LayoutGrid,
  Inbox,
  CalendarCheck,
  User as UserIcon,
  ShieldAlert,
  LogOut,
  LogIn,
  UserPlus,
  Mail,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import type { User } from '@/features/auth/types/auth.types';

export const MOBILE_MENU_ID = 'cumpa-mobile-menu';

interface HamburgerButtonProps {
  isOpen: boolean;
  onToggle: () => void;
}

/**
 * Botón hamburguesa clásico: tres barras que se transforman en una "X" al abrir.
 * Área táctil de 44×44 px (recomendación de accesibilidad para pantallas táctiles).
 */
export const HamburgerButton: React.FC<HamburgerButtonProps> = ({ isOpen, onToggle }) => {
  const bar = 'absolute left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-current transition-all duration-300 ease-out';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isOpen ? 'Cerrar menú' : 'Abrir menú'}
      aria-expanded={isOpen}
      aria-controls={MOBILE_MENU_ID}
      className={cn(
        'relative inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 transition-colors',
        'hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        isOpen && 'bg-slate-100'
      )}
    >
      <span aria-hidden="true" className={cn(bar, isOpen ? 'top-1/2 -translate-y-1/2 rotate-45' : 'top-[14px]')} />
      <span aria-hidden="true" className={cn(bar, 'top-1/2 -translate-y-1/2', isOpen ? 'opacity-0 scale-x-0' : 'opacity-100')} />
      <span aria-hidden="true" className={cn(bar, isOpen ? 'top-1/2 -translate-y-1/2 -rotate-45' : 'bottom-[14px]')} />
    </button>
  );
};

interface MobileMenuProps {
  isOpen: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
  isAdmin: boolean;
  canPublish: boolean;
  user: User | null;
  onLogout: () => void;
}

const itemClasses = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex w-full items-center gap-3 rounded-xl px-4 py-3 text-base font-medium transition-colors',
    isActive ? 'bg-brand-50 text-brand-700 font-semibold' : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
  );

/**
 * Panel desplegable del menú en mobile: ocupa todo el ancho, muestra los enlaces en columna
 * con íconos y un área táctil cómoda, y se cierra con Escape o tocando fuera.
 */
export const MobileMenu: React.FC<MobileMenuProps> = ({
  isOpen,
  onClose,
  isAuthenticated,
  isAdmin,
  canPublish,
  user,
  onLogout,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);

  // Escape para cerrar y bloqueo del scroll del fondo mientras está abierto
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const roleLabel = user?.role === 'PARTICULAR' ? 'Adoptante' : user?.role;

  // Se renderiza en <body> (portal): el header usa backdrop-blur, que convierte al header en
  // el contenedor de los elementos "fixed" y dejaría al fondo oscuro sin altura.
  return createPortal(
    <div className="md:hidden">
      {/* Fondo oscurecido: tocarlo cierra el menú */}
      <div
        data-testid="mobile-menu-overlay"
        className="fixed inset-x-0 bottom-0 top-16 z-30 bg-slate-900/40 animate-fadeIn"
        onClick={onClose}
        aria-hidden="true"
      />

      <nav
        id={MOBILE_MENU_ID}
        ref={panelRef}
        aria-label="Menú principal"
        className="fixed inset-x-0 top-16 z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-slate-200 bg-white px-4 pb-6 pt-3 shadow-lg animate-slideDown"
      >
        {isAuthenticated && user && (
          <Link
            to="/perfil"
            onClick={onClose}
            className="mb-3 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-base font-bold uppercase text-brand-700">
              {user.name?.[0] ?? <UserIcon className="h-5 w-5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-900">{user.name}</span>
              <span className="block text-xs font-medium uppercase tracking-wide text-slate-500">{roleLabel}</span>
            </span>
          </Link>
        )}

        <ul className="flex flex-col gap-1">
          <li>
            <NavLink to="/" end className={itemClasses} onClick={onClose}>
              <Home className="h-5 w-5 shrink-0" aria-hidden="true" />
              Inicio
            </NavLink>
          </li>
          <li>
            <NavLink to="/explorar" className={itemClasses} onClick={onClose}>
              <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
              Explorar Mascotas
            </NavLink>
          </li>

          {isAuthenticated && (
            <>
              <li>
                <NavLink to="/mis-publicaciones" className={itemClasses} onClick={onClose}>
                  <LayoutGrid className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Mis Publicaciones
                </NavLink>
              </li>
              <li>
                <NavLink to="/solicitudes" className={itemClasses} onClick={onClose}>
                  <Inbox className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Solicitudes
                </NavLink>
              </li>
              <li>
                <NavLink to="/seguimientos" className={itemClasses} onClick={onClose}>
                  <CalendarCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Seguimientos
                </NavLink>
              </li>
              <li>
                <NavLink to="/perfil" className={itemClasses} onClick={onClose}>
                  <UserIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Mi Perfil
                </NavLink>
              </li>
              {isAdmin && (
                <li>
                  <NavLink
                    to="/admin"
                    onClick={onClose}
                    className={({ isActive }) =>
                      cn(
                        'flex w-full items-center gap-3 rounded-xl px-4 py-3 text-base font-medium transition-colors',
                        isActive ? 'bg-purple-50 text-purple-700 font-semibold' : 'text-purple-700 hover:bg-purple-50'
                      )
                    }
                  >
                    <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                    Panel Administrador
                  </NavLink>
                </li>
              )}
            </>
          )}

          <li>
            <NavLink to="/contacto" className={itemClasses} onClick={onClose}>
              <Mail className="h-5 w-5 shrink-0" aria-hidden="true" />
              Contacto y Soporte
            </NavLink>
          </li>
        </ul>

        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
          {isAuthenticated ? (
            <>
              {canPublish && (
                <Link
                  to="/publicar"
                  onClick={onClose}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99]"
                >
                  <PlusCircle className="h-5 w-5" aria-hidden="true" />
                  Publicar Mascota
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-3 text-base font-semibold text-rose-600 transition hover:bg-rose-50 active:scale-[0.99]"
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
                Cerrar Sesión
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                onClick={onClose}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-base font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99]"
              >
                <LogIn className="h-5 w-5" aria-hidden="true" />
                Iniciar Sesión
              </Link>
              <Link
                to="/registro"
                onClick={onClose}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99]"
              >
                <UserPlus className="h-5 w-5" aria-hidden="true" />
                Registrarse
              </Link>
            </>
          )}
        </div>
      </nav>
    </div>,
    document.body
  );
};

export default MobileMenu;
