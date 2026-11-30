/**
 * Emulador en memoria de Prisma Client para los tests (sin base de datos real).
 *
 * Implementa de forma genérica la semántica de Prisma que usa la aplicación:
 * - where con operadores (equals, in, notIn, not, gt/gte/lt/lte, contains/startsWith/endsWith,
 *   mode insensitive), AND/OR/NOT y filtros sobre relaciones (to-one y some/every/none).
 * - include / select anidados (con where, orderBy y take en relaciones) y _count.
 * - create/createMany/update/updateMany/upsert/delete/deleteMany con `increment`/`decrement`.
 * - Restricciones únicas (P2002), registro inexistente en update (P2025) y los índices únicos
 *   parciales de la migración (una postulación activa por postulante/animal y un seguimiento
 *   activo por animal).
 * - $transaction interactiva con ROLLBACK si el callback lanza un error.
 */
import crypto from "crypto";
import {
  Role,
  VerificationStatus,
  Species,
  Sex,
  Size,
  AgeCategory,
  Modality,
  AnimalStatus,
  RequestStatus,
  FollowUpStatus,
  ReportStatus,
  ReportTargetType,
  ReportReason,
  ReportReviewStatus,
} from "@prisma/client";

export interface MockUser {
  id: string;
  email: string;
  passwordHash: string | null;
  googleId: string | null;
  role: Role;
  name: string;
  phone: string | null;
  province: string;
  city: string;
  address: string | null;
  avatarUrl: string | null;
  isEmailVerified: boolean;
  verificationToken: string | null;
  verificationExpires?: Date | null;
  resetPasswordToken: string | null;
  resetPasswordExpires: Date | null;
  tokenVersion?: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MockInstitutionalProfile {
  id: string;
  userId: string;
  legalName: string;
  cuit: string;
  verificationStatus: VerificationStatus;
  verificationNotes: string | null;
  verifiedAt: Date | null;
  verifiedByAdminId: string | null;
  documentUrl: string | null;
  websiteUrl: string | null;
  instagramUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MockAnimal {
  id: string;
  publisherId: string;
  name: string;
  species: Species;
  breed: string | null;
  sex: Sex;
  size: Size;
  ageCategory: AgeCategory;
  approximateAgeMonths: number | null;
  description: string;
  healthDetails: string | null;
  isNeutered: boolean;
  isVaccinated: boolean;
  isDewormed: boolean;
  specialNeeds: boolean;
  specialNeedsDescription: string | null;
  modality: Modality;
  status: AnimalStatus;
  province: string;
  city: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MockAnimalImage {
  id: string;
  animalId: string;
  url: string;
  publicId: string;
  isMain: boolean;
  order: number;
  createdAt: Date;
}

export interface MockAdoptionRequest {
  id: string;
  animalId: string;
  applicantId: string;
  type: Modality;
  status: RequestStatus;
  message: string;
  phone: string;
  address: string | null;
  hasOtherPets: boolean;
  hasYard: boolean;
  housingType: string | null;
  landlordAllowsPets: boolean | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MockFollowUp {
  id: string;
  animalId: string;
  adopterId: string;
  guardianId: string;
  startDate: Date;
  endDate: Date;
  durationMonths: number;
  status: FollowUpStatus;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MockFollowUpReport {
  id: string;
  followUpId: string;
  monthNumber: number;
  dueDate: Date;
  submittedAt: Date | null;
  imageUrl: string | null;
  imagePublicId: string | null;
  notes: string | null;
  status: ReportStatus;
  reminderSentAt: Date | null;
  alertSentAt: Date | null;
  criticalAlertSentAt?: Date | null;
  reviewedByGuardian: boolean;
  guardianFeedback: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MockReport {
  id: string;
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description: string;
  status: ReportReviewStatus;
  resolutionNotes: string | null;
  resolvedByAdminId: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MockRateLimitHit {
  key: string;
  count: number;
  windowStart: Date;
  blockedUntil: Date | null;
  updatedAt: Date;
}

// In-memory collections
export const db = {
  users: [] as MockUser[],
  institutionalProfiles: [] as MockInstitutionalProfile[],
  animals: [] as MockAnimal[],
  animalImages: [] as MockAnimalImage[],
  adoptionRequests: [] as MockAdoptionRequest[],
  followUps: [] as MockFollowUp[],
  followUpReports: [] as MockFollowUpReport[],
  reports: [] as MockReport[],
  rateLimitHits: [] as MockRateLimitHit[],
};

type CollectionName = keyof typeof db;

export function resetMockDb() {
  for (const key of Object.keys(db) as CollectionName[]) {
    (db as any)[key] = [];
  }
}

// ====================================================================
// Esquema: colecciones, relaciones, defaults y restricciones únicas
// ====================================================================

interface RelationSpec {
  target: CollectionName;
  kind: "one" | "many";
  /** Campo del registro actual. */
  localKey: string;
  /** Campo del registro relacionado. */
  foreignKey: string;
}

const RELATIONS: Record<CollectionName, Record<string, RelationSpec>> = {
  users: {
    institutionalProfile: { target: "institutionalProfiles", kind: "one", localKey: "id", foreignKey: "userId" },
    publishedAnimals: { target: "animals", kind: "many", localKey: "id", foreignKey: "publisherId" },
    adoptionRequests: { target: "adoptionRequests", kind: "many", localKey: "id", foreignKey: "applicantId" },
    adoptionsAsAdopter: { target: "followUps", kind: "many", localKey: "id", foreignKey: "adopterId" },
    adoptionsAsGuardian: { target: "followUps", kind: "many", localKey: "id", foreignKey: "guardianId" },
    submittedReports: { target: "reports", kind: "many", localKey: "id", foreignKey: "reporterId" },
  },
  institutionalProfiles: {
    user: { target: "users", kind: "one", localKey: "userId", foreignKey: "id" },
  },
  animals: {
    publisher: { target: "users", kind: "one", localKey: "publisherId", foreignKey: "id" },
    images: { target: "animalImages", kind: "many", localKey: "id", foreignKey: "animalId" },
    adoptionRequests: { target: "adoptionRequests", kind: "many", localKey: "id", foreignKey: "animalId" },
    followUps: { target: "followUps", kind: "many", localKey: "id", foreignKey: "animalId" },
  },
  animalImages: {
    animal: { target: "animals", kind: "one", localKey: "animalId", foreignKey: "id" },
  },
  adoptionRequests: {
    animal: { target: "animals", kind: "one", localKey: "animalId", foreignKey: "id" },
    applicant: { target: "users", kind: "one", localKey: "applicantId", foreignKey: "id" },
  },
  followUps: {
    animal: { target: "animals", kind: "one", localKey: "animalId", foreignKey: "id" },
    adopter: { target: "users", kind: "one", localKey: "adopterId", foreignKey: "id" },
    guardian: { target: "users", kind: "one", localKey: "guardianId", foreignKey: "id" },
    reports: { target: "followUpReports", kind: "many", localKey: "id", foreignKey: "followUpId" },
  },
  followUpReports: {
    followUp: { target: "followUps", kind: "one", localKey: "followUpId", foreignKey: "id" },
  },
  reports: {
    reporter: { target: "users", kind: "one", localKey: "reporterId", foreignKey: "id" },
  },
  rateLimitHits: {},
};

function defaultsFor(collection: CollectionName): Record<string, any> {
  const now = new Date();
  const base = { createdAt: now, updatedAt: now };
  switch (collection) {
    case "users":
      return {
        ...base,
        id: crypto.randomUUID(),
        passwordHash: null,
        googleId: null,
        role: Role.PARTICULAR,
        phone: null,
        address: null,
        avatarUrl: null,
        isEmailVerified: false,
        verificationToken: null,
        verificationExpires: null,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        tokenVersion: 0,
        deletedAt: null,
      };
    case "institutionalProfiles":
      return {
        ...base,
        id: crypto.randomUUID(),
        verificationStatus: VerificationStatus.PENDIENTE,
        verificationNotes: null,
        verifiedAt: null,
        verifiedByAdminId: null,
        documentUrl: null,
        websiteUrl: null,
        instagramUrl: null,
        deletedAt: null,
      };
    case "animals":
      return {
        ...base,
        id: crypto.randomUUID(),
        breed: null,
        approximateAgeMonths: null,
        healthDetails: null,
        isNeutered: false,
        isVaccinated: false,
        isDewormed: false,
        specialNeeds: false,
        specialNeedsDescription: null,
        modality: Modality.ADOPCION_DEFINITIVA,
        status: AnimalStatus.DISPONIBLE,
        deletedAt: null,
      };
    case "animalImages":
      return { createdAt: now, id: crypto.randomUUID(), isMain: false, order: 0 };
    case "adoptionRequests":
      return {
        ...base,
        id: crypto.randomUUID(),
        type: Modality.ADOPCION_DEFINITIVA,
        status: RequestStatus.PENDIENTE,
        address: null,
        hasOtherPets: false,
        hasYard: false,
        housingType: null,
        landlordAllowsPets: null,
        rejectionReason: null,
        deletedAt: null,
      };
    case "followUps":
      return {
        ...base,
        id: crypto.randomUUID(),
        startDate: now,
        durationMonths: 6,
        status: FollowUpStatus.ACTIVO,
        deletedAt: null,
      };
    case "followUpReports":
      return {
        ...base,
        id: crypto.randomUUID(),
        submittedAt: null,
        imageUrl: null,
        imagePublicId: null,
        notes: null,
        status: ReportStatus.PENDIENTE,
        reminderSentAt: null,
        alertSentAt: null,
        criticalAlertSentAt: null,
        reviewedByGuardian: false,
        guardianFeedback: null,
      };
    case "reports":
      return {
        ...base,
        id: crypto.randomUUID(),
        status: ReportReviewStatus.PENDIENTE,
        resolutionNotes: null,
        resolvedByAdminId: null,
        resolvedAt: null,
        deletedAt: null,
      };
    case "rateLimitHits":
      return { count: 0, windowStart: now, blockedUntil: null, updatedAt: now };
  }
}

interface UniqueConstraint {
  fields: string[];
  /** Índice parcial: solo aplica a filas que cumplen la condición. */
  when?: (row: any) => boolean;
}

const ACTIVE_REQUEST = [RequestStatus.PENDIENTE, RequestStatus.EN_REVISION] as string[];
const ACTIVE_FOLLOWUP = [FollowUpStatus.ACTIVO, FollowUpStatus.EN_MORA, FollowUpStatus.ALERTA_DISPARADA] as string[];

const UNIQUES: Record<CollectionName, UniqueConstraint[]> = {
  users: [
    { fields: ["id"] },
    { fields: ["email"] },
    { fields: ["googleId"] },
    { fields: ["verificationToken"] },
    { fields: ["resetPasswordToken"] },
  ],
  institutionalProfiles: [{ fields: ["id"] }, { fields: ["userId"] }, { fields: ["cuit"] }],
  animals: [{ fields: ["id"] }],
  animalImages: [{ fields: ["id"] }],
  adoptionRequests: [
    { fields: ["id"] },
    {
      fields: ["animalId", "applicantId"],
      when: (r) => ACTIVE_REQUEST.includes(r.status) && r.deletedAt === null,
    },
  ],
  followUps: [
    { fields: ["id"] },
    { fields: ["animalId"], when: (r) => ACTIVE_FOLLOWUP.includes(r.status) && r.deletedAt === null },
  ],
  followUpReports: [{ fields: ["id"] }, { fields: ["followUpId", "monthNumber"] }],
  reports: [{ fields: ["id"] }],
  rateLimitHits: [{ fields: ["key"] }],
};

function prismaError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code, name: "PrismaClientKnownRequestError" });
}

function assertUnique(collection: CollectionName, candidate: any, ignore?: any) {
  for (const constraint of UNIQUES[collection]) {
    if (constraint.when && !constraint.when(candidate)) continue;
    const values = constraint.fields.map((f) => candidate[f]);
    if (values.some((v) => v === null || v === undefined)) continue;
    const clash = (db[collection] as any[]).some(
      (row) =>
        row !== ignore &&
        (!constraint.when || constraint.when(row)) &&
        constraint.fields.every((f, i) => valuesEqual(row[f], values[i]))
    );
    if (clash) {
      throw prismaError("P2002", `Unique constraint failed on the fields: (${constraint.fields.join(", ")})`);
    }
  }
}

// ====================================================================
// Motor de filtros
// ====================================================================

function valuesEqual(a: any, b: any): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

function compare(a: any, b: any): number {
  const av = a instanceof Date ? a.getTime() : a;
  const bv = b instanceof Date ? b.getTime() : b;
  if (av === bv) return 0;
  if (av === null || av === undefined) return -1;
  if (bv === null || bv === undefined) return 1;
  return av < bv ? -1 : 1;
}

const FILTER_OPERATORS = new Set([
  "equals",
  "in",
  "notIn",
  "not",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
  "startsWith",
  "endsWith",
  "mode",
]);

function isOperatorObject(filter: any): boolean {
  return (
    filter !== null &&
    typeof filter === "object" &&
    !(filter instanceof Date) &&
    !Array.isArray(filter) &&
    Object.keys(filter).length > 0 &&
    Object.keys(filter).every((k) => FILTER_OPERATORS.has(k))
  );
}

/** Evalúa un filtro de campo escalar de Prisma. */
export function matchesFilter(val: any, filter: any): boolean {
  if (filter === undefined) return true;
  if (filter === null) return val === null || val === undefined;
  if (!isOperatorObject(filter)) {
    if (typeof filter === "object" && !(filter instanceof Date)) {
      // Prisma rechazaría un objeto que no es un filtro válido
      throw prismaError("P2009", "Invalid filter object");
    }
    return valuesEqual(val, filter);
  }

  const insensitive = filter.mode === "insensitive";
  const norm = (v: any) => (insensitive && typeof v === "string" ? v.toLowerCase() : v);

  if ("equals" in filter && !valuesEqual(norm(val), norm(filter.equals))) return false;
  if ("in" in filter && !(filter.in as any[]).some((x) => valuesEqual(val, x))) return false;
  if ("notIn" in filter && (filter.notIn as any[]).some((x) => valuesEqual(val, x))) return false;
  if ("not" in filter) {
    const n = filter.not;
    if (isOperatorObject(n)) {
      if (matchesFilter(val, n)) return false;
    } else if (n === null) {
      if (val === null || val === undefined) return false;
    } else if (valuesEqual(val, n)) {
      return false;
    }
  }
  if ("gt" in filter && !(val !== null && val !== undefined && compare(val, filter.gt) > 0)) return false;
  if ("gte" in filter && !(val !== null && val !== undefined && compare(val, filter.gte) >= 0)) return false;
  if ("lt" in filter && !(val !== null && val !== undefined && compare(val, filter.lt) < 0)) return false;
  if ("lte" in filter && !(val !== null && val !== undefined && compare(val, filter.lte) <= 0)) return false;
  if ("contains" in filter && !String(norm(val ?? "")).includes(String(norm(filter.contains)))) return false;
  if ("startsWith" in filter && !String(norm(val ?? "")).startsWith(String(norm(filter.startsWith)))) return false;
  if ("endsWith" in filter && !String(norm(val ?? "")).endsWith(String(norm(filter.endsWith)))) return false;
  return true;
}

function relatedOne(collection: CollectionName, row: any, rel: RelationSpec): any | null {
  return (db[rel.target] as any[]).find((r) => valuesEqual(r[rel.foreignKey], row[rel.localKey])) || null;
}

function relatedMany(collection: CollectionName, row: any, rel: RelationSpec): any[] {
  return (db[rel.target] as any[]).filter((r) => valuesEqual(r[rel.foreignKey], row[rel.localKey]));
}

export function matchWhere(collection: CollectionName, row: any, where: any): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === "AND") {
      const list = Array.isArray(cond) ? cond : [cond];
      if (!list.every((w) => matchWhere(collection, row, w))) return false;
      continue;
    }
    if (key === "OR") {
      if (!(cond as any[]).some((w) => matchWhere(collection, row, w))) return false;
      continue;
    }
    if (key === "NOT") {
      const list = Array.isArray(cond) ? cond : [cond];
      if (list.some((w) => matchWhere(collection, row, w))) return false;
      continue;
    }

    const rel = RELATIONS[collection][key];
    if (rel) {
      if (rel.kind === "one") {
        const related = relatedOne(collection, row, rel);
        const c: any = cond;
        if (c === null || c?.is === null) {
          if (related !== null) return false;
          continue;
        }
        const nested = c?.is ?? c?.isNot ?? c;
        if (!related) return false;
        const ok = matchWhere(rel.target, related, nested);
        if (c?.isNot ? ok : !ok) return false;
      } else {
        const items = relatedMany(collection, row, rel);
        const c: any = cond;
        if (c.some && !items.some((i) => matchWhere(rel.target, i, c.some))) return false;
        if (c.every && !items.every((i) => matchWhere(rel.target, i, c.every))) return false;
        if (c.none && items.some((i) => matchWhere(rel.target, i, c.none))) return false;
      }
      continue;
    }

    // Clave compuesta de unique (ej. followUpId_monthNumber)
    if (key.includes("_") && cond && typeof cond === "object" && !isOperatorObject(cond) && !(cond instanceof Date)) {
      if (!Object.entries(cond as any).every(([k, v]) => valuesEqual(row[k], v))) return false;
      continue;
    }

    if (!matchesFilter(row[key], cond)) return false;
  }
  return true;
}

// ====================================================================
// Proyección (include / select / _count / orderBy / take)
// ====================================================================

function sortRows(rows: any[], orderBy: any): any[] {
  if (!orderBy) return rows;
  const orders = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const o of orders) {
      const [field, dir] = Object.entries(o)[0] as [string, string];
      const c = compare(a[field], b[field]);
      if (c !== 0) return dir === "desc" ? -c : c;
    }
    return 0;
  });
}

function projectRelation(collection: CollectionName, row: any, relName: string, arg: any): any {
  const rel = RELATIONS[collection][relName];
  if (rel.kind === "one") {
    const related = relatedOne(collection, row, rel);
    return related ? project(rel.target, related, arg === true ? undefined : arg) : null;
  }
  let items = relatedMany(collection, row, rel);
  if (arg && arg !== true) {
    if (arg.where) items = items.filter((i) => matchWhere(rel.target, i, arg.where));
    items = sortRows(items, arg.orderBy);
    if (arg.skip) items = items.slice(arg.skip);
    if (arg.take !== undefined) items = items.slice(0, arg.take);
  }
  return items.map((i) => project(rel.target, i, arg === true ? undefined : arg));
}

function projectCount(collection: CollectionName, row: any, arg: any): Record<string, number> {
  const result: Record<string, number> = {};
  const select = arg === true ? Object.fromEntries(Object.keys(RELATIONS[collection]).map((k) => [k, true])) : arg.select;
  for (const [relName, relArg] of Object.entries(select || {})) {
    const rel = RELATIONS[collection][relName];
    if (!rel || rel.kind !== "many") continue;
    let items = relatedMany(collection, row, rel);
    if (relArg && relArg !== true && (relArg as any).where) {
      items = items.filter((i) => matchWhere(rel.target, i, (relArg as any).where));
    }
    result[relName] = items.length;
  }
  return result;
}

function project(collection: CollectionName, row: any, args?: { select?: any; include?: any }): any {
  if (args?.select) {
    const out: any = {};
    for (const [key, val] of Object.entries(args.select)) {
      if (!val) continue;
      if (key === "_count") out._count = projectCount(collection, row, val);
      else if (RELATIONS[collection][key]) out[key] = projectRelation(collection, row, key, val);
      else out[key] = row[key];
    }
    return out;
  }
  const out: any = { ...row };
  if (args?.include) {
    for (const [key, val] of Object.entries(args.include)) {
      if (!val) continue;
      if (key === "_count") out._count = projectCount(collection, row, val);
      else if (RELATIONS[collection][key]) out[key] = projectRelation(collection, row, key, val);
    }
  }
  return out;
}

// ====================================================================
// Escritura
// ====================================================================

function applyData(current: any, data: any): any {
  const next = { ...current };
  for (const [key, val] of Object.entries(data || {})) {
    if (val === undefined) continue;
    if (val !== null && typeof val === "object" && !(val instanceof Date) && !Array.isArray(val)) {
      const v: any = val;
      if ("increment" in v) next[key] = (next[key] ?? 0) + v.increment;
      else if ("decrement" in v) next[key] = (next[key] ?? 0) - v.decrement;
      else if ("multiply" in v) next[key] = (next[key] ?? 0) * v.multiply;
      else if ("set" in v) next[key] = v.set;
      else next[key] = val;
      continue;
    }
    next[key] = val;
  }
  return next;
}

function buildRecord(collection: CollectionName, data: any): any {
  const scalarData: any = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (RELATIONS[collection][k]) continue; // escrituras anidadas no soportadas
    if (v !== undefined) scalarData[k] = v;
  }
  return { ...defaultsFor(collection), ...scalarData };
}

function createModel(collection: CollectionName) {
  const rows = () => db[collection] as any[];

  const findAll = (where: any) => rows().filter((r) => matchWhere(collection, r, where));

  return {
    async findMany(args: any = {}) {
      let list = findAll(args.where);
      list = sortRows(list, args.orderBy);
      if (args.skip) list = list.slice(args.skip);
      if (args.take !== undefined) list = list.slice(0, args.take);
      return list.map((r) => project(collection, r, args));
    },

    async findFirst(args: any = {}) {
      let list = findAll(args.where);
      list = sortRows(list, args.orderBy);
      return list.length ? project(collection, list[0], args) : null;
    },

    async findUnique(args: any = {}) {
      const found = rows().find((r) => matchWhere(collection, r, args.where));
      return found ? project(collection, found, args) : null;
    },

    async count(args: any = {}) {
      return findAll(args.where).length;
    },

    async create(args: any) {
      const record = buildRecord(collection, args.data);
      assertUnique(collection, record);
      rows().push(record);
      return project(collection, record, args);
    },

    async createMany(args: any) {
      const items = Array.isArray(args.data) ? args.data : [args.data];
      for (const item of items) {
        const record = buildRecord(collection, item);
        assertUnique(collection, record);
        rows().push(record);
      }
      return { count: items.length };
    },

    async update(args: any) {
      const list = rows();
      const idx = list.findIndex((r) => matchWhere(collection, r, args.where));
      if (idx === -1) throw prismaError("P2025", "Record to update not found.");
      const updated = applyData(list[idx], args.data);
      if ("updatedAt" in updated) updated.updatedAt = new Date();
      assertUnique(collection, updated, list[idx]);
      list[idx] = updated;
      return project(collection, updated, args);
    },

    async updateMany(args: any = {}) {
      const list = rows();
      let count = 0;
      for (let i = 0; i < list.length; i++) {
        if (!matchWhere(collection, list[i], args.where)) continue;
        const updated = applyData(list[i], args.data);
        if ("updatedAt" in updated) updated.updatedAt = new Date();
        assertUnique(collection, updated, list[i]);
        list[i] = updated;
        count++;
      }
      return { count };
    },

    async upsert(args: any) {
      const list = rows();
      const idx = list.findIndex((r) => matchWhere(collection, r, args.where));
      if (idx === -1) {
        const record = buildRecord(collection, args.create);
        assertUnique(collection, record);
        list.push(record);
        return project(collection, record, args);
      }
      const updated = applyData(list[idx], args.update);
      if ("updatedAt" in updated) updated.updatedAt = new Date();
      list[idx] = updated;
      return project(collection, updated, args);
    },

    async delete(args: any) {
      const list = rows();
      const idx = list.findIndex((r) => matchWhere(collection, r, args.where));
      if (idx === -1) throw prismaError("P2025", "Record to delete does not exist.");
      const [removed] = list.splice(idx, 1);
      return project(collection, removed, args);
    },

    async deleteMany(args: any = {}) {
      const before = rows().length;
      (db as any)[collection] = rows().filter((r) => !matchWhere(collection, r, args.where));
      return { count: before - (db[collection] as any[]).length };
    },
  };
}

function snapshot() {
  const copy: any = {};
  for (const key of Object.keys(db) as CollectionName[]) {
    copy[key] = (db[key] as any[]).map((r) => ({ ...r }));
  }
  return copy;
}

function restore(copy: any) {
  for (const key of Object.keys(db) as CollectionName[]) {
    (db as any)[key] = copy[key];
  }
}

export const mockPrisma: any = {
  user: createModel("users"),
  institutionalProfile: createModel("institutionalProfiles"),
  animal: createModel("animals"),
  animalImage: createModel("animalImages"),
  adoptionRequest: createModel("adoptionRequests"),
  followUp: createModel("followUps"),
  followUpReport: createModel("followUpReports"),
  report: createModel("reports"),
  rateLimitHit: createModel("rateLimitHits"),

  async $transaction(arg: any) {
    if (Array.isArray(arg)) {
      return Promise.all(arg);
    }
    if (typeof arg === "function") {
      const backup = snapshot();
      try {
        return await arg(mockPrisma);
      } catch (err) {
        restore(backup); // ROLLBACK
        throw err;
      }
    }
    throw new Error("Invalid transaction argument");
  },

  async $disconnect() {},
};

// Set globally so prisma.ts automatically uses this mock
(globalThis as any).prismaGlobal = mockPrisma;
