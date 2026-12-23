import type {
  Equipment,
  EquipmentHistoryEntry,
  EquipmentType,
  PageResponse,
} from '../api/types';

export const TYPES: EquipmentType[] = [
  { id: 1, name: 'AUV' },
  { id: 2, name: 'Camera' },
  { id: 4, name: 'ROV' },
  { id: 5, name: 'Sensor' },
];

export function makeEquipment(overrides: Partial<Equipment> = {}): Equipment {
  return {
    id: 1,
    name: 'Falcon ROV',
    typeId: 4,
    typeName: 'ROV',
    status: 'AVAILABLE',
    version: 0,
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  };
}

export function makeHistoryEntry(
  overrides: Partial<EquipmentHistoryEntry> = {},
): EquipmentHistoryEntry {
  return {
    id: 1,
    equipmentId: 1,
    previousStatus: null,
    newStatus: 'AVAILABLE',
    changedBy: 'admin',
    changedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  };
}

type PageOverrides<T> = Partial<Omit<PageResponse<T>, 'content'>>;

export function makePage<T>(content: T[], overrides: PageOverrides<T> = {}): PageResponse<T> {
  const size = overrides.size ?? 10;
  const page = overrides.page ?? 0;
  const totalElements = overrides.totalElements ?? content.length;
  const totalPages = overrides.totalPages ?? Math.max(1, Math.ceil(totalElements / size));
  return {
    page,
    size,
    totalElements,
    totalPages,
    first: page === 0,
    last: page >= totalPages - 1,
    ...overrides,
    content,
  };
}
