import { isEquipmentStatus } from '../api/types';
import type { EquipmentLiveEvent, EquipmentLiveEventType } from './types';

const EVENT_TYPES: readonly EquipmentLiveEventType[] = ['CREATED', 'UPDATED', 'DELETED'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Parses one live-update frame. Unrecognised payloads are ignored so a protocol change or a
 * stray frame never breaks the page; the next REST refresh remains the source of truth.
 */
export function parseEquipmentLiveEvent(raw: string): EquipmentLiveEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed)) {
    return null;
  }
  const { eventId, type, equipmentId, name, typeId, status, version, actor, occurredAt } = parsed;
  if (
    !isNonEmptyString(eventId) ||
    !EVENT_TYPES.includes(type as EquipmentLiveEventType) ||
    !isFiniteNumber(equipmentId) ||
    !isNonEmptyString(name) ||
    !isFiniteNumber(typeId) ||
    typeof status !== 'string' ||
    !isEquipmentStatus(status) ||
    !isFiniteNumber(version) ||
    !isNonEmptyString(actor) ||
    !isNonEmptyString(occurredAt)
  ) {
    return null;
  }
  return {
    eventId,
    type: type as EquipmentLiveEventType,
    equipmentId,
    name,
    typeId,
    status,
    version,
    actor,
    occurredAt,
  };
}
