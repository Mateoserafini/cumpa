import React from 'react';
import { Spinner } from '@/components/ui/Spinner';

/** Indicador mientras se descarga el código de una página (React.lazy). */
export const PageLoader: React.FC = () => (
  <div className="flex min-h-[50vh] items-center justify-center">
    <Spinner size="lg" label="Cargando página…" />
  </div>
);

export default PageLoader;
