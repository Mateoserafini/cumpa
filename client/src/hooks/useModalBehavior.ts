import { useEffect } from 'react';

/**
 * Comportamiento estándar de un modal accesible: cierra con Escape y bloquea el scroll
 * del fondo mientras está abierto.
 */
export function useModalBehavior(isOpen: boolean, onClose: () => void, canClose: boolean = true): void {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && canClose) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, onClose, canClose]);
}

export default useModalBehavior;
