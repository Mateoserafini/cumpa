import { useAuthContext } from '@/context/AuthContext';

export const useAuth = () => {
  const context = useAuthContext();

  const role = context.user?.role;
  const institutionalStatus = context.user?.institutionalProfile?.verificationStatus;

  return {
    ...context,
    isAdmin: role === 'ADMIN',
    isInstitution: role === 'INSTITUCION' || role === 'VETERINARIA',
    isParticular: role === 'PARTICULAR',
    isVeterinaria: role === 'VETERINARIA',

    isVerifiedInstitution: institutionalStatus === 'APROBADA',
    isPendingInstitution: institutionalStatus === 'PENDIENTE',
    isRejectedInstitution: institutionalStatus === 'RECHAZADA',
  };
};

export default useAuth;
