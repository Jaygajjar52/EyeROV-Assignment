import { apiRequest } from './client';
import type {
  CreateEquipmentInput,
  Equipment,
  EquipmentHistoryEntry,
  EquipmentListParams,
  EquipmentType,
  PageResponse,
  UpdateEquipmentInput,
} from './types';

export function listEquipmentTypes(signal?: AbortSignal): Promise<EquipmentType[]> {
  return apiRequest<EquipmentType[]>('/api/equipment-types', { signal });
}

export function listEquipment(
  params: EquipmentListParams,
  signal?: AbortSignal,
): Promise<PageResponse<Equipment>> {
  const search = new URLSearchParams();
  search.set('page', String(params.page));
  search.set('size', String(params.size));
  if (params.status) {
    search.set('status', params.status);
  }
  if (params.typeId !== undefined) {
    search.set('typeId', String(params.typeId));
  }
  const query = params.q?.trim();
  if (query) {
    search.set('q', query);
  }
  return apiRequest<PageResponse<Equipment>>(`/api/equipment?${search.toString()}`, { signal });
}

export function getEquipment(id: number, signal?: AbortSignal): Promise<Equipment> {
  return apiRequest<Equipment>(`/api/equipment/${id}`, { signal });
}

export function createEquipment(input: CreateEquipmentInput): Promise<Equipment> {
  return apiRequest<Equipment>('/api/equipment', { method: 'POST', body: input });
}

export function updateEquipment(id: number, input: UpdateEquipmentInput): Promise<Equipment> {
  return apiRequest<Equipment>(`/api/equipment/${id}`, { method: 'PUT', body: input });
}

export function deleteEquipment(id: number, version: number): Promise<void> {
  const query = new URLSearchParams({ version: String(version) });
  return apiRequest<void>(`/api/equipment/${id}?${query.toString()}`, { method: 'DELETE' });
}

export function listEquipmentHistory(
  id: number,
  page: number,
  size: number,
  signal?: AbortSignal,
): Promise<PageResponse<EquipmentHistoryEntry>> {
  const search = new URLSearchParams({ page: String(page), size: String(size) });
  return apiRequest<PageResponse<EquipmentHistoryEntry>>(
    `/api/equipment/${id}/history?${search.toString()}`,
    { signal },
  );
}
