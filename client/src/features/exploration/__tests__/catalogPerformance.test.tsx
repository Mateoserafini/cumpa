import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, renderHook, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { apiClient } from '@/services/apiClient';
import {
  explorationService,
  __resetCatalogCache,
  DEFAULT_CATALOG_PARAMS,
} from '@/features/exploration/services/explorationService';
import { prefetchCatalog, __resetPrefetchState, PREFETCH_IMAGE_COUNT } from '@/features/exploration/hooks/usePrefetchCatalog';
import { usePetSearch } from '@/features/exploration/hooks/usePetSearch';
import { PetCard } from '@/features/exploration/components/PetCard';
import { PetCatalog } from '@/features/exploration/components/PetCatalog';
import { CatalogPage } from '@/pages/exploration/CatalogPage';
import {
  optimizeImageUrl,
  buildSrcSet,
  preloadImage,
  __resetPreloadedImages,
  CARD_IMAGE_WIDTH,
} from '@/utils/image';
import type { AnimalSummary, PaginatedAnimalsResponse } from '@/features/exploration/types/exploration.types';

vi.mock('@/services/apiClient', () => ({
  apiClient: { get: vi.fn() },
}));

const CLOUDINARY = 'https://res.cloudinary.com/demo/image/upload/v1712/cumpa/animales/abc.jpg';
const UNSPLASH = 'https://images.unsplash.com/photo-1511044568932?q=80&w=800&h=600&auto=format&fit=crop';

function animal(id: string, mainImage: string | null): AnimalSummary {
  return {
    id,
    name: `Animal ${id}`,
    species: 'PERRO',
    sex: 'MACHO',
    size: 'MEDIANO',
    ageCategory: 'ADULTO',
    modality: 'ADOPCION_DEFINITIVA',
    status: 'DISPONIBLE',
    province: 'Buenos Aires',
    city: 'La Plata',
    mainImage,
    createdAt: '2026-11-01T00:00:00Z',
    publisher: { id: 'p1', name: 'Refugio', role: 'INSTITUCION', isVerifiedInstitution: true },
  };
}

function page(animals: AnimalSummary[], pageNumber = 1): PaginatedAnimalsResponse {
  return { total: animals.length, totalPages: 1, page: pageNumber, limit: 12, data: animals };
}

const loadedImages: string[] = [];
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  decoding = '';
  set src(value: string) {
    loadedImages.push(value);
    setTimeout(() => this.onload?.(), 0);
  }
}

beforeEach(() => {
  __resetCatalogCache();
  __resetPrefetchState();
  __resetPreloadedImages();
  loadedImages.length = 0;
  vi.stubGlobal('Image', FakeImage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('optimizeImageUrl / buildSrcSet', () => {
  it('pide a Cloudinary la imagen redimensionada, comprimida y en formato moderno', () => {
    expect(optimizeImageUrl(CLOUDINARY, 640)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v1712/cumpa/animales/abc.jpg'
    );
  });

  it('respeta las URLs de Cloudinary que ya traen transformaciones', () => {
    const transformed = 'https://res.cloudinary.com/demo/image/upload/w_300,c_fill/v1/x.jpg';
    expect(optimizeImageUrl(transformed, 640)).toBe(transformed);
  });

  it('ajusta ancho, alto proporcional, calidad y formato en Unsplash', () => {
    const url = new URL(optimizeImageUrl(UNSPLASH, 640));
    expect(url.searchParams.get('w')).toBe('640');
    expect(url.searchParams.get('h')).toBe('480');
    expect(url.searchParams.get('q')).toBe('70');
    expect(url.searchParams.get('auto')).toBe('format');
  });

  it('deja intactas las URLs de otros orígenes o inválidas', () => {
    expect(optimizeImageUrl('https://example.com/foto.jpg', 640)).toBe('https://example.com/foto.jpg');
    expect(optimizeImageUrl('no-es-url', 640)).toBe('no-es-url');
    expect(optimizeImageUrl(null, 640)).toBe('');
  });

  it('genera un srcset con varias resoluciones solo para CDNs que lo soportan', () => {
    const srcset = buildSrcSet(CLOUDINARY)!;
    expect(srcset.split(', ')).toHaveLength(5);
    expect(srcset).toContain('w_320/');
    expect(srcset).toContain(' 1200w');
    expect(buildSrcSet('https://example.com/foto.jpg')).toBeUndefined();
  });

  it('preloadImage descarga cada URL una sola vez', async () => {
    await Promise.all([preloadImage('https://cdn/x.jpg'), preloadImage('https://cdn/x.jpg')]);
    expect(loadedImages).toEqual(['https://cdn/x.jpg']);
  });
});

describe('PetCard', () => {
  it('usa la imagen optimizada con srcset, dimensiones fijas y carga diferida por defecto', () => {
    render(
      <MemoryRouter>
        <PetCard animal={animal('a1', CLOUDINARY)} />
      </MemoryRouter>
    );
    const img = screen.getByRole('img', { name: /Foto de Animal a1/ });
    expect(img).toHaveAttribute('src', optimizeImageUrl(CLOUDINARY, CARD_IMAGE_WIDTH));
    expect(img).toHaveAttribute('srcset');
    expect(img).toHaveAttribute('width', String(CARD_IMAGE_WIDTH));
    expect(img).toHaveAttribute('height', '480');
    expect(img).toHaveAttribute('loading', 'lazy');
  });

  it('las primeras tarjetas cargan con prioridad alta', () => {
    render(
      <MemoryRouter>
        <PetCard animal={animal('a1', CLOUDINARY)} priority />
      </MemoryRouter>
    );
    const img = screen.getByRole('img', { name: /Foto de Animal a1/ });
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('fetchpriority', 'high');
  });

  it('toda la tarjeta es clickeable y navega al detalle de la mascota', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/explorar']}>
        <Routes>
          <Route path="/explorar" element={<PetCard animal={animal('a1', CLOUDINARY)} />} />
          <Route path="/mascotas/:id" element={<p>Detalle de la mascota</p>} />
        </Routes>
      </MemoryRouter>
    );
    const link = screen.getByRole('link', { name: 'Conocer a Animal a1' });
    expect(link).toHaveAttribute('href', '/mascotas/a1');
    expect(link.className).toContain('after:absolute');
    expect(link.className).toContain('after:inset-0');
    expect(link.closest('div.group')).toHaveClass('relative', 'cursor-pointer');
    expect(screen.getAllByRole('link')).toHaveLength(1);

    await user.click(link);
    expect(screen.getByText('Detalle de la mascota')).toBeInTheDocument();
  });
});

describe('Caché del catálogo', () => {
  it('reutiliza la petición en curso y la respuesta cacheada', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: page([animal('a1', null)]) });

    const [r1, r2] = await Promise.all([
      explorationService.getAnimals(DEFAULT_CATALOG_PARAMS),
      explorationService.getAnimals({ limit: 12, page: 1 }),
    ]);
    await explorationService.getAnimals(DEFAULT_CATALOG_PARAMS);

    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(r1).toBe(r2);
    expect(explorationService.peekAnimals(DEFAULT_CATALOG_PARAMS)).toBe(r1);
  });

  it('no cachea errores: el siguiente intento vuelve a consultar la API', async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error('Red caída'));
    await expect(explorationService.getAnimals(DEFAULT_CATALOG_PARAMS)).rejects.toThrow('Red caída');

    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: page([]) });
    await explorationService.getAnimals(DEFAULT_CATALOG_PARAMS);
    expect(apiClient.get).toHaveBeenCalledTimes(2);
  });

  it('invalidateCatalog obliga a pedir datos frescos (por ejemplo, tras publicar)', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: page([]) });
    await explorationService.getAnimals(DEFAULT_CATALOG_PARAMS);
    explorationService.invalidateCatalog();
    expect(explorationService.peekAnimals(DEFAULT_CATALOG_PARAMS)).toBeNull();
  });
});

describe('Precarga del catálogo desde el inicio', () => {
  it('descarga la primera página y sus fotos con el mismo tamaño que usan las tarjetas', async () => {
    const animals = Array.from({ length: 10 }, (_, i) => animal(`a${i}`, `${CLOUDINARY.replace('abc', `foto${i}`)}`));
    vi.mocked(apiClient.get).mockResolvedValue({ data: page(animals) });

    await prefetchCatalog();

    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(loadedImages).toHaveLength(PREFETCH_IMAGE_COUNT);
    expect(loadedImages[0]).toBe(optimizeImageUrl(animals[0].mainImage, CARD_IMAGE_WIDTH));

    await prefetchCatalog();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });

  it('respeta el modo "ahorro de datos" del navegador', async () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    await prefetchCatalog();
    expect(apiClient.get).not.toHaveBeenCalled();
    Object.defineProperty(navigator, 'connection', { value: undefined, configurable: true });
  });

  it('al abrir Explorar con el catálogo precargado se muestran los animales al instante, sin otra petición', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: page([animal('a1', null), animal('a2', null)]) });
    await prefetchCatalog();
    vi.mocked(apiClient.get).mockClear();

    const { result } = renderHook(() => usePetSearch({ autoFetch: true }));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.animals.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(apiClient.get).not.toHaveBeenCalled();
  });
});

describe('usePetSearch — condiciones de carrera', () => {
  it('una respuesta lenta de un filtro anterior no pisa los resultados del filtro actual', async () => {
    let resolveSlow: (value: unknown) => void = () => {};
    vi.mocked(apiClient.get)
      .mockResolvedValueOnce({ data: page([animal('inicial', null)]) })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSlow = resolve; }))
      .mockResolvedValueOnce({ data: page([animal('gato', null)]) });

    const { result } = renderHook(() => usePetSearch({ autoFetch: true }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.updateFilters({ species: 'PERRO' }));
    act(() => result.current.updateFilters({ species: 'GATO' }));
    await waitFor(() => expect(result.current.animals.map((a) => a.id)).toEqual(['gato']));

    await act(async () => {
      resolveSlow({ data: page([animal('perro-viejo', null)]) });
      await Promise.resolve();
    });

    expect(result.current.animals.map((a) => a.id)).toEqual(['gato']);
    expect(result.current.filters.species).toBe('GATO');
  });
});

describe('PetCatalog & CatalogPage — paginación, filtros sanitarios y onBlur', () => {
  it('PetCatalog muestra paginación con ventana y flex-wrap cuando hay muchas páginas', () => {
    render(
      <MemoryRouter>
        <PetCatalog
          animals={[animal('a1', null)]}
          isLoading={false}
          pagination={{ total: 120, totalPages: 12, page: 6, limit: 12 }}
          onPageChange={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: '1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '6' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: '8' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '12' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '2' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '10' })).not.toBeInTheDocument();
    expect(screen.getAllByText('...')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '1' }).closest('div')).toHaveClass('flex-wrap', 'justify-center');
  });

  it('CatalogPage aplica filtros sanitarios ("true") y evita reiniciar página en onBlur si provincia no cambió', async () => {
    const user = userEvent.setup();
    vi.mocked(apiClient.get).mockResolvedValue({
      data: { total: 24, totalPages: 2, page: 1, limit: 12, data: [animal('a1', null)] },
    });

    render(
      <MemoryRouter>
        <CatalogPage />
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: '2' }));
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/animals', {
        params: { page: 2, limit: 12 },
      })
    );

    const callsBeforeBlur = vi.mocked(apiClient.get).mock.calls.length;
    const provinceInput = screen.getByLabelText(/Filtrar por provincia/i);
    await user.click(provinceInput);
    await user.tab();
    expect(vi.mocked(apiClient.get).mock.calls.length).toBe(callsBeforeBlur);

    await user.click(screen.getByLabelText(/Vacunado/i));
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/animals', {
        params: { page: 1, limit: 12, vaccinated: 'true' },
      })
    );

    await user.click(screen.getByLabelText(/Desparasitado/i));
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/animals', {
        params: { page: 1, limit: 12, vaccinated: 'true', dewormed: 'true' },
      })
    );

    await user.click(screen.getByLabelText(/Castrado/i));
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/animals', {
        params: { page: 1, limit: 12, vaccinated: 'true', dewormed: 'true', castrated: 'true' },
      })
    );
  });
});
