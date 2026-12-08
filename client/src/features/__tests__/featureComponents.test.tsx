import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ReportModal } from '@/features/admin/components/ReportModal';
import { adminService } from '@/features/admin/services/adminService';
import { PetForm } from '@/features/pets/components/PetForm';
import { petService } from '@/features/pets/services/petService';
import { PublisherInfoCard } from '@/features/pets/components/PublisherInfoCard';
import { CloudinaryUploader } from '@/features/pets/components/CloudinaryUploader';
import { SubmitReportModal } from '@/features/tracking/components/SubmitReportModal';
import { trackingService } from '@/features/tracking/services/trackingService';
import { InstitutionalVerificationModal } from '@/features/auth/components/InstitutionalVerificationModal';
import { usersService } from '@/features/auth/services/usersService';
import * as imageCompression from '@/utils/imageCompression';

vi.mock('@/features/admin/services/adminService', () => ({
  adminService: {
    createReport: vi.fn(),
  },
}));

vi.mock('@/features/pets/services/petService', () => ({
  petService: {
    createAnimal: vi.fn(),
    updateAnimal: vi.fn(),
  },
}));

vi.mock('@/features/tracking/services/trackingService', () => ({
  trackingService: {
    submitMonthlyReport: vi.fn(),
  },
}));

vi.mock('@/features/auth/services/usersService', () => ({
  usersService: {
    submitInstitutionalVerification: vi.fn(),
  },
}));

describe('ReportModal component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not render when closed', () => {
    const { container } = render(
      <ReportModal
        isOpen={false}
        onClose={vi.fn()}
        targetType="ANIMAL"
        targetId="uuid-1"
        targetLabel="Milo"
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('validates minimum 15 characters and submits report successfully', async () => {
    const user = userEvent.setup();
    vi.mocked(adminService.createReport).mockResolvedValueOnce({
      message: 'Denuncia radicada',
      reportId: 'rep-1',
    });

    render(
      <ReportModal
        isOpen
        onClose={vi.fn()}
        targetType="ANIMAL"
        targetId="uuid-animal-1"
        targetLabel="Milo"
      />
    );

    await user.type(screen.getByLabelText(/Detalle de lo ocurrido/i), 'Muy corto');
    await user.click(screen.getByRole('button', { name: /Enviar Denuncia/i }));

    expect(screen.getByText(/al menos 15 caracteres/i)).toBeInTheDocument();
    expect(adminService.createReport).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText(/Motivo/i), 'ESTAFA');
    await user.clear(screen.getByLabelText(/Detalle de lo ocurrido/i));
    await user.type(
      screen.getByLabelText(/Detalle de lo ocurrido/i),
      'Están pidiendo dinero por una adopción que debe ser gratuita.'
    );
    await user.click(screen.getByRole('button', { name: /Enviar Denuncia/i }));

    await waitFor(() =>
      expect(screen.getByText(/¡Denuncia registrada!/i)).toBeInTheDocument()
    );
    expect(adminService.createReport).toHaveBeenCalledWith({
      targetType: 'ANIMAL',
      targetId: 'uuid-animal-1',
      reason: 'ESTAFA',
      description: 'Están pidiendo dinero por una adopción que debe ser gratuita.',
    });
  });

  it('shows API error message when createReport rejects', async () => {
    const user = userEvent.setup();
    vi.mocked(adminService.createReport).mockRejectedValueOnce(
      new Error('No puedes denunciar tu propia publicación.')
    );

    render(
      <ReportModal
        isOpen
        onClose={vi.fn()}
        targetType="ANIMAL"
        targetId="uuid-animal-1"
        targetLabel="Milo"
      />
    );

    await user.type(
      screen.getByLabelText(/Detalle de lo ocurrido/i),
      'Descripción válida con más de quince caracteres.'
    );
    await user.click(screen.getByRole('button', { name: /Enviar Denuncia/i }));

    await waitFor(() =>
      expect(screen.getByText('No puedes denunciar tu propia publicación.')).toBeInTheDocument()
    );
  });
});

describe('PetForm component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates required fields and image requirement in create mode', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PetForm mode="create" />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /Publicar Mascota/i }));

    expect(screen.getByText(/El nombre del animal es obligatorio/i)).toBeInTheDocument();
    expect(screen.getByText(/La descripción es obligatoria/i)).toBeInTheDocument();
    expect(screen.getByText(/Debe adjuntar al menos una fotografía/i)).toBeInTheDocument();
    expect(petService.createAnimal).not.toHaveBeenCalled();
  });

  it('submits updateAnimal in edit mode and sends explicit empty/null values when optional fields are cleared', async () => {
    const user = userEvent.setup();
    vi.mocked(petService.updateAnimal).mockResolvedValueOnce({
      message: 'Publicación actualizada',
      animal: {},
    });

    render(
      <MemoryRouter>
        <PetForm
          mode="edit"
          animalId="animal-123"
          initialData={{
            name: 'Luna',
            species: 'GATO',
            breed: 'Siamés',
            sex: 'HEMBRA',
            size: 'CHICO',
            ageCategory: 'ADULTO',
            approximateAgeMonths: 24,
            description: 'Gata muy cariñosa y tranquila, acostumbrada a vivir en departamento.',
            healthDetails: 'Vacuna triple felina al día',
            isNeutered: true,
            isVaccinated: true,
            isDewormed: true,
            specialNeeds: true,
            specialNeedsDescription: 'Dieta urinaria',
            modality: 'ADOPCION_DEFINITIVA',
            province: 'Buenos Aires',
            city: 'La Plata',
          }}
        />
      </MemoryRouter>
    );

    await user.clear(screen.getByLabelText(/Raza \(Opcional\)/i));
    await user.clear(screen.getByLabelText(/Edad Estimada en Meses/i));
    await user.clear(screen.getByLabelText(/Observaciones de Salud/i));
    await user.click(screen.getByLabelText(/Necesidades Especiales/i));

    await user.click(screen.getByRole('button', { name: /Guardar Cambios/i }));

    await waitFor(() =>
      expect(screen.getByText(/¡Publicación actualizada!/i)).toBeInTheDocument()
    );
    expect(petService.updateAnimal).toHaveBeenCalledWith(
      'animal-123',
      expect.objectContaining({
        name: 'Luna',
        breed: '',
        approximateAgeMonths: null,
        healthDetails: '',
        specialNeeds: false,
        specialNeedsDescription: '',
      })
    );
  });
});

describe('PublisherInfoCard security & formatting', () => {
  it('converts Instagram handle to https URL and strips javascript: XSS links', () => {
    render(
      <PublisherInfoCard
        publisher={{
          id: 'pub-1',
          name: 'Refugio Seguro',
          role: 'INSTITUCION',
          province: 'Córdoba',
          city: 'Córdoba',
          createdAt: '2025-06-01T00:00:00Z',
          institutionalProfile: {
            legalName: 'Asociación Refugio Seguro',
            cuit: '30-71234567-1',
            verificationStatus: 'APROBADA',
            websiteUrl: 'javascript:alert(1)',
            instagramUrl: '@refugio_seguro',
          },
        }}
      />
    );

    expect(screen.queryByRole('link', { name: /Sitio Web/i })).not.toBeInTheDocument();
    const igLink = screen.getByRole('link', { name: /Instagram/i });
    expect(igLink).toHaveAttribute('href', 'https://instagram.com/refugio_seguro');
  });
});

function fakeFile(name: string, type: string, sizeBytes: number): File {
  const file = new File(['contenido'], name, { type });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

describe('Uploaders and InstitutionalVerificationModal limits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('CloudinaryUploader accepts mobile photos up to 15MB, rejects >15MB, and resets input value', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(<CloudinaryUploader images={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    const photo8MB = fakeFile('camara.jpg', 'image/jpeg', 8 * 1024 * 1024);
    await user.upload(input, photo8MB);
    expect(onChange).toHaveBeenCalledWith([photo8MB]);
    expect(input.value).toBe('');

    const photo16MB = fakeFile('pesada.jpg', 'image/jpeg', 16 * 1024 * 1024);
    await user.upload(input, photo16MB);
    expect(screen.getByText(/máximo de 15MB/i)).toBeInTheDocument();
    expect(input.value).toBe('');
  });

  it('SubmitReportModal accepts mobile photos up to 15MB, rejects >15MB, and resets input value', async () => {
    const user = userEvent.setup();
    render(
      <SubmitReportModal
        isOpen
        onClose={vi.fn()}
        followUpId="fu-1"
        monthNumber={1}
        animalName="Milo"
        onSuccess={vi.fn()}
      />
    );
    const input = screen.getByLabelText(/Seleccionar fotografía del reporte/i) as HTMLInputElement;

    const photo16MB = fakeFile('muy-grande.jpg', 'image/jpeg', 16 * 1024 * 1024);
    await user.upload(input, photo16MB);
    expect(screen.getByText(/La imagen no puede superar los 15MB/i)).toBeInTheDocument();
    expect(input.value).toBe('');

    const photo9MB = fakeFile('reporte.jpg', 'image/jpeg', 9 * 1024 * 1024);
    await user.upload(input, photo9MB);
    expect(screen.queryByText(/no puede superar los 15MB/i)).not.toBeInTheDocument();
    expect(input.value).toBe('');
  });

  it('SubmitReportModal accepts drag and drop of a valid photo and rejects unsupported formats', async () => {
    render(
      <SubmitReportModal
        isOpen
        onClose={vi.fn()}
        followUpId="fu-1"
        monthNumber={3}
        animalName="Milo"
        onSuccess={vi.fn()}
      />
    );
    const dropZone = screen.getByText(/Arrastra y suelta una foto aquí/i).closest('label') as HTMLLabelElement;

    const gif = fakeFile('animado.gif', 'image/gif', 200 * 1024);
    fireEvent.dragOver(dropZone, { dataTransfer: { files: [gif] } });
    expect(dropZone.className).toContain('border-brand-600');
    fireEvent.drop(dropZone, { dataTransfer: { files: [gif] } });
    expect(screen.getByText(/Solo se permiten imágenes en formato JPG, PNG o WebP/i)).toBeInTheDocument();
    expect(dropZone.className).not.toContain('border-brand-600');

    const photo = fakeFile('reporte.png', 'image/png', 2 * 1024 * 1024);
    fireEvent.drop(dropZone, { dataTransfer: { files: [photo] } });
    expect(await screen.findByAltText(/Vista previa del reporte/i)).toBeInTheDocument();
    expect(screen.queryByText(/Solo se permiten imágenes/i)).not.toBeInTheDocument();
  });

  it('SubmitReportModal renders its overlay directly in document.body to cover the whole viewport', () => {
    const { container } = render(
      <div style={{ transform: 'translateY(0)' }}>
        <SubmitReportModal
          isOpen
          onClose={vi.fn()}
          followUpId="fu-1"
          monthNumber={1}
          animalName="Milo"
          onSuccess={vi.fn()}
        />
      </div>
    );
    const dialog = screen.getByRole('dialog', { name: /Entrega de reporte mensual/i });
    expect(dialog.parentElement).toBe(document.body);
    expect(container).not.toContainElement(dialog);
  });

  it('InstitutionalVerificationModal compresses image documents and rejects files over 4MB before sending', async () => {
    const user = userEvent.setup();
    const compressedSmall = fakeFile('constancia.webp', 'image/webp', 800 * 1024);
    const compressSpy = vi.spyOn(imageCompression, 'compressImage');
    vi.mocked(usersService.submitInstitutionalVerification).mockResolvedValueOnce({
      message: 'OK',
      profileId: 'inst-1',
      status: 'PENDIENTE',
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();
    render(<InstitutionalVerificationModal isOpen onClose={onClose} onSuccess={onSuccess} />);

    await user.type(screen.getByLabelText(/Razón Social/i), 'Refugio Patitas');
    await user.type(screen.getByLabelText(/CUIT Fiscal/i), '30-71234567-1');
    const fileInput = document.body.querySelector('input[type="file"]') as HTMLInputElement;

    const pdf5MB = fakeFile('estatuto.pdf', 'application/pdf', 5 * 1024 * 1024);
    await user.upload(fileInput, pdf5MB);
    expect(fileInput.value).toBe('');
    await user.click(screen.getByRole('button', { name: /Enviar a Auditoría/i }));
    expect(await screen.findByText(/límite máximo de 4MB/i)).toBeInTheDocument();
    expect(usersService.submitInstitutionalVerification).not.toHaveBeenCalled();

    compressSpy.mockResolvedValueOnce(compressedSmall);
    const rawPhoto7MB = fakeFile('cuit.jpg', 'image/jpeg', 7 * 1024 * 1024);
    await user.upload(fileInput, rawPhoto7MB);
    expect(fileInput.value).toBe('');
    await user.click(screen.getByRole('button', { name: /Enviar a Auditoría/i }));

    await waitFor(() => expect(usersService.submitInstitutionalVerification).toHaveBeenCalledTimes(1));
    expect(compressSpy).toHaveBeenCalledWith(rawPhoto7MB);
    const sentForm = vi.mocked(usersService.submitInstitutionalVerification).mock.calls[0][0];
    expect(sentForm.get('documentFile')).toBe(compressedSmall);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(trackingService.submitMonthlyReport).not.toHaveBeenCalled();
  });
});
