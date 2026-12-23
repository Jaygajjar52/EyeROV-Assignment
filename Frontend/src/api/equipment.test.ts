import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveSession } from '../auth/storage';
import {
  createEquipment,
  deleteEquipment,
  getEquipment,
  listEquipment,
  listEquipmentHistory,
  listEquipmentTypes,
  updateEquipment,
} from './equipment';

function okResponse(body?: unknown, status = 200): Response {
  return {
    status,
    ok: true,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  } as Response;
}

describe('equipment api', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    saveSession({
      token: 'token-123',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      user: { id: 1, username: 'admin' },
    });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  function lastCall(): { url: string; init: RequestInit } {
    const call = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    return { url: call[0], init: call[1] };
  }

  it('requests the sorted equipment types list', async () => {
    fetchMock.mockResolvedValue(okResponse([{ id: 1, name: 'AUV' }]));

    await expect(listEquipmentTypes()).resolves.toEqual([{ id: 1, name: 'AUV' }]);
    expect(lastCall().url).toBe('/api/equipment-types');
    expect(lastCall().init.method).toBe('GET');
  });

  it('builds list query strings from only the provided filters', async () => {
    fetchMock.mockResolvedValue(okResponse({ content: [] }));

    await listEquipment({ page: 2, size: 10 });
    expect(lastCall().url).toBe('/api/equipment?page=2&size=10');

    await listEquipment({
      page: 0,
      size: 10,
      status: 'IN_USE',
      typeId: 4,
      q: '  falcon  ',
    });
    expect(lastCall().url).toBe('/api/equipment?page=0&size=10&status=IN_USE&typeId=4&q=falcon');

    await listEquipment({ page: 1, size: 10, q: '   ' });
    expect(lastCall().url).toBe('/api/equipment?page=1&size=10');
  });

  it('fetches a single equipment item by id', async () => {
    fetchMock.mockResolvedValue(okResponse({ id: 7 }));

    await expect(getEquipment(7)).resolves.toEqual({ id: 7 });
    expect(lastCall().url).toBe('/api/equipment/7');
    expect(lastCall().init.method).toBe('GET');
  });

  it('creates equipment with a JSON POST body', async () => {
    fetchMock.mockResolvedValue(okResponse({ id: 11 }, 201));

    await expect(
      createEquipment({ name: 'Falcon ROV', typeId: 4, status: 'AVAILABLE' }),
    ).resolves.toEqual({ id: 11 });
    expect(lastCall().url).toBe('/api/equipment');
    expect(lastCall().init.method).toBe('POST');
    expect(lastCall().init.body).toBe(
      JSON.stringify({ name: 'Falcon ROV', typeId: 4, status: 'AVAILABLE' }),
    );
  });

  it('updates equipment with a JSON PUT body including the version', async () => {
    fetchMock.mockResolvedValue(okResponse({ id: 11, version: 3 }));

    await updateEquipment(11, {
      name: 'Falcon ROV II',
      typeId: 4,
      status: 'MAINTENANCE',
      version: 2,
    });

    expect(lastCall().url).toBe('/api/equipment/11');
    expect(lastCall().init.method).toBe('PUT');
    expect(lastCall().init.body).toBe(
      JSON.stringify({
        name: 'Falcon ROV II',
        typeId: 4,
        status: 'MAINTENANCE',
        version: 2,
      }),
    );
  });

  it('deletes equipment with the expected version as a query parameter', async () => {
    fetchMock.mockResolvedValue(okResponse(undefined, 204));

    await expect(deleteEquipment(11, 3)).resolves.toBeUndefined();
    expect(lastCall().url).toBe('/api/equipment/11?version=3');
    expect(lastCall().init.method).toBe('DELETE');
  });

  it('requests paged equipment history', async () => {
    fetchMock.mockResolvedValue(okResponse({ content: [] }));

    await listEquipmentHistory(11, 1, 10);
    expect(lastCall().url).toBe('/api/equipment/11/history?page=1&size=10');
    expect(lastCall().init.method).toBe('GET');
  });
});
