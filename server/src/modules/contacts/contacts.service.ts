import prisma from "../../config/prisma";
import { HttpError } from "../../middlewares/errorHandler.middleware";
import emailService from "../notifications/email.service";
import {
  Modality,
  RequestStatus,
  AnimalStatus,
  FollowUpStatus,
  ReportStatus,
  Role,
} from "@prisma/client";
import { addDays, endOfDayAR } from "../../utils/dates";

/** Estados de una postulación que todavía no fue resuelta. */
export const ACTIVE_REQUEST_STATUSES: RequestStatus[] = [RequestStatus.PENDIENTE, RequestStatus.EN_REVISION];
/** Estados de un animal que puede recibir postulaciones o ser adjudicado. */
export const OPEN_ANIMAL_STATUSES: AnimalStatus[] = [AnimalStatus.DISPONIBLE, AnimalStatus.EN_PROCESO];
/** Estados de un seguimiento que sigue en curso. */
export const ACTIVE_FOLLOWUP_STATUSES: FollowUpStatus[] = [
  FollowUpStatus.ACTIVO,
  FollowUpStatus.EN_MORA,
  FollowUpStatus.ALERTA_DISPARADA,
];

export const FOLLOWUP_MONTHS = 6;
export const FOLLOWUP_DAYS_PER_MONTH = 30;
export const FOLLOWUP_TOTAL_DAYS = FOLLOWUP_MONTHS * FOLLOWUP_DAYS_PER_MONTH;

export interface SubmitApplicationInput {
  animalId: string;
  type: Modality;
  message: string;
  phone: string;
  address?: string;
  hasOtherPets: boolean;
  hasYard: boolean;
  housingType?: string;
  landlordAllowsPets?: boolean;
}

export interface UpdateApplicationStatusInput {
  status: RequestStatus;
  rejectionReason?: string;
}

export class ContactsService {
  /**
   * Registro y persistencia de postulación de adopción/tránsito
   */
  async submitApplication(applicantId: string, data: SubmitApplicationInput) {
    const animal = await prisma.animal.findFirst({
      where: { id: data.animalId, deletedAt: null, publisher: { deletedAt: null } },
      include: {
        publisher: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!animal) {
      throw new HttpError(404, "El animal seleccionado no existe o ya no está disponible.");
    }

    if (!OPEN_ANIMAL_STATUSES.includes(animal.status)) {
      throw new HttpError(400, "Esta publicación ya no se encuentra recibiendo nuevas postulaciones.");
    }

    if (animal.publisherId === applicantId) {
      throw new HttpError(400, "No puedes postularte para un animal publicado por tu propia cuenta.");
    }

    if (animal.modality !== Modality.AMBAS && animal.modality !== data.type) {
      throw new HttpError(400, `Este animal solo se ofrece en modalidad ${animal.modality}.`);
    }

    // Verificar si ya tiene una postulación activa
    const existingApplication = await prisma.adoptionRequest.findFirst({
      where: {
        animalId: data.animalId,
        applicantId,
        status: { in: ACTIVE_REQUEST_STATUSES },
        deletedAt: null,
      },
    });

    if (existingApplication) {
      throw new HttpError(409, "Ya cuentas con una postulación activa en curso para este animal.");
    }

    const applicant = await prisma.user.findUnique({
      where: { id: applicantId },
      select: { name: true, email: true },
    });

    let request;
    try {
      request = await prisma.adoptionRequest.create({
      data: {
        animalId: data.animalId,
        applicantId,
        type: data.type,
        message: data.message,
        phone: data.phone,
        address: data.address,
        hasOtherPets: data.hasOtherPets,
        hasYard: data.hasYard,
        housingType: data.housingType,
        landlordAllowsPets: data.landlordAllowsPets,
        status: RequestStatus.PENDIENTE,
      },
    });
    } catch (err: any) {
      // Índice único parcial: doble envío simultáneo de la misma postulación
      if (err?.code === "P2002") {
        throw new HttpError(409, "Ya cuentas con una postulación activa en curso para este animal.");
      }
      throw err;
    }

    // Despacho de correos transaccionales duales (await para entornos Serverless)
    if (applicant) {
      await Promise.allSettled([
        emailService
          .sendNewApplicationNotice(
            animal.publisher.email,
            animal.publisher.name,
            animal.name,
            applicant.name
          )
          .catch((err) => console.error("Error al notificar al publicador:", err)),
        emailService
          .sendApplicationConfirmationNotice(applicant.email, applicant.name, animal.name)
          .catch((err) => console.error("Error al enviar constancia al adoptante:", err)),
      ]);
    }

    return {
      message: "Postulación enviada exitosamente.",
      requestId: request.id,
      status: request.status,
    };
  }

  /**
   * Bandeja de postulaciones recibidas para un animal publicado
   */
  async getApplicationsByAnimal(animalId: string, userId: string, userRole: Role) {
    const animal = await prisma.animal.findFirst({
      where: { id: animalId, deletedAt: null },
    });

    if (!animal) {
      throw new HttpError(404, "Publicación no encontrada.");
    }

    if (animal.publisherId !== userId && userRole !== Role.ADMIN) {
      throw new HttpError(403, "No tiene permisos para ver las postulaciones de esta publicación.");
    }

    const applications = await prisma.adoptionRequest.findMany({
      where: { animalId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        applicant: {
          select: {
            id: true,
            name: true,
            email: true,
            province: true,
            city: true,
            avatarUrl: true,
            createdAt: true,
          },
        },
      },
    });

    return applications;
  }

  /**
   * Bandeja consolidada de postulaciones recibidas en todas las publicaciones del usuario
   */
  async getReceivedApplications(publisherId: string) {
    const applications = await prisma.adoptionRequest.findMany({
      where: {
        deletedAt: null,
        animal: {
          publisherId,
          deletedAt: null,
        },
      },
      orderBy: { createdAt: "desc" },
      include: {
        applicant: {
          select: {
            id: true,
            name: true,
            email: true,
            province: true,
            city: true,
            avatarUrl: true,
            createdAt: true,
          },
        },
        animal: {
          select: {
            id: true,
            name: true,
            species: true,
            status: true,
            province: true,
            city: true,
            images: {
              where: { isMain: true },
              select: { url: true },
              take: 1,
            },
          },
        },
      },
    });

    return applications.map((app) => ({
      ...app,
      animal: {
        ...app.animal,
        mainImage: app.animal.images[0]?.url || null,
      },
    }));
  }

  /**
   * Historial de postulaciones emitidas por el usuario en sesión
   */
  async getMyApplications(applicantId: string) {
    const applications = await prisma.adoptionRequest.findMany({
      where: { applicantId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        animal: {
          select: {
            id: true,
            name: true,
            species: true,
            status: true,
            province: true,
            city: true,
            images: {
              where: { isMain: true },
              select: { url: true },
              take: 1,
            },
            publisher: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        },
      },
    });

    return applications.map((app) => ({
      ...app,
      animal: {
        ...app.animal,
        mainImage: app.animal.images[0]?.url || null,
      },
    }));
  }

  /**
   * Dictamen de una postulación (Aprobación con creación de Follow-Up de 6 meses o Rechazo)
   */
  async updateApplicationStatus(
    requestId: string,
    userId: string,
    userRole: Role,
    data: UpdateApplicationStatusInput
  ) {
    const request = await prisma.adoptionRequest.findFirst({
      where: { id: requestId, deletedAt: null },
      include: {
        animal: true,
        applicant: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!request) {
      throw new HttpError(404, "Postulación no encontrada.");
    }

    if (request.animal.publisherId !== userId && userRole !== Role.ADMIN) {
      throw new HttpError(403, "No tiene permisos para gestionar esta postulación.");
    }

    if (!ACTIVE_REQUEST_STATUSES.includes(request.status)) {
      throw new HttpError(409, `La postulación ya fue resuelta (${request.status}).`);
    }

    if (data.status === RequestStatus.APROBADA && !OPEN_ANIMAL_STATUSES.includes(request.animal.status)) {
      throw new HttpError(409, "El animal ya no está disponible para ser adjudicado.");
    }

    if (data.status === RequestStatus.RECHAZADA && !data.rejectionReason?.trim()) {
      throw new HttpError(400, "Debe indicar el motivo del rechazo.");
    }

    let followUpCreated = false;
    let followUpId: string | undefined;
    let cancelledApplicants: Array<{ email: string; name: string }> = [];

    // Transacción atómica. Cada UPDATE está condicionado al estado esperado: si otra petición
    // concurrente ya resolvió la postulación o adjudicó el animal, count === 0 y se aborta (409).
    await prisma.$transaction(async (tx) => {
      const requestUpdate = await tx.adoptionRequest.updateMany({
        where: { id: requestId, status: { in: ACTIVE_REQUEST_STATUSES }, deletedAt: null },
        data: {
          status: data.status,
          rejectionReason: data.status === RequestStatus.RECHAZADA ? data.rejectionReason?.trim() : null,
        },
      });

      if (requestUpdate.count !== 1) {
        throw new HttpError(409, "La postulación ya fue resuelta por otra acción. Actualice la página.");
      }

      // Pasar a revisión marca el animal como "en proceso" (sigue recibiendo postulaciones)
      if (data.status === RequestStatus.EN_REVISION) {
        await tx.animal.updateMany({
          where: { id: request.animalId, status: AnimalStatus.DISPONIBLE, deletedAt: null },
          data: { status: AnimalStatus.EN_PROCESO },
        });
      }

      if (data.status !== RequestStatus.APROBADA) return;

      const newAnimalStatus =
        request.type === Modality.ADOPCION_DEFINITIVA ? AnimalStatus.ADOPTADO : AnimalStatus.EN_TRANSITO;

      const animalUpdate = await tx.animal.updateMany({
        where: { id: request.animalId, status: { in: OPEN_ANIMAL_STATUSES }, deletedAt: null },
        data: { status: newAnimalStatus },
      });

      if (animalUpdate.count !== 1) {
        throw new HttpError(409, "El animal ya fue adjudicado a otra postulación.");
      }

      // Cancelar las demás postulaciones activas del mismo animal (y avisar a esos postulantes)
      const otherActive = await tx.adoptionRequest.findMany({
        where: {
          animalId: request.animalId,
          id: { not: requestId },
          status: { in: ACTIVE_REQUEST_STATUSES },
          deletedAt: null,
        },
        include: { applicant: { select: { id: true, name: true, email: true } } },
      });

      await tx.adoptionRequest.updateMany({
        where: {
          animalId: request.animalId,
          id: { not: requestId },
          status: { in: ACTIVE_REQUEST_STATUSES },
        },
        data: {
          status: RequestStatus.CANCELADA,
          rejectionReason: "El animal ya fue adjudicado a otro postulante.",
        },
      });

      cancelledApplicants = otherActive
        .map((r) => r.applicant)
        .filter((a): a is { id: string; name: string; email: string } => Boolean(a?.email));

      // Un único seguimiento activo por animal (un tránsito finalizado deja su seguimiento cerrado)
      const activeFollowUp = await tx.followUp.findFirst({
        where: {
          animalId: request.animalId,
          status: { in: ACTIVE_FOLLOWUP_STATUSES },
          deletedAt: null,
        },
      });

      if (activeFollowUp) {
        throw new HttpError(409, "El animal ya tiene un seguimiento activo en curso.");
      }

      // Expediente de Seguimiento Post-Adopción de 6 meses (ADR-003).
      // Los vencimientos se fijan al final del día (hora argentina) para que el plazo sea claro.
      const now = new Date();
      const endDate = endOfDayAR(addDays(now, FOLLOWUP_TOTAL_DAYS));

      const newFollowUp = await tx.followUp.create({
        data: {
          animalId: request.animalId,
          adopterId: request.applicantId,
          guardianId: request.animal.publisherId,
          startDate: now,
          endDate,
          durationMonths: FOLLOWUP_MONTHS,
          status: FollowUpStatus.ACTIVO,
        },
      });

      const reportsData = [];
      for (let month = 1; month <= FOLLOWUP_MONTHS; month++) {
        reportsData.push({
          followUpId: newFollowUp.id,
          monthNumber: month,
          dueDate: endOfDayAR(addDays(now, month * FOLLOWUP_DAYS_PER_MONTH)),
          status: ReportStatus.PENDIENTE,
        });
      }

      await tx.followUpReport.createMany({ data: reportsData });

      followUpCreated = true;
      followUpId = newFollowUp.id;
    });

    // Notificaciones (await para entornos Serverless). Un fallo de email no revierte la resolución.
    try {
      await emailService.sendApplicationStatusChangeNotice(
        request.applicant.email,
        request.applicant.name,
        request.animal.name,
        data.status,
        data.status === RequestStatus.RECHAZADA ? data.rejectionReason : undefined
      );
    } catch (err) {
      console.error("Error al notificar resolución de postulación:", err);
    }

    if (cancelledApplicants.length > 0) {
      await Promise.allSettled(
        cancelledApplicants.map((applicant) =>
          emailService.sendApplicationStatusChangeNotice(
            applicant.email,
            applicant.name,
            request.animal.name,
            RequestStatus.CANCELADA,
            "El animal ya fue adjudicado a otro postulante. ¡Gracias por tu interés!"
          )
        )
      );
    }

    return {
      message: `Estado de la postulación actualizado a ${data.status}.`,
      followUpCreated,
      followUpId,
    };
  }
}

export const contactsService = new ContactsService();
export default contactsService;
