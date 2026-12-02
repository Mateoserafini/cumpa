import { apiClient } from '@/services/apiClient';
import { ENDPOINTS } from '@/services/endpoints';
import type { FollowUpItem } from '../types/tracking.types';
import { compressImage, UPLOAD_TIMEOUT_MS } from '@/utils/imageCompression';

export const trackingService = {
  async getAsGuardian(signal?: AbortSignal): Promise<FollowUpItem[]> {
    const response = await apiClient.get<FollowUpItem[]>(
      ENDPOINTS.FOLLOW_UPS.AS_GUARDIAN,
      ...(signal ? [{ signal }] : [])
    );
    return response.data;
  },

  async getAsAdopter(signal?: AbortSignal): Promise<FollowUpItem[]> {
    const response = await apiClient.get<FollowUpItem[]>(
      ENDPOINTS.FOLLOW_UPS.AS_ADOPTER,
      ...(signal ? [{ signal }] : [])
    );
    return response.data;
  },

  async getFollowUpById(id: string): Promise<FollowUpItem> {
    const response = await apiClient.get<FollowUpItem>(
      ENDPOINTS.FOLLOW_UPS.DETAIL(id)
    );
    return response.data;
  },

  async submitMonthlyReport(
    followUpId: string,
    monthNumber: number,
    imageFile: File,
    notes?: string
  ): Promise<{ message: string; reportId: string; monthNumber: number; status: string; submittedAt: string }> {
    const formData = new FormData();
    formData.append('image', await compressImage(imageFile));
    if (notes) formData.append('notes', notes);

    const response = await apiClient.post(
      ENDPOINTS.FOLLOW_UPS.SUBMIT_REPORT(followUpId, monthNumber),
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        timeout: UPLOAD_TIMEOUT_MS,
      }
    );
    return response.data;
  },

  async reviewReport(
    reportId: string,
    reviewedByGuardian: boolean,
    guardianFeedback?: string
  ): Promise<{ message: string }> {
    const response = await apiClient.patch(
      ENDPOINTS.FOLLOW_UPS.REVIEW_REPORT(reportId),
      {
        reviewedByGuardian,
        guardianFeedback,
      }
    );
    return response.data;
  },
};

export default trackingService;
