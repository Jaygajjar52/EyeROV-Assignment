export type EquipmentStatus = 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE' | 'RETIRED';

export const EQUIPMENT_STATUSES: readonly EquipmentStatus[] = [
  'AVAILABLE',
  'IN_USE',
  'MAINTENANCE',
  'RETIRED',
];

export function isEquipmentStatus(value: string | null | undefined): value is EquipmentStatus {
  return (
    value === 'AVAILABLE' ||
    value === 'IN_USE' ||
    value === 'MAINTENANCE' ||
    value === 'RETIRED'
  );
}

export interface EquipmentType {
  id: number;
  name: string;
}

export interface Equipment {
  id: number;
  name: string;
  typeId: number;
  typeName: string;
  status: EquipmentStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface EquipmentHistoryEntry {
  id: number;
  equipmentId: number;
  previousStatus: EquipmentStatus | null;
  newStatus: EquipmentStatus;
  changedBy: string;
  changedAt: string;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface UserSummary {
  id: number;
  username: string;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  tokenType: string;
  expiresAt: string;
  user: UserSummary;
}

export interface CreateEquipmentInput {
  name: string;
  typeId: number;
  status?: EquipmentStatus;
}

export interface UpdateEquipmentInput {
  name: string;
  typeId: number;
  status: EquipmentStatus;
  version: number;
}

export interface EquipmentListParams {
  page: number;
  size: number;
  status?: EquipmentStatus;
  typeId?: number;
  q?: string;
}

export interface FieldViolation {
  field: string;
  message: string;
}

export interface ProblemDetailPayload {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: FieldViolation[];
}
