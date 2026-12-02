import { apiClient } from '@/services/apiClient';
import { ENDPOINTS } from '@/services/endpoints';
import type {
  CreateAnimalPayload,
  UpdateAnimalPayload,
  CreateAnimalResponse,
  MyPublicationItem,
} from '../types/pet.types';
import type { AnimalStatus } from '@/features/exploration/types/exploration.types';
import { explorationService } from '@/features/exploration/services/explorationService';
import { prepareImagesForUpload, UPLOAD_TIMEOUT_MS } from '@/utils/imageCompression';

export const petService = {
  async createAnimal(
    payload: CreateAnimalPayload | FormData
  ): Promise<CreateAnimalResponse> {
    let formData: FormData;

    if (payload instanceof FormData) {
      formData = payload;
    } else {
      formData = new FormData();
      formData.append('name', payload.name);
      formData.append('species', payload.species);
      if (payload.breed) formData.append('breed', payload.breed);
      formData.append('sex', payload.sex);
      formData.append('size', payload.size);
      formData.append('ageCategory', payload.ageCategory);
      if (payload.approximateAgeMonths) {
        formData.append('approximateAgeMonths', String(payload.approximateAgeMonths));
      }
      formData.append('description', payload.description);
      if (payload.healthDetails) formData.append('healthDetails', payload.healthDetails);
      formData.append('isNeutered', String(Boolean(payload.isNeutered)));
      formData.append('isVaccinated', String(Boolean(payload.isVaccinated)));
      formData.append('isDewormed', String(Boolean(payload.isDewormed)));
      formData.append('specialNeeds', String(Boolean(payload.specialNeeds)));
      if (payload.specialNeedsDescription) {
        formData.append('specialNeedsDescription', payload.specialNeedsDescription);
      }
      formData.append('modality', payload.modality);
      formData.append('province', payload.province);
      formData.append('city', payload.city);

      if (payload.images && payload.images.length > 0) {
        const prepared = await prepareImagesForUpload(payload.images);
        prepared.forEach((file) => {
          formData.append('images', file);
        });
      }
    }

    const response = await apiClient.post<CreateAnimalResponse>(
      ENDPOINTS.ANIMALS.CREATE,
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        timeout: UPLOAD_TIMEOUT_MS,
      }
    );
    explorationService.invalidateCatalog();
    return response.data;
  },

  async getMyPublications(): Promise<MyPublicationItem[]> {
    const response = await apiClient.get<MyPublicationItem[]>(
      ENDPOINTS.ANIMALS.MY_PUBLICATIONS
    );
    return response.data;
  },

  async updateAnimal(
    id: string,
    payload: Partial<UpdateAnimalPayload>
  ): Promise<{ message: string; animal: Partial<MyPublicationItem> }> {
    const response = await apiClient.put<{ message: string; animal: Partial<MyPublicationItem> }>(
      ENDPOINTS.ANIMALS.UPDATE(id),
      payload
    );
    explorationService.invalidateCatalog();
    return response.data;
  },

  async updateStatus(
    id: string,
    status: AnimalStatus
  ): Promise<{ message: string; newStatus?: AnimalStatus; animal: Partial<MyPublicationItem> }> {
    const response = await apiClient.patch<{
      message: string;
      newStatus?: AnimalStatus;
      animal: Partial<MyPublicationItem>;
    }>(ENDPOINTS.ANIMALS.UPDATE_STATUS(id), { status });
    explorationService.invalidateCatalog();
    return response.data;
  },

  async deleteAnimal(id: string): Promise<{ message: string }> {
    const response = await apiClient.delete<{ message: string }>(
      ENDPOINTS.ANIMALS.DELETE(id)
    );
    explorationService.invalidateCatalog();
    return response.data;
  },
};

export default petService;
