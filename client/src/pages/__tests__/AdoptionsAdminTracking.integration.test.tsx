import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ApplicationsInboxPage } from '@/pages/adoptions/ApplicationsInboxPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { TrackingPage } from '@/pages/tracking/TrackingPage';
import { adoptionService } from '@/features/adoptions/services/adoptionService';
import { adminService } from '@/features/admin/services/adminService';
import { trackingService } from '@/features/tracking/services/trackingService';

vi.mock('@/features/adoptions/services/adoptionService', () => ({
  adoptionService: {
    getMyApplications: vi.fn(),
    getReceived: vi.fn(),
    getApplicationsByAnimal: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

vi.mock('@/features/admin/services/adminService', () => ({
  adminService: {
    getStats: vi.fn(),
    getPendingInstitutions: vi.fn(),
    getReports: vi.fn(),
    verifyInstitution: vi.fn(),
    resolveReport: vi.fn(),
  },
}));

vi.mock('@/features/tracking/services/trackingService', () => ({
  trackingService: {
    getAsGuardian: vi.fn(),
    getAsAdopter: vi.fn(),
    reviewReport: vi.fn(),
  },
}));

describe('ApplicationsInboxPage integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows Approve/Reject buttons ONLY on Received tab and hides them on Sent tab', async () => {
    const user = userEvent.setup();

    vi.mocked(adoptionService.getReceived).mockResolvedValue([
      {
        id: 'req-received-1',
        animalId: 'pub-animal-1',
        applicantId: 'other-user-1',
        type: 'ADOPCION_DEFINITIVA',
        status: 'PENDIENTE',
        message: 'Tengo casa con parque grande para Rocky.',
        phone: '+5492494000111',
        hasOtherPets: false,
        hasYard: true,
        createdAt: '2026-01-05T00:00:00Z',
        animal: { id: 'pub-animal-1', name: 'Rocky', species: 'PERRO', status: 'DISPONIBLE' },
        applicant: { id: 'other-user-1', name: 'Sofía López', email: 'sofia@cumpa.org' },
      },
    ]);

    vi.mocked(adoptionService.getMyApplications).mockResolvedValue([
      {
        id: 'req-sent-1',
        animalId: 'other-animal-2',
        applicantId: 'me-1',
        type: 'ADOPCION_DEFINITIVA',
        status: 'RECHAZADA',
        rejectionReason: 'Buscamos hogar sin escaleras.',
        message: 'Me encantaría adoptar a Nina.',
        phone: '+5491112345678',
        hasOtherPets: false,
        hasYard: true,
        createdAt: '2026-01-04T00:00:00Z',
        animal: {
          id: 'other-animal-2',
          name: 'Nina',
          species: 'GATO',
          status: 'DISPONIBLE',
          publisher: { id: 'pub-2', name: 'Refugio Sur', role: 'INSTITUCION' },
        },
      },
    ]);

    vi.mocked(adoptionService.updateStatus).mockResolvedValueOnce({
      message: 'Aprobada',
      followUpCreated: true,
    });

    render(
      <MemoryRouter>
        <ApplicationsInboxPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Postulación para Rocky/i)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Aprobar Adopción/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Enviadas por mí/i }));
    expect(screen.getByText(/Postulación para Nina/i)).toBeInTheDocument();
    expect(screen.getByText(/Refugio Sur/i)).toBeInTheDocument();
    expect(screen.getByText(/Buscamos hogar sin escaleras/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Aprobar Adopción/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Recibidas en mis publicaciones/i }));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: /Aprobar Adopción/i }));
    await waitFor(() =>
      expect(adoptionService.updateStatus).toHaveBeenCalledWith('req-received-1', 'APROBADA')
    );
    confirmSpy.mockRestore();
  });

  it('renders address and landlordAllowsPets (true and false) when present and skips setState after unmount', async () => {
    vi.mocked(adoptionService.getReceived).mockResolvedValueOnce([
      {
        id: 'req-rec-extra',
        animalId: 'a1',
        applicantId: 'u2',
        type: 'ADOPCION_DEFINITIVA',
        status: 'PENDIENTE',
        message: 'Tengo departamento amplio.',
        phone: '+54911333444',
        address: 'Av. Santa Fe 1500',
        hasOtherPets: false,
        hasYard: false,
        landlordAllowsPets: false,
        createdAt: '2026-01-05T00:00:00Z',
        animal: { id: 'a1', name: 'Lola', species: 'PERRO', status: 'DISPONIBLE' },
        applicant: { id: 'u2', name: 'Carlos Ruiz', email: 'carlos@cumpa.org' },
      },
    ]);
    vi.mocked(adoptionService.getMyApplications).mockResolvedValueOnce([
      {
        id: 'req-sent-extra',
        animalId: 'a2',
        applicantId: 'u1',
        type: 'TRANSITO_TEMPORARIO',
        status: 'PENDIENTE',
        message: 'Puedo tenerlo en tránsito.',
        phone: '+54911555666',
        address: 'Calle 7 nro 420',
        hasOtherPets: true,
        hasYard: true,
        landlordAllowsPets: true,
        createdAt: '2026-01-05T00:00:00Z',
        animal: { id: 'a2', name: 'Simón', species: 'GATO', status: 'DISPONIBLE' },
      },
    ]);

    render(
      <MemoryRouter>
        <ApplicationsInboxPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Dirección: Av. Santa Fe 1500/i)).toBeInTheDocument();
    expect(screen.getByText(/Propietario permite mascotas: No/i)).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: /Enviadas por mí/i }));
    expect(screen.getByText(/Dirección: Calle 7 nro 420/i)).toBeInTheDocument();
    expect(screen.getByText(/Propietario permite mascotas: Sí/i)).toBeInTheDocument();

    let resolvePending: (val: never[]) => void = () => {};
    vi.mocked(adoptionService.getReceived).mockImplementationOnce(
      () => new Promise((resolve) => { resolvePending = resolve; })
    );
    vi.mocked(adoptionService.getMyApplications).mockResolvedValueOnce([]);
    const { unmount } = render(
      <MemoryRouter>
        <ApplicationsInboxPage />
      </MemoryRouter>
    );
    unmount();
    resolvePending([]);
    await Promise.resolve();
  });
});

describe('AdminDashboardPage integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('aborts resolveReport when prompt is cancelled, validates min 10 chars, and hides actions on resolved reports', async () => {
    const user = userEvent.setup();

    vi.mocked(adminService.getStats).mockResolvedValue({
      totalUsers: 20,
      totalActiveAnimals: 5,
      totalAdoptionsCompleted: 3,
      activeFollowUps: 2,
      complianceRatePercentage: 100,
    });
    vi.mocked(adminService.getPendingInstitutions).mockResolvedValue([]);
    vi.mocked(adminService.getReports).mockResolvedValue({
      total: 2,
      totalPages: 1,
      page: 1,
      limit: 20,
      data: [
        {
          id: 'rep-pending',
          reporterId: 'u1',
          targetType: 'ANIMAL',
          targetId: '11111111-1111-1111-1111-111111111111',
          reason: 'ESTAFA',
          description: 'Solicitan transferencia bancaria previa.',
          status: 'PENDIENTE',
          createdAt: '2026-01-01T00:00:00Z',
          reporter: { id: 'u1', email: 'rep@cumpa.org', name: 'Denunciante', role: 'PARTICULAR' },
        },
        {
          id: 'rep-done',
          reporterId: 'u2',
          targetType: 'USER',
          targetId: '22222222-2222-2222-2222-222222222222',
          reason: 'SPAM',
          description: 'Cuenta de spam ya moderada anteriormente.',
          status: 'RESUELTO',
          createdAt: '2026-01-01T00:00:00Z',
          reporter: { id: 'u2', email: 'rep2@cumpa.org', name: 'Usuario 2', role: 'PARTICULAR' },
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/admin/reportes']}>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByText(/Solicitan transferencia bancaria previa/i)).toBeInTheDocument()
    );

    expect(screen.getAllByRole('button', { name: /Desestimar/i })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Eliminar publicación/i })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Banear publicador/i })).toHaveLength(1);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    await user.click(screen.getByRole('button', { name: /Eliminar publicación/i }));
    expect(adminService.resolveReport).not.toHaveBeenCalled();
    confirmSpy.mockReturnValue(true);

    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValueOnce(null);
    await user.click(screen.getByRole('button', { name: /Eliminar publicación/i }));
    expect(adminService.resolveReport).not.toHaveBeenCalled();

    promptSpy.mockReturnValueOnce('corto');
    await user.click(screen.getByRole('button', { name: /Eliminar publicación/i }));
    expect(
      screen.getByText(/Las notas de resolución deben contener al menos 10 caracteres/i)
    ).toBeInTheDocument();
    expect(adminService.resolveReport).not.toHaveBeenCalled();

    vi.mocked(adminService.resolveReport).mockResolvedValueOnce({
      message: 'OK',
      reportId: 'rep-pending',
      status: 'RESUELTO',
    });
    promptSpy.mockReturnValueOnce('Se eliminó la publicación fraudulenta tras verificar pruebas.');
    await user.click(screen.getByRole('button', { name: /Eliminar publicación/i }));
    await waitFor(() =>
      expect(adminService.resolveReport).toHaveBeenCalledWith('rep-pending', {
        status: 'RESUELTO',
        resolutionNotes: 'Se eliminó la publicación fraudulenta tras verificar pruebas.',
        takeAction: 'DELETE_ANIMAL',
      })
    );
    promptSpy.mockRestore();
    confirmSpy.mockRestore();
  });

  it('supports reports status filter, real pagination, and total counter without breaking badge', async () => {
    const user = userEvent.setup();

    vi.mocked(adminService.getStats).mockResolvedValue({
      totalUsers: 20,
      totalActiveAnimals: 5,
      totalAdoptionsCompleted: 3,
      activeFollowUps: 2,
      complianceRatePercentage: 100,
    });
    vi.mocked(adminService.getPendingInstitutions).mockResolvedValue([]);
    vi.mocked(adminService.getReports)
      .mockResolvedValueOnce({
        total: 25,
        totalPages: 2,
        page: 1,
        limit: 20,
        data: [
          {
            id: 'rep-1',
            reporterId: 'u1',
            targetType: 'ANIMAL',
            targetId: '11111111-1111-1111-1111-111111111111',
            reason: 'ESTAFA',
            description: 'Denuncia página 1.',
            status: 'PENDIENTE',
            createdAt: '2026-01-01T00:00:00Z',
            reporter: { id: 'u1', email: 'rep@cumpa.org', name: 'Denunciante', role: 'PARTICULAR' },
          },
        ],
      })
      .mockResolvedValueOnce({
        total: 25,
        totalPages: 2,
        page: 2,
        limit: 20,
        data: [
          {
            id: 'rep-2',
            reporterId: 'u2',
            targetType: 'USER',
            targetId: '22222222-2222-2222-2222-222222222222',
            reason: 'SPAM',
            description: 'Denuncia página 2.',
            status: 'PENDIENTE',
            createdAt: '2026-01-02T00:00:00Z',
            reporter: { id: 'u2', email: 'rep2@cumpa.org', name: 'Denunciante 2', role: 'PARTICULAR' },
          },
        ],
      })
      .mockResolvedValueOnce({
        total: 3,
        totalPages: 1,
        page: 1,
        limit: 20,
        data: [
          {
            id: 'rep-3',
            reporterId: 'u3',
            targetType: 'USER',
            targetId: '33333333-3333-3333-3333-333333333333',
            reason: 'OTRO',
            description: 'Denuncia resuelta filtrada.',
            status: 'RESUELTO',
            createdAt: '2026-01-03T00:00:00Z',
            reporter: { id: 'u3', email: 'rep3@cumpa.org', name: 'Denunciante 3', role: 'PARTICULAR' },
          },
        ],
      });

    render(
      <MemoryRouter initialEntries={['/admin/reportes']}>
        <AdminDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Denuncia página 1\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Denuncias \(25\)/i })).toBeInTheDocument();
    expect(screen.getByText(/Página 1 de 2/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Siguiente/i }));
    expect(await screen.findByText(/Denuncia página 2\./i)).toBeInTheDocument();
    expect(adminService.getReports).toHaveBeenLastCalledWith({ page: 2 });

    await user.selectOptions(screen.getByLabelText(/Filtrar denuncias por estado/i), 'RESUELTO');
    expect(await screen.findByText(/Denuncia resuelta filtrada\./i)).toBeInTheDocument();
    expect(adminService.getReports).toHaveBeenLastCalledWith({ page: 1, status: 'RESUELTO' });
    expect(screen.getByRole('button', { name: /Denuncias \(25\)/i })).toBeInTheDocument();
  });
});

describe('TrackingPage + TrackingTimeline integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders INCUMPLIDO badge properly and lets guardian review completed report', async () => {
    const user = userEvent.setup();
    vi.mocked(trackingService.getAsGuardian).mockResolvedValue([
      {
        id: 'fu-1',
        animalId: 'a1',
        adopterId: 'u-adopter',
        guardianId: 'u-guardian',
        status: 'ALERTA_DISPARADA',
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-07-01T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        animal: { id: 'a1', name: 'Milo', species: 'PERRO', mainImage: null },
        adopter: { id: 'u-adopter', name: 'Lucas', email: 'lucas@cumpa.org', phone: '123456' },
        reports: [
          {
            id: 'r-1',
            monthNumber: 1,
            dueDate: '2026-02-01T00:00:00Z',
            status: 'CUMPLIDO',
            submittedAt: '2026-01-30T00:00:00Z',
            notes: 'Adaptado perfecto.',
            reviewedByGuardian: false,
          },
          {
            id: 'r-2',
            monthNumber: 2,
            dueDate: '2026-03-01T00:00:00Z',
            status: 'INCUMPLIDO',
          },
        ],
      },
    ]);
    vi.mocked(trackingService.reviewReport).mockResolvedValueOnce({ message: 'OK' });

    render(
      <MemoryRouter>
        <TrackingPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Seguimiento de Milo/i)).toBeInTheDocument());
    expect(screen.getByText('Incumplido')).toBeInTheDocument();
    expect(screen.getByText(/La fecha límite ha vencido/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Dar Conformidad de Tutor/i }));
    await waitFor(() =>
      expect(trackingService.reviewReport).toHaveBeenCalledWith(
        'r-1',
        true,
        expect.any(String)
      )
    );
  });
});
