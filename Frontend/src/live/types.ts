import type { EquipmentStatus } from '../api/types';

export type EquipmentLiveEventType = 'CREATED' | 'UPDATED' | 'DELETED';

/** Broadcast by the backend on `/topic/equipment` after an equipment transaction commits. */
export interface EquipmentLiveEvent {
  eventId: string;
  type: EquipmentLiveEventType;
  equipmentId: number;
  name: string;
  typeId: number;
  status: EquipmentStatus;
  version: number;
  actor: string;
  occurredAt: string;
}

export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';
