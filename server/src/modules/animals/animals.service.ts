import prisma from "../../config/prisma";
import { HttpError } from "../../middlewares/errorHandler.middleware";
import { uploadToCloudinary, deleteFromCloudinary } from "../../config/cloudinary.config";
import emailService from "../notifications/email.service";
import {
  Species,
  Sex,
  Size,
  AgeCategory,
  Modality,
  AnimalStatus,
  Role,
  Prisma,
  RequestStatus,
  FollowUpStatus,
} from "@prisma/client";
import { AuthUser } from "../../types";

export const PUBLIC_ANIMAL_STATUSES: AnimalStatus[] = [
  AnimalStatus.DISPONIBLE,
  AnimalStatus.EN_PROCESO,
  AnimalStatus.ADOPTADO,
  AnimalStatus.EN_TRANSITO,
];

const ACTIVE_REQUEST_STATUSES: RequestStatus[] = [RequestStatus.PENDIENTE, RequestStatus.EN_REVISION];
const ACTIVE_FOLLOWUP_STATUSES: FollowUpStatus[] = [
  FollowUpStatus.ACTIVO,
  FollowUpStatus.EN_MORA,
  FollowUpStatus.ALERTA_DISPARADA,
];

export interface FilterAnimalsQuery {
  page?: number;
  limit?: number;
  species?: Species;
  sex?: Sex;
  size?: Size;
  ageCategory?: AgeCategory;
  modality?: Modality;
  province?: string;
  city?: string;
  search?: string;
  vaccinated?: string | boolean;
  dewormed?: string | boolean;
  castrated?: string | boolean;
}

export interface CancelledApplicant {
  email: string;
  name: string;
  reason: string;
}

export async function cancelActiveAnimalApplications(
  tx: Prisma.TransactionClient,
  animalId: string,
  reason: string
): Promise<CancelledApplicant[]> {
  const active = await tx.adoptionRequest.findMany({
    where: { animalId, status: { in: ACTIVE_REQUEST_STATUSES }, deletedAt: null },
    include: { applicant: { select: { name: true, email: true } } },
  });
  if (active.length === 0) return [];

  await tx.adoptionRequest.updateMany({
    where: { animalId, status: { in: ACTIVE_REQUEST_STATUSES } },
    data: { status: RequestStatus.CANCELADA, rejectionReason: reason },
  });

  return active
    .filter((r) => r.applicant?.email)
    .map((r) => ({ email: r.applicant.email, name: r.applicant.name, reason }));
}

export async function notifyCancelledApplicants(
  applicants: CancelledApplicant[],
  animalName: string
): Promise<void> {
  if (applicants.length === 0) return;
  await Promise.allSettled(
    applicants.map((a) =>
      emailService.sendApplicationStatusChangeNotice(
        a.email,
        a.name,
        animalName,
        RequestStatus.CANCELADA,
        a.reason
      )
    )
  );
}

export async function softDeleteAnimalCascade(
  tx: Prisma.TransactionClient,
  animalId: string,
  cancellationReason: string
): Promise<CancelledApplicant[]> {
  const now = new Date();
  await tx.animal.update({
    where: { id: animalId },
    data: { deletedAt: now },
  });
  await tx.followUp.updateMany({
    where: {
      animalId,
      deletedAt: null,
      status: { in: ACTIVE_FOLLOWUP_STATUSES },
    },
    data: {
      deletedAt: now,
      status: FollowUpStatus.COMPLETADO,
    },
  });
  return cancelActiveAnimalApplications(tx, animalId, cancellationReason);
}

export interface CreateAnimalDto {
  name: string;
  species: Species;
  breed?: string;
  sex: Sex;
  size: Size;
  ageCategory: AgeCategory;
  approximateAgeMonths?: number;
  description: string;
  healthDetails?: string;
  isNeutered?: boolean;
  isVaccinated?: boolean;
  isDewormed?: boolean;
  specialNeeds?: boolean;
  specialNeedsDescription?: string;
  modality: Modality;
  province: string;
  city: string;
}

export class AnimalsService {
  async getAnimals(query: FilterAnimalsQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 12));
    const skip = (page - 1) * limit;

    const where: Prisma.AnimalWhereInput = {
      deletedAt: null,
      status: { in: [AnimalStatus.DISPONIBLE, AnimalStatus.EN_PROCESO] },
      publisher: { deletedAt: null },
    };

    if (query.species) where.species = query.species;
    if (query.sex) where.sex = query.sex;
    if (query.size) where.size = query.size;
    if (query.ageCategory) where.ageCategory = query.ageCategory;
    if (query.modality) {
      where.modality =
        query.modality === Modality.AMBAS
          ? Modality.AMBAS
          : { in: [query.modality, Modality.AMBAS] };
    }
    if (query.province) {
      where.province = { contains: query.province, mode: "insensitive" };
    }
    if (query.city) {
      where.city = { contains: query.city, mode: "insensitive" };
    }
    if (query.vaccinated === "true" || query.vaccinated === true) where.isVaccinated = true;
    if (query.dewormed === "true" || query.dewormed === true) where.isDewormed = true;
    if (query.castrated === "true" || query.castrated === true) where.isNeutered = true;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { breed: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [total, animals] = await prisma.$transaction([
      prisma.animal.count({ where }),
      prisma.animal.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          images: {
            orderBy: { order: "asc" },
            take: 1,
          },
          publisher: {
            select: {
              id: true,
              name: true,
              role: true,
              avatarUrl: true,
              institutionalProfile: {
                select: {
                  legalName: true,
                  verificationStatus: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const formattedData = animals.map((animal) => ({
      id: animal.id,
      name: animal.name,
      species: animal.species,
      breed: animal.breed,
      sex: animal.sex,
      size: animal.size,
      ageCategory: animal.ageCategory,
      modality: animal.modality,
      status: animal.status,
      province: animal.province,
      city: animal.city,
      mainImage: animal.images[0]?.url ?? null,
      createdAt: animal.createdAt,
      publisher: {
        id: animal.publisher.id,
        name: animal.publisher.name,
        role: animal.publisher.role,
        isVerifiedInstitution: animal.publisher.institutionalProfile?.verificationStatus === "APROBADA",
      },
    }));

    return {
      total,
      totalPages: Math.ceil(total / limit),
      page,
      limit,
      data: formattedData,
    };
  }

  async getAnimalById(id: string, viewer?: Pick<AuthUser, "id" | "role">) {
    const animal = await prisma.animal.findFirst({
      where: { id, deletedAt: null },
      include: {
        images: {
          orderBy: { order: "asc" },
        },
        publisher: {
          select: {
            id: true,
            name: true,
            role: true,
            province: true,
            city: true,
            avatarUrl: true,
            createdAt: true,
            deletedAt: true,
            institutionalProfile: {
              select: {
                legalName: true,
                verificationStatus: true,
                websiteUrl: true,
                instagramUrl: true,
              },
            },
          },
        },
      },
    });

    if (!animal) {
      throw new HttpError(404, "Publicación del animal no encontrada o inactiva.");
    }

    const isOwner = viewer?.id === animal.publisherId;
    const isAdmin = viewer?.role === Role.ADMIN;

    const publisherBanned = Boolean((animal.publisher as { deletedAt?: Date | null }).deletedAt);
    if (!isOwner && !isAdmin && (!PUBLIC_ANIMAL_STATUSES.includes(animal.status) || publisherBanned)) {
      throw new HttpError(404, "Publicación del animal no encontrada o inactiva.");
    }

    const { deletedAt: _publisherDeletedAt, ...publisher } = animal.publisher as typeof animal.publisher & {
      deletedAt?: Date | null;
    };
    return { ...animal, publisher };
  }

  async getMyPublications(userId: string) {
    const animals = await prisma.animal.findMany({
      where: {
        publisherId: userId,
        deletedAt: null,
      },
      orderBy: { createdAt: "desc" },
      include: {
        images: {
          orderBy: { order: "asc" },
        },
        _count: {
          select: {
            adoptionRequests: {
              where: { status: "PENDIENTE", deletedAt: null },
            },
          },
        },
      },
    });

    return animals.map((animal) => ({
      ...animal,
      pendingRequestsCount: animal._count.adoptionRequests,
    }));
  }

  async createAnimal(
    publisherId: string,
    data: CreateAnimalDto,
    files?: Express.Multer.File[]
  ) {
    if (!files || files.length === 0) {
      throw new HttpError(400, "Debe adjuntar al menos una fotografía del animal.");
    }
    const imagesToUpload: Array<{ url: string; publicId: string; isMain: boolean; order: number }> = [];

    let animal;
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const uploadResult = await uploadToCloudinary(file.buffer, "cumpa/animales", file.originalname);
        imagesToUpload.push({
          url: uploadResult.url,
          publicId: uploadResult.publicId,
          isMain: i === 0,
          order: i,
        });
      }

      animal = await prisma.$transaction(async (tx) => {
        const newAnimal = await tx.animal.create({
          data: {
            publisherId,
            name: data.name,
            species: data.species,
            breed: data.breed,
            sex: data.sex,
            size: data.size,
            ageCategory: data.ageCategory,
            approximateAgeMonths: data.approximateAgeMonths ? Number(data.approximateAgeMonths) : null,
            description: data.description,
            healthDetails: data.healthDetails,
            isNeutered: Boolean(data.isNeutered),
            isVaccinated: Boolean(data.isVaccinated),
            isDewormed: Boolean(data.isDewormed),
            specialNeeds: Boolean(data.specialNeeds),
            specialNeedsDescription: data.specialNeedsDescription,
            modality: data.modality,
            province: data.province,
            city: data.city,
            status: AnimalStatus.DISPONIBLE,
          },
        });

        await tx.animalImage.createMany({
          data: imagesToUpload.map((img) => ({
            animalId: newAnimal.id,
            url: img.url,
            publicId: img.publicId,
            isMain: img.isMain,
            order: img.order,
          })),
        });

        return newAnimal;
      });
    } catch (err) {
      if (imagesToUpload.length > 0) {
        await Promise.allSettled(imagesToUpload.map((img) => deleteFromCloudinary(img.publicId)));
      }
      throw err;
    }

    return {
      message: "Publicación creada exitosamente.",
      id: animal.id,
      name: animal.name,
      status: animal.status,
      imagesCount: imagesToUpload.length,
      createdAt: animal.createdAt,
    };
  }

  async updateAnimal(
    animalId: string,
    userId: string,
    userRole: Role,
    data: Partial<CreateAnimalDto>
  ) {
    const animal = await prisma.animal.findFirst({
      where: { id: animalId, deletedAt: null },
    });

    if (!animal) {
      throw new HttpError(404, "Publicación no encontrada.");
    }

    if (animal.publisherId !== userId && userRole !== Role.ADMIN) {
      throw new HttpError(403, "No tiene permisos para modificar esta publicación.");
    }

    const parsedApproximateAgeMonths =
      data.approximateAgeMonths === undefined
        ? animal.approximateAgeMonths
        : data.approximateAgeMonths === null || (data.approximateAgeMonths as unknown) === ""
          ? null
          : Number(data.approximateAgeMonths);

    const nextSpecialNeeds =
      data.specialNeeds !== undefined ? Boolean(data.specialNeeds) : animal.specialNeeds;
    const nextSpecialNeedsDescription = !nextSpecialNeeds
      ? null
      : data.specialNeedsDescription !== undefined
        ? data.specialNeedsDescription || null
        : animal.specialNeedsDescription;

    const updated = await prisma.animal.update({
      where: { id: animalId },
      data: {
        name: data.name ?? animal.name,
        species: data.species ?? animal.species,
        breed: data.breed !== undefined ? data.breed || null : animal.breed,
        sex: data.sex ?? animal.sex,
        size: data.size ?? animal.size,
        ageCategory: data.ageCategory ?? animal.ageCategory,
        approximateAgeMonths: parsedApproximateAgeMonths,
        description: data.description ?? animal.description,
        healthDetails:
          data.healthDetails !== undefined ? data.healthDetails || null : animal.healthDetails,
        isNeutered: data.isNeutered !== undefined ? Boolean(data.isNeutered) : animal.isNeutered,
        isVaccinated: data.isVaccinated !== undefined ? Boolean(data.isVaccinated) : animal.isVaccinated,
        isDewormed: data.isDewormed !== undefined ? Boolean(data.isDewormed) : animal.isDewormed,
        specialNeeds: nextSpecialNeeds,
        specialNeedsDescription: nextSpecialNeedsDescription,
        modality: data.modality ?? animal.modality,
        province: data.province ?? animal.province,
        city: data.city ?? animal.city,
      },
    });

    return {
      message: "Publicación actualizada correctamente.",
      animal: updated,
    };
  }

  async updateStatus(
    animalId: string,
    userId: string,
    userRole: Role,
    status: AnimalStatus
  ) {
    const animal = await prisma.animal.findFirst({
      where: { id: animalId, deletedAt: null },
    });

    if (!animal) {
      throw new HttpError(404, "Publicación no encontrada.");
    }

    if (animal.publisherId !== userId && userRole !== Role.ADMIN) {
      throw new HttpError(403, "No tiene permisos para modificar el estado de esta publicación.");
    }

    if (animal.status === AnimalStatus.ADOPTADO) {
      throw new HttpError(409, "El estado de un animal adoptado lo gestiona el proceso de postulación.");
    }

    if (animal.status === AnimalStatus.EN_TRANSITO && status !== AnimalStatus.DISPONIBLE) {
      throw new HttpError(
        409,
        "Un animal en tránsito solo puede volver a DISPONIBLE (fin del tránsito) para buscar una adopción definitiva."
      );
    }

    const cancelledApplicants = await prisma.$transaction(async (tx) => {
      const changed = await tx.animal.updateMany({
        where: { id: animalId, status: animal.status, deletedAt: null },
        data: { status },
      });
      if (changed.count !== 1) {
        throw new HttpError(409, "La publicación cambió de estado mientras se procesaba. Actualice la página.");
      }

      if (animal.status === AnimalStatus.EN_TRANSITO) {
        await tx.followUp.updateMany({
          where: { animalId, status: { in: ACTIVE_FOLLOWUP_STATUSES }, deletedAt: null },
          data: { status: FollowUpStatus.COMPLETADO },
        });
      }

      if (status === AnimalStatus.PAUSADA || status === AnimalStatus.CANCELADA) {
        return cancelActiveAnimalApplications(tx, animalId, "La publicación fue pausada o cancelada por quien la publicó.");
      }
      return [];
    });

    await notifyCancelledApplicants(cancelledApplicants, animal.name);

    const updated = await prisma.animal.findFirst({ where: { id: animalId } });

    return {
      message: `Estado de la publicación actualizado a ${status}.`,
      newStatus: updated?.status ?? status,
      animal: updated,
    };
  }

  async deleteAnimal(animalId: string, userId: string, userRole: Role) {
    const animal = await prisma.animal.findFirst({
      where: { id: animalId, deletedAt: null },
    });

    if (!animal) {
      throw new HttpError(404, "Publicación no encontrada.");
    }

    if (animal.publisherId !== userId && userRole !== Role.ADMIN) {
      throw new HttpError(403, "No tiene permisos para eliminar esta publicación.");
    }

    const activeFollowUp = await prisma.followUp.findFirst({
      where: { animalId, status: { in: ACTIVE_FOLLOWUP_STATUSES }, deletedAt: null },
    });
    if (activeFollowUp && userRole !== Role.ADMIN) {
      throw new HttpError(
        409,
        "No se puede eliminar una publicación con un seguimiento post-adopción en curso."
      );
    }

    const cancelledApplicants = await prisma.$transaction((tx) =>
      softDeleteAnimalCascade(tx, animalId, "La publicación fue dada de baja.")
    );

    await notifyCancelledApplicants(cancelledApplicants, animal.name);

    return {
      message: "Publicación eliminada correctamente (baja lógica).",
    };
  }
}

export const animalsService = new AnimalsService();
export default animalsService;
