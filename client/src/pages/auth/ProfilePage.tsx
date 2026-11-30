import React, { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/feedback/Alert';
import { InstitutionalVerificationModal } from '@/features/auth/components/InstitutionalVerificationModal';
import { EditProfileModal } from '@/features/auth/components/EditProfileModal';
import { toSafeExternalUrl } from '@/utils/url';
import {
  User as UserIcon,
  Mail,
  Phone,
  MapPin,
  Home,
  ShieldCheck,
  Building2,
  CheckCircle,
  AlertCircle,
  LogOut,
  FileCheck,
  Pencil,
} from 'lucide-react';

export const ProfilePage: React.FC = () => {
  const {
    user,
    logout,
    isAdmin,
    isInstitution,
    isVerifiedInstitution,
    isPendingInstitution,
    isRejectedInstitution,
    refreshUser,
  } = useAuth();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const safeAvatarUrl = toSafeExternalUrl(user?.avatarUrl);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.avatarUrl]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {successMessage && (
        <div className="mb-6">
          <Alert
            variant="success"
            title="Perfil actualizado"
            onClose={() => setSuccessMessage(null)}
          >
            {successMessage}
          </Alert>
        </div>
      )}

      {/* Banner de Bienvenida */}
      <div className="bg-white rounded-2xl shadow-card border border-slate-100 overflow-hidden mb-8">
        <div className="bg-gradient-to-r from-brand-600 to-brand-700 px-6 py-8 text-white flex flex-col sm:flex-row items-center gap-6">
          <div className="w-20 h-20 rounded-2xl bg-white/20 backdrop-blur-md border-2 border-white/40 flex items-center justify-center text-3xl font-extrabold uppercase shadow-inner overflow-hidden shrink-0">
            {safeAvatarUrl && !avatarLoadError ? (
              <img
                src={safeAvatarUrl}
                alt={user?.name || 'Avatar'}
                className="w-full h-full object-cover"
                onError={() => setAvatarLoadError(true)}
              />
            ) : user?.name ? (
              user.name[0]
            ) : (
              <UserIcon className="w-10 h-10" />
            )}
          </div>

          <div className="flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {user?.name}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/20 text-white backdrop-blur-xs">
                {user?.role}
              </span>
            </div>
            <p className="text-brand-100 text-sm flex items-center justify-center sm:justify-start gap-1.5">
              <Mail className="w-4 h-4" /> {user?.email}
            </p>
          </div>

          <Button
            variant="danger"
            size="sm"
            onClick={logout}
            leftIcon={<LogOut className="w-4 h-4" />}
            className="bg-white/10 hover:bg-white/20 border-white/30 text-white shadow-none"
          >
            Cerrar Sesión
          </Button>
        </div>

        {/* Detalles del Perfil */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Información Personal */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">
                  Datos de la Cuenta
                </h3>
                {user && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Pencil className="w-3.5 h-3.5" />}
                    onClick={() => setIsEditModalOpen(true)}
                    className="text-xs py-1 px-3"
                  >
                    Editar Perfil
                  </Button>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <Mail className="w-4 h-4 text-slate-400" />
                  <div className="text-sm">
                    <span className="text-xs text-slate-500 block">Correo Electrónico</span>
                    <span className="font-medium text-slate-900">{user?.email}</span>
                  </div>
                  {user?.isEmailVerified ? (
                    <span className="ml-auto flex items-center gap-1 text-xs text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full">
                      <CheckCircle className="w-3.5 h-3.5" /> Verificado
                    </span>
                  ) : (
                    <span className="ml-auto flex items-center gap-1 text-xs text-amber-600 font-semibold bg-amber-50 px-2 py-0.5 rounded-full">
                      <AlertCircle className="w-3.5 h-3.5" /> Sin verificar
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <Phone className="w-4 h-4 text-slate-400" />
                  <div className="text-sm">
                    <span className="text-xs text-slate-500 block">Teléfono de Contacto</span>
                    <span className="font-medium text-slate-900">
                      {user?.phone || 'No especificado'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  <div className="text-sm">
                    <span className="text-xs text-slate-500 block">Ubicación</span>
                    <span className="font-medium text-slate-900">
                      {user?.city && user?.province
                        ? `${user.city}, ${user.province}`
                        : user?.city || user?.province || 'No especificada'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <Home className="w-4 h-4 text-slate-400" />
                  <div className="text-sm">
                    <span className="text-xs text-slate-500 block">Dirección</span>
                    <span className="font-medium text-slate-900">
                      {user?.address || 'No especificada'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Estado de Personería / Rol */}
            <div className="space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">
                Tipo de Actor y Permisos
              </h3>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-100 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center">
                    {isAdmin ? (
                      <ShieldCheck className="w-5 h-5 text-purple-600" />
                    ) : isInstitution ? (
                      <Building2 className="w-5 h-5 text-blue-600" />
                    ) : (
                      <UserIcon className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">
                      {isAdmin
                        ? 'Administrador General'
                        : isInstitution
                        ? 'Institución Protectora / Veterinaria'
                        : 'Adoptante / Tutor Particular'}
                    </h4>
                    <p className="text-xs text-slate-500">
                      ID de usuario: <span className="font-mono text-[11px]">{user?.id}</span>
                    </p>
                  </div>
                </div>

                {isInstitution && (
                  <div className="pt-3 border-t border-slate-200 text-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Estado de Verificación:</span>
                      {isVerifiedInstitution ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                          <CheckCircle className="w-3.5 h-3.5" /> Personería Aprobada
                        </span>
                      ) : isPendingInstitution ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" /> En Revisión
                        </span>
                      ) : isRejectedInstitution ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" /> Rechazada
                        </span>
                      ) : (
                        <span className="text-rose-600 font-medium">Sin trámite iniciado</span>
                      )}
                    </div>

                    {isPendingInstitution && (
                      <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                        Tu documentación fiscal ya fue recibida y está pendiente de auditoría por el equipo de administración.
                      </p>
                    )}

                    {isRejectedInstitution && user?.institutionalProfile?.verificationNotes && (
                      <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                        <strong>Motivo del rechazo:</strong>{' '}
                        {user.institutionalProfile.verificationNotes}
                      </p>
                    )}

                    {!isVerifiedInstitution && !isPendingInstitution && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full text-xs"
                        leftIcon={<FileCheck className="w-4 h-4" />}
                        onClick={() => setIsModalOpen(true)}
                      >
                        {isRejectedInstitution
                          ? 'Reenviar Documentación CUIT'
                          : 'Iniciar Trámite de Verificación CUIT'}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <InstitutionalVerificationModal
        key={isModalOpen ? 'open' : 'closed'}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          void refreshUser();
        }}
      />

      {user && (
        <EditProfileModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          user={user}
          onSuccess={() => {
            setSuccessMessage('Tus datos de perfil se actualizaron correctamente.');
            void refreshUser();
          }}
        />
      )}
    </div>
  );
};

export default ProfilePage;
