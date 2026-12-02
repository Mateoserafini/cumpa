import { apiClient } from '@/services/apiClient';
import { ENDPOINTS } from '@/services/endpoints';
import type {
  SubmitApplicationPayload,
  SubmitApplicationResponse,
  AdoptionRequestItem,
  RequestStatus,
} from '../types/adoption.types';

export const adoptionService = {
  async apply(payload: SubmitApplicationPayload): Promise<SubmitApplicationResponse> {
    const response = await apiClient.post<SubmitApplicationResponse>(
      ENDPOINTS.CONTACTS.APPLY,
      payload
    );
    return response.data;
  },

  async getMyApplications(): Promise<AdoptionRequestItem[]> {
    const response = await apiClient.get<AdoptionRequestItem[]>(
      ENDPOINTS.CONTACTS.MY_APPLICATIONS
    );
    return response.data;
  },

  async getReceived(): Promise<AdoptionRequestItem[]> {
    const response = await apiClient.get<AdoptionRequestItem[]>(
      ENDPOINTS.CONTACTS.RECEIVED
    );
    return response.data;
  },

  async getApplicationsByAnimal(animalId: string): Promise<AdoptionRequestItem[]> {
    const response = await apiClient.get<AdoptionRequestItem[]>(
      ENDPOINTS.CONTACTS.BY_ANIMAL(animalId)
    );
    return response.data;
  },

  async updateStatus(
    id: string,
    status: Extract<RequestStatus, 'APROBADA' | 'RECHAZADA' | 'EN_REVISION'>,
    rejectionReason?: string
  ): Promise<{ message: string; followUpCreated?: boolean; followUpId?: string }> {
    const response = await apiClient.patch(ENDPOINTS.CONTACTS.UPDATE_STATUS(id), {
      status,
      rejectionReason,
    });
    return response.data;
  },
};

export default adoptionService;
