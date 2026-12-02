export const ENDPOINTS = {
  AUTH: {
    LOGIN: '/auth/login',
    REGISTER: '/auth/register',
    ME: '/auth/me',
    VERIFY_EMAIL: (token: string) => `/auth/verify-email/${encodeURIComponent(token)}`,
    RESEND_VERIFICATION: '/auth/resend-verification',
    FORGOT_PASSWORD: '/auth/forgot-password',
    RESET_PASSWORD: '/auth/reset-password',
    GOOGLE: '/auth/google',
  },

  USERS: {
    PROFILE: '/users/profile',
    INSTITUTIONAL_VERIFICATION: '/users/institutional-verification',
    INSTITUTIONAL_STATUS: '/users/institutional-status',
  },

  ANIMALS: {
    LIST: '/animals',
    DETAIL: (id: string) => `/animals/${id}`,
    MY_PUBLICATIONS: '/animals/my-publications',
    CREATE: '/animals',
    UPDATE: (id: string) => `/animals/${id}`,
    UPDATE_STATUS: (id: string) => `/animals/${id}/status`,
    DELETE: (id: string) => `/animals/${id}`,
  },

  CONTACTS: {
    APPLY: '/contacts/apply',
    MY_APPLICATIONS: '/contacts/my-applications',
    RECEIVED: '/contacts/received',
    BY_ANIMAL: (animalId: string) => `/contacts/animal/${animalId}`,
    UPDATE_STATUS: (id: string) => `/contacts/${id}/status`,
  },

  FOLLOW_UPS: {
    AS_ADOPTER: '/followups/as-adopter',
    AS_GUARDIAN: '/followups/as-guardian',
    DETAIL: (id: string) => `/followups/${id}`,
    SUBMIT_REPORT: (followUpId: string, monthNumber: number) =>
      `/followups/${followUpId}/report/${monthNumber}`,
    REVIEW_REPORT: (reportId: string) => `/followups/report/${reportId}/review`,
  },

  ADMIN: {
    REPORTS: '/admin/reports',
    RESOLVE_REPORT: (id: string) => `/admin/reports/${id}/resolve`,
    INSTITUTIONS_PENDING: '/admin/institutions/pending',
    VERIFY_INSTITUTION: (id: string) => `/admin/institutions/${id}/verify`,
    STATS: '/admin/stats',
  },
} as const;
