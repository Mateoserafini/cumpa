import prisma from "../../config/prisma";
import { HttpError } from "../../middlewares/errorHandler.middleware";
import {
  uploadToCloudinary,
  deleteFromCloudinary,
  extractPrivateDocument,
  resolveDocumentUrl,
  UploadResult,
} from "../../config/cloudinary.config";
import { validateCuit } from "../../utils/cuitValidator";
import { VerificationStatus, Role } from "@prisma/client";

export interface UpdateProfileInput {
  name?: string;
  phone?: string | null;
  province?: string;
  city?: string;
  address?: string | null;
  avatarUrl?: string | null;
}

function resolveNullableField(
  incoming: string | null | undefined,
  current: string | null
): string | null {
  if (incoming === undefined) return current;
  if (incoming === null) return null;
  const trimmed = incoming.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface InstitutionalVerificationInput {
  legalName: string;
  cuit: string;
  websiteUrl?: string;
  instagramUrl?: string;
}

export class UsersService {
  async getProfile(userId: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        phone: true,
        province: true,
        city: true,
        address: true,
        avatarUrl: true,
        isEmailVerified: true,
        createdAt: true,
        institutionalProfile: {
          select: {
            id: true,
            legalName: true,
            cuit: true,
            verificationStatus: true,
            verificationNotes: true,
            verifiedAt: true,
            documentUrl: true,
            websiteUrl: true,
            instagramUrl: true,
          },
        },
      },
    });

    if (!user) {
      throw new HttpError(404, "Usuario no encontrado.");
    }

    return {
      ...user,
      institutionalProfile: user.institutionalProfile
        ? {
            ...user.institutionalProfile,
            documentUrl: resolveDocumentUrl(user.institutionalProfile.documentUrl),
          }
        : null,
    };
  }

  async updateProfile(userId: string, data: UpdateProfileInput) {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });

    if (!user) {
      throw new HttpError(404, "Usuario no encontrado.");
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        name: data.name !== undefined ? data.name.trim() : user.name,
        phone: resolveNullableField(data.phone, user.phone),
        province: data.province !== undefined ? data.province.trim() : user.province,
        city: data.city !== undefined ? data.city.trim() : user.city,
        address: resolveNullableField(data.address, user.address),
        avatarUrl: resolveNullableField(data.avatarUrl, user.avatarUrl),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        phone: true,
        province: true,
        city: true,
        address: true,
        avatarUrl: true,
        isEmailVerified: true,
      },
    });

    return {
      message: "Perfil actualizado correctamente.",
      user: updatedUser,
    };
  }

  async submitInstitutionalVerification(
    userId: string,
    userRole: Role,
    data: InstitutionalVerificationInput,
    documentFile?: Express.Multer.File
  ) {
    if (userRole !== Role.INSTITUCION && userRole !== Role.VETERINARIA) {
      throw new HttpError(
        403,
        "Solo los usuarios con rol INSTITUCION o VETERINARIA pueden solicitar verificación institucional."
      );
    }

    const validation = validateCuit(data.cuit);
    if (!validation.isValid) {
      throw new HttpError(400, validation.errorMessage || "CUIT inválido.");
    }

    const cleanCuit = validation.cleanCuit;

    const existingCuit = await prisma.institutionalProfile.findFirst({
      where: {
        cuit: cleanCuit,
        userId: { not: userId },
        deletedAt: null,
      },
    });

    if (existingCuit) {
      throw new HttpError(409, "El CUIT ingresado ya se encuentra registrado por otra institución.");
    }

    const existingProfile = await prisma.institutionalProfile.findUnique({
      where: { userId },
    });

    if (existingProfile) {
      if (existingProfile.verificationStatus === VerificationStatus.APROBADA) {
        throw new HttpError(
          409,
          "La institución ya se encuentra verificada y habilitada. No es posible solicitar una nueva habilitación sin haberla perdido previamente."
        );
      }

      if (existingProfile.verificationStatus === VerificationStatus.PENDIENTE) {
        throw new HttpError(
          409,
          "Ya cuenta con una solicitud de habilitación institucional en revisión por la administración."
        );
      }
    }

    if (!documentFile && !existingProfile?.documentUrl) {
      throw new HttpError(
        400,
        "Debe adjuntar la constancia documental respaldatoria (CUIT o personería jurídica) en formato PDF o imagen."
      );
    }

    let uploadedDocument: UploadResult | undefined;
    if (documentFile) {
      uploadedDocument = await uploadToCloudinary(
        documentFile.buffer,
        "cumpa/documentos_cuit",
        undefined,
        { private: true }
      );
    }
    const documentUrl = uploadedDocument?.url;

    let profile;
    try {
      if (existingProfile) {
        profile = await prisma.institutionalProfile.update({
          where: { userId },
          data: {
            legalName: data.legalName,
            cuit: cleanCuit,
            websiteUrl: data.websiteUrl ?? existingProfile.websiteUrl,
            instagramUrl: data.instagramUrl ?? existingProfile.instagramUrl,
            documentUrl: documentUrl ?? existingProfile.documentUrl,
            verificationStatus: VerificationStatus.PENDIENTE,
            verificationNotes: null,
          },
        });
      } else {
        profile = await prisma.institutionalProfile.create({
          data: {
            userId,
            legalName: data.legalName,
            cuit: cleanCuit,
            websiteUrl: data.websiteUrl,
            instagramUrl: data.instagramUrl,
            documentUrl: documentUrl || null,
            verificationStatus: VerificationStatus.PENDIENTE,
          },
        });
      }
    } catch (err) {
      if (uploadedDocument) {
        await deleteFromCloudinary(uploadedDocument.publicId, { private: true }).catch(() => {});
      }
      throw err;
    }

    if (
      uploadedDocument &&
      existingProfile?.documentUrl &&
      existingProfile.documentUrl !== uploadedDocument.url
    ) {
      const previousDoc = extractPrivateDocument(existingProfile.documentUrl);
      if (previousDoc) {
        await deleteFromCloudinary(previousDoc.publicId, { private: true }).catch(() => {});
      }
    }

    return {
      message: "Solicitud de verificación institucional enviada para revisión por el equipo de administración.",
      profileId: profile.id,
      status: profile.verificationStatus,
    };
  }

  async getInstitutionalStatus(userId: string) {
    const profile = await prisma.institutionalProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        legalName: true,
        cuit: true,
        verificationStatus: true,
        verificationNotes: true,
        verifiedAt: true,
        documentUrl: true,
      },
    });

    if (!profile) {
      throw new HttpError(404, "No se ha registrado ninguna postulación de personería institucional para esta cuenta.");
    }

    return { ...profile, documentUrl: resolveDocumentUrl(profile.documentUrl) };
  }
}

export const usersService = new UsersService();
export default usersService;
