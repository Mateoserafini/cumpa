import React, { useState } from 'react';
import { usePetSearch } from '@/features/exploration/hooks/usePetSearch';
import { PetCatalog } from '@/features/exploration/components/PetCatalog';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/feedback/Alert';
import { Search, RotateCcw } from 'lucide-react';
import type {
  AnimalSpecies,
  AnimalModality,
  AnimalSize,
  AnimalSex,
  AnimalAgeCategory,
} from '@/features/exploration/types/exploration.types';

export const CatalogPage: React.FC = () => {
  const {
    animals,
    isLoading,
    error,
    pagination,
    filters,
    setPage,
    updateFilters,
    clearFilters,
    fetchAnimals,
  } = usePetSearch({ autoFetch: true });

  const [searchTerm, setSearchTerm] = useState(filters.search || '');
  const [provinceTerm, setProvinceTerm] = useState(filters.province || '');

  const hasActiveFilters = Boolean(
    filters.species ||
      filters.modality ||
      filters.search ||
      filters.size ||
      filters.sex ||
      filters.ageCategory ||
      filters.vaccinated ||
      filters.dewormed ||
      filters.castrated ||
      filters.province
  );

  const applyProvinceFilter = () => {
    const nextProvince = provinceTerm.trim() || undefined;
    if (nextProvince !== filters.province) {
      updateFilters({ province: nextProvince });
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateFilters({
      search: searchTerm.trim() || undefined,
      province: provinceTerm.trim() || undefined,
    });
  };

  const handleSpeciesChange = (species?: AnimalSpecies) => {
    updateFilters({ species });
  };

  const handleModalityChange = (modality?: AnimalModality) => {
    updateFilters({ modality });
  };

  const handleReset = () => {
    setSearchTerm('');
    setProvinceTerm('');
    clearFilters();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="mb-8 space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-xs font-semibold uppercase tracking-wider">
          🐾 Catálogo General
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Explorar Mascotas en Adopción
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
          Conectate con animales rescatados por particulares y refugios verificados. Filtrá por especie, tamaño y modalidad de tránsito o adopción definitiva.
        </p>
      </div>

      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs mb-8 space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Input
              id="search"
              name="search"
              type="text"
              placeholder="Buscar por nombre, raza o descripción..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="submit"
              variant="primary"
              size="md"
              leftIcon={<Search className="w-4 h-4" />}
            >
              Buscar
            </Button>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={handleReset}
                leftIcon={<RotateCcw className="w-4 h-4" />}
                title="Limpiar filtros"
              >
                Limpiar
              </Button>
            )}
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-400 uppercase tracking-wider mr-1">
              Especie:
            </span>
            <button
              type="button"
              onClick={() => handleSpeciesChange(undefined)}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                !filters.species
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => handleSpeciesChange('PERRO')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filters.species === 'PERRO'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              🐶 Perros
            </button>
            <button
              type="button"
              onClick={() => handleSpeciesChange('GATO')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filters.species === 'GATO'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              🐱 Gatos
            </button>
            <button
              type="button"
              onClick={() => handleSpeciesChange('OTRO')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filters.species === 'OTRO'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              🐾 Otros
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-400 uppercase tracking-wider mr-1">
              Modalidad:
            </span>
            <button
              type="button"
              onClick={() => handleModalityChange(undefined)}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                !filters.modality
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => handleModalityChange('ADOPCION_DEFINITIVA')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filters.modality === 'ADOPCION_DEFINITIVA'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Adopción Definitiva
            </button>
            <button
              type="button"
              onClick={() => handleModalityChange('TRANSITO_TEMPORARIO')}
              className={`px-3 py-1 rounded-lg font-medium transition ${
                filters.modality === 'TRANSITO_TEMPORARIO'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Hogar de Tránsito
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-400 uppercase tracking-wider">Tamaño</span>
            <select
              aria-label="Filtrar por tamaño"
              value={filters.size || ''}
              onChange={(e) =>
                updateFilters({ size: (e.target.value as AnimalSize) || undefined })
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-200"
            >
              <option value="">Todos</option>
              <option value="CHICO">Chico</option>
              <option value="MEDIANO">Mediano</option>
              <option value="GRANDE">Grande</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-400 uppercase tracking-wider">Sexo</span>
            <select
              aria-label="Filtrar por sexo"
              value={filters.sex || ''}
              onChange={(e) =>
                updateFilters({ sex: (e.target.value as AnimalSex) || undefined })
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-200"
            >
              <option value="">Todos</option>
              <option value="MACHO">Macho</option>
              <option value="HEMBRA">Hembra</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-400 uppercase tracking-wider">Edad</span>
            <select
              aria-label="Filtrar por edad"
              value={filters.ageCategory || ''}
              onChange={(e) =>
                updateFilters({
                  ageCategory: (e.target.value as AnimalAgeCategory) || undefined,
                })
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-200"
            >
              <option value="">Todas</option>
              <option value="CACHORRO">Cachorro</option>
              <option value="JOVEN">Joven</option>
              <option value="ADULTO">Adulto</option>
              <option value="SENIOR">Senior</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-400 uppercase tracking-wider">Provincia</span>
            <input
              type="text"
              aria-label="Filtrar por provincia"
              placeholder="Ej: Buenos Aires, Córdoba..."
              value={provinceTerm}
              onChange={(e) => setProvinceTerm(e.target.value)}
              onBlur={applyProvinceFilter}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyProvinceFilter();
                }
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 text-xs">
          <span className="font-semibold text-slate-400 uppercase tracking-wider mr-1">
            Estado sanitario:
          </span>
          {(
            [
              { key: 'vaccinated', label: 'Vacunado' },
              { key: 'dewormed', label: 'Desparasitado' },
              { key: 'castrated', label: 'Castrado' },
            ] as const
          ).map(({ key, label }) => {
            const isChecked = filters[key] === 'true';
            return (
              <label
                key={key}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium border cursor-pointer transition ${
                  isChecked
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) =>
                    updateFilters({ [key]: e.target.checked ? 'true' : undefined })
                  }
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>{label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="mb-8">
          <Alert
            variant="error"
            title="Error al consultar el catálogo"
            onClose={() => fetchAnimals()}
          >
            {error}
          </Alert>
        </div>
      )}

      <PetCatalog
        animals={animals}
        isLoading={isLoading}
        pagination={pagination}
        onPageChange={setPage}
        onResetFilters={handleReset}
      />
    </div>
  );
};

export default CatalogPage;
