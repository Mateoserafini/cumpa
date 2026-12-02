import React from 'react';
import { Spinner } from '@/components/ui/Spinner';

export const PageLoader: React.FC = () => (
  <div className="flex min-h-[50vh] items-center justify-center">
    <Spinner size="lg" label="Cargando página…" />
  </div>
);

export default PageLoader;
