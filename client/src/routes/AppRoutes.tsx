import React, { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { MainLayout } from '@/layouts/MainLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { ProtectedRoute } from './ProtectedRoute';
import { RoleGuard } from './RoleGuard';

// Páginas: la de inicio va en el bundle principal; el resto se descarga bajo demanda
import { HomePage } from '@/pages/HomePage';
import { PageLoader } from '@/components/feedback/PageLoader';
import { loadCatalogPage } from '@/features/exploration/hooks/usePrefetchCatalog';

const CatalogPage = lazy(loadCatalogPage);
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'));
const ProfilePage = lazy(() => import('@/pages/auth/ProfilePage'));
const OAuthSuccessPage = lazy(() => import('@/pages/auth/OAuthSuccessPage'));
const VerifyEmailPage = lazy(() => import('@/pages/auth/VerifyEmailPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'));
const ContactPage = lazy(() => import('@/pages/ContactPage'));
const CreatePetPage = lazy(() => import('@/pages/pets/CreatePetPage'));
const EditPetPage = lazy(() => import('@/pages/pets/EditPetPage'));
const PetDetailPage = lazy(() => import('@/pages/pets/PetDetailPage'));
const MyPublicationsPage = lazy(() => import('@/pages/pets/MyPublicationsPage'));
const ApplicationsInboxPage = lazy(() => import('@/pages/adoptions/ApplicationsInboxPage'));
const TrackingPage = lazy(() => import('@/pages/tracking/TrackingPage'));
const AdminDashboardPage = lazy(() => import('@/pages/admin/AdminDashboardPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

/**
 * Enrutador principal de la aplicación Cumpa (React Router v6).
 * Estructura jerárquica con Layouts compartidos y control de acceso (RBAC).
 */
export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageLoader />}>
    <Routes>
      {/* 1. Rutas con AuthLayout (Autenticación / Registro / OAuth Callback / Verificación) */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/registro" element={<RegisterPage />} />
        <Route path="/recuperar-clave" element={<ForgotPasswordPage />} />
        <Route path="/olvide-clave" element={<ForgotPasswordPage />} />
        <Route path="/restablecer-clave" element={<ResetPasswordPage />} />
        <Route path="/restablecer-clave/:token" element={<ResetPasswordPage />} />
        <Route path="/verificar-cuenta" element={<VerifyEmailPage />} />
        <Route path="/verificar-cuenta/:token" element={<VerifyEmailPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
        <Route path="/oauth-success" element={<OAuthSuccessPage />} />
        <Route path="/auth/callback" element={<OAuthSuccessPage />} />
      </Route>

      {/* 2. Rutas con MainLayout (Navegación general) */}
      <Route element={<MainLayout />}>
        {/* Rutas Públicas */}
        <Route path="/" element={<HomePage />} />
        <Route path="/explorar" element={<CatalogPage />} />
        <Route path="/mascotas/:id" element={<PetDetailPage />} />
        <Route path="/contacto" element={<ContactPage />} />

        {/* Rutas Protegidas Comunes (Exigen sesión activa con JWT) */}
        <Route element={<ProtectedRoute />}>
          <Route path="/perfil" element={<ProfilePage />} />
          <Route path="/publicar" element={<CreatePetPage />} />
          <Route path="/mis-publicaciones" element={<MyPublicationsPage />} />
          <Route path="/mis-publicaciones/:id/editar" element={<EditPetPage />} />
          <Route path="/solicitudes" element={<ApplicationsInboxPage />} />
          <Route path="/seguimientos" element={<TrackingPage />} />

          {/* Rutas Exclusivas de Administración (Role: ADMIN) */}
          <Route element={<RoleGuard allowedRoles={['ADMIN']} />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/instituciones" element={<AdminDashboardPage />} />
            <Route path="/admin/reportes" element={<AdminDashboardPage />} />
          </Route>
        </Route>

        {/* Ruta comodín 404 */}
        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </Suspense>
  );
};

export default AppRoutes;
