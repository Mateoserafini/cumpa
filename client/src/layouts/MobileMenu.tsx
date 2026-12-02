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
  X,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { toSafeExternalUrl } from '@/utils/url';
import type { User } from '@/features/auth/types/auth.types';

export const MOBILE_MENU_ID = 'cumpa-mobile-menu';

interface HamburgerButtonProps {
  isOpen: boolean;
  onToggle: () => void;
  buttonRef?: React.RefObject<HTMLButtonElement>;
}

/**
 * Botón hamburguesa clásico: tres barras que se transforman en una "X" al abrir.
 * Área táctil de 44×44 px (recomendación de accesibilidad para pantallas táctiles).
 */
export const HamburgerButton: React.FC<HamburgerButtonProps> = ({
  isOpen,
  onToggle,
  buttonRef,
}) => {
  const bar =
    'absolute left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-current transition-all duration-300 ease-out motion-reduce:transition-none';
  return (
    <button
      ref={buttonRef}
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
      <span
        aria-hidden="true"
        className={cn(bar, isOpen ? 'top-1/2 -translate-y-1/2 rotate-45' : 'top-[14px]')}
      />
      <span
        aria-hidden="true"
        className={cn(bar, 'top-1/2 -translate-y-1/2', isOpen ? 'opacity-0 scale-x-0' : 'opacity-100')}
      />
      <span
        aria-hidden="true"
        className={cn(bar, isOpen ? 'top-1/2 -translate-y-1/2 -rotate-45' : 'bottom-[14px]')}
      />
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
  returnFocusRef?: React.RefObject<HTMLButtonElement>;
}

const itemClasses = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex w-full items-center gap-3 rounded-xl px-4 py-3 text-base font-medium transition-colors',
    isActive
      ? 'bg-brand-50 text-brand-700 font-semibold'
      : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
  );

/**
 * Drawer lateral deslizable para navegación mobile (estándar app nativa/web moderna):
 * - Renderizado en Portal para evitar clipping del backdrop-blur del header.
 * - Backdrop full-screen con cierre al tocar afuera, Escape o resize a escritorio (md+).
 * - Tarjeta de usuario con avatar saneado, CTA Publicar Mascota, lista vertical con íconos y footer fijo.
 */
export const MobileMenu: React.FC<MobileMenuProps> = ({
  isOpen,
  onClose,
  isAuthenticated,
  isAdmin,
  canPublish,
  user,
  onLogout,
  returnFocusRef,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  // Escape para cerrar, bloqueo de scroll, cierre automático al pasar a desktop y manejo de foco
  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        returnFocusRef?.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 768px)')
        : null;
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) onClose();
    };
    mediaQuery?.addEventListener?.('change', handleMediaChange);

    closeButtonRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      mediaQuery?.removeEventListener?.('change', handleMediaChange);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, onClose, returnFocusRef]);

  if (!isOpen) return null;

  const roleLabel = user?.role === 'PARTICULAR' ? 'Adoptante' : user?.role;
  const safeAvatarUrl = toSafeExternalUrl(user?.avatarUrl);

  return createPortal(
    <div className="md:hidden">
      {/* Backdrop full-screen: tocarlo cierra el drawer */}
      <div
        data-testid="mobile-menu-overlay"
        className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-[1px] transition-opacity animate-fadeIn motion-reduce:animate-none"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer lateral deslizable */}
      <div
        id={MOBILE_MENU_ID}
        role="dialog"
        aria-modal="true"
        aria-label="Menú de navegación"
        className="fixed inset-y-0 left-0 z-50 flex w-[85vw] max-w-xs flex-col bg-white shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none"
      >
        {/* Cabecera del Drawer */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
          <Link to="/" onClick={onClose} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-lg text-white shadow-xs">
              🐾
            </div>
            <div className="flex flex-col">
              <span className="text-lg font-bold leading-none tracking-tight text-slate-900">
                Cumpa
              </span>
              <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Adopción Responsable
              </span>
            </div>
          </Link>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú lateral"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Contenido scrolleable */}
        <nav
          aria-label="Menú principal"
          className="flex flex-1 flex-col overflow-y-auto px-4 pb-6 pt-4"
        >
          {isAuthenticated && user && (
            <Link
              to="/perfil"
              onClick={onClose}
              className="mb-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 transition hover:bg-slate-100"
            >
              {safeAvatarUrl ? (
                <img
                  src={safeAvatarUrl}
                  alt={user.name}
                  className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-brand-100"
                />
              ) : (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-base font-bold uppercase text-brand-700">
                  {user.name?.[0] ?? <UserIcon className="h-5 w-5" />}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {user.name}
                </span>
                <span className="block truncate text-xs text-slate-500">{user.email}</span>
                <span className="mt-1 inline-block rounded-md bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">
                  {roleLabel}
                </span>
              </span>
            </Link>
          )}

          {isAuthenticated && canPublish && (
            <Link
              to="/publicar"
              onClick={onClose}
              className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.99]"
            >
              <PlusCircle className="h-5 w-5" aria-hidden="true" />
              Publicar Mascota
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
                  <li className="mt-1 border-t border-slate-100 pt-2">
                    <NavLink
                      to="/admin"
                      onClick={onClose}
                      className={({ isActive }) =>
                        cn(
                          'flex w-full items-center gap-3 rounded-xl px-4 py-3 text-base font-medium transition-colors',
                          isActive
                            ? 'bg-purple-50 text-purple-700 font-semibold'
                            : 'text-purple-700 hover:bg-purple-50'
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

            <li className="mt-1 border-t border-slate-100 pt-2">
              <NavLink to="/contacto" className={itemClasses} onClick={onClose}>
                <Mail className="h-5 w-5 shrink-0" aria-hidden="true" />
                Contacto y Soporte
              </NavLink>
            </li>
          </ul>

          {/* Footer pegado abajo */}
          <div className="mt-auto flex flex-col gap-2 border-t border-slate-100 pt-4">
            {isAuthenticated ? (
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
      </div>
    </div>,
    document.body
  );
};

export default MobileMenu;
