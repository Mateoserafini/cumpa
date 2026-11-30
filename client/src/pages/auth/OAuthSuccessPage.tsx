import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { storage } from '@/utils/storage';
import { consumeOAuthNonce } from '@/utils/oauth';
import { Spinner } from '@/components/ui/Spinner';

/**
 * Destino del login con Google. El backend redirige a /oauth-success#token=...&nonce=...
 * El token viaja en el fragmento (#), que el navegador no envía a ningún servidor.
 */
export const OAuthSuccessPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const hasProcessedRef = useRef(false);

  useEffect(() => {
    if (hasProcessedRef.current) return;
    hasProcessedRef.current = true;

    const fragment = new URLSearchParams(location.hash.replace(/^#/, ''));
    const token = fragment.get('token')?.trim();
    const nonce = fragment.get('nonce');

    // Borrar el token de la barra de direcciones y del historial de inmediato
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    // Solo se acepta un token si el login lo inició esta pestaña (anti login-CSRF)
    const nonceMatches = consumeOAuthNonce(nonce);

    if (token && nonceMatches) {
      storage.setToken(token);
      void refreshUser().then(() => {
        if (storage.getToken()) {
          navigate('/', { replace: true });
        } else {
          navigate('/login?error=oauth_failed', { replace: true });
        }
      });
    } else {
      navigate('/login?error=oauth_failed', { replace: true });
    }
  }, [location.hash, navigate, refreshUser]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 gap-4">
      <Spinner size="xl" variant="brand" />
      <p className="text-sm font-semibold text-slate-700 animate-pulse">
        Finalizando inicio de sesión con Google...
      </p>
    </div>
  );
};

export default OAuthSuccessPage;
