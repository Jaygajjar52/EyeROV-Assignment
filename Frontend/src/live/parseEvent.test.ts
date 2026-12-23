import { describe, expect, it } from 'vitest';
import { parseEquipmentLiveEvent } from './parseEvent';

const VALID_EVENT = {
  eventId: 'd0e7c6a5-1f7a-4ad3-9b4e-2f3b5c6d7e8f',
  type: 'UPDATED',
  equipmentId: 7,
  name: 'Falcon ROV',
  typeId: 4,
  status: 'IN_USE',
  version: 3,
  actor: 'admin',
  occurredAt: '2026-12-23T09:15:00Z',
};

describe('parseEquipmentLiveEvent', () => {
  it('parses a complete equipment event', () => {
    expect(parseEquipmentLiveEvent(JSON.stringify(VALID_EVENT))).toEqual(VALID_EVENT);
  });

  it('parses DELETED events that keep the last known status', () => {
    const deleted = { ...VALID_EVENT, type: 'DELETED', status: 'RETIRED' };
    expect(parseEquipmentLiveEvent(JSON.stringify(deleted))).toEqual(deleted);
  });

  it.each([
    ['malformed JSON', '{not-json'],
    ['a JSON array', '[]'],
    ['a JSON primitive', '"hello"'],
    ['an unknown event type', JSON.stringify({ ...VALID_EVENT, type: 'ARCHIVED' })],
    ['an unknown status', JSON.stringify({ ...VALID_EVENT, status: 'BROKEN' })],
    ['a missing actor', JSON.stringify({ ...VALID_EVENT, actor: '' })],
    ['a non-numeric equipment id', JSON.stringify({ ...VALID_EVENT, equipmentId: '7' })],
    ['a missing occurredAt', JSON.stringify({ ...VALID_EVENT, occurredAt: undefined })],
  ])('ignores %s', (_label, raw) => {
    expect(parseEquipmentLiveEvent(raw)).toBeNull();
  });
});
