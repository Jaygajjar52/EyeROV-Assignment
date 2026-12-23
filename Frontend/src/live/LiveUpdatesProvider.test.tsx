import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as equipmentApi from '../api/equipment';
import { AUTH_STORAGE_KEY } from '../auth/storage';
import { makeEquipment, makeHistoryEntry, makePage, TYPES } from '../test/fixtures';
import { renderApp } from '../test/renderApp';
import {
  FakeStompClient,
  ReconnectionTimeMode,
  latestStompClient,
} from '../test/stompMock';
import type { EquipmentLiveEvent } from './types';

vi.mock('../api/equipment', () => ({
  listEquipmentTypes: vi.fn(),
  listEquipment: vi.fn(),
  getEquipment: vi.fn(),
  createEquipment: vi.fn(),
  updateEquipment: vi.fn(),
  deleteEquipment: vi.fn(),
  listEquipmentHistory: vi.fn(),
}));

const equipmentMock = vi.mocked(equipmentApi);

const falcon = makeEquipment({
  id: 1,
  name: 'Falcon ROV',
  typeId: 4,
  typeName: 'ROV',
  status: 'AVAILABLE',
  version: 0,
});
const triton = makeEquipment({
  id: 2,
  name: 'Triton AUV',
  typeId: 1,
  typeName: 'AUV',
  status: 'IN_USE',
  version: 2,
});

function makeEvent(overrides: Partial<EquipmentLiveEvent> = {}): EquipmentLiveEvent {
  return {
    eventId: 'evt-1',
    type: 'UPDATED',
    equipmentId: 1,
    name: 'Falcon ROV',
    typeId: 4,
    status: 'IN_USE',
    version: 1,
    actor: 'operator',
    occurredAt: '2026-12-23T09:30:00Z',
    ...overrides,
  };
}

function liveStatus(name: string) {
  return screen.getByRole('status', { name: `Live updates: ${name}` });
}

describe('LiveUpdatesProvider', () => {
  beforeEach(() => {
    equipmentMock.listEquipmentTypes.mockResolvedValue(TYPES);
    equipmentMock.listEquipment.mockResolvedValue(makePage([falcon, triton], { totalElements: 2 }));
    equipmentMock.getEquipment.mockResolvedValue(falcon);
    equipmentMock.listEquipmentHistory.mockResolvedValue(
      makePage([makeHistoryEntry({ equipmentId: 1 })]),
    );
  });

  it('does not open a STOMP connection without a session', async () => {
    renderApp({ initialEntries: ['/login'], session: null });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(FakeStompClient.instances).toHaveLength(0);
  });

  it('connects with the session JWT, subscribes to the equipment topic, and shows status', async () => {
    renderApp({ initialEntries: ['/equipment'] });
    await screen.findByRole('link', { name: 'Falcon ROV' });

    const client = latestStompClient();
    expect(client.active).toBe(true);
    expect(client.activateCount).toBe(1);
    expect(client.brokerURL).toBe(`ws://${window.location.host}/ws`);
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer test-token' });
    expect(client.reconnectDelay).toBe(1000);
    expect(client.maxReconnectDelay).toBe(15000);
    expect(client.reconnectTimeMode).toBe(ReconnectionTimeMode.EXPONENTIAL);
    expect(client.heartbeatIncoming).toBe(10000);
    expect(client.heartbeatOutgoing).toBe(10000);
    expect(liveStatus('Connecting…')).toBeInTheDocument();

    act(() => {
      client.simulateConnect();
    });

    expect(liveStatus('Live')).toBeInTheDocument();
    expect(client.latestSubscription('/topic/equipment')).toBeDefined();
    expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(1);
  });

  it('refreshes the list on any event but only toasts for other users', async () => {
    renderApp({ initialEntries: ['/equipment'] });
    await screen.findByRole('link', { name: 'Falcon ROV' });
    const client = latestStompClient();
    act(() => {
      client.simulateConnect();
    });

    act(() => {
      client.emit('/topic/equipment', makeEvent({ type: 'UPDATED', actor: 'operator' }));
    });

    expect(
      await screen.findByText('Live update: “Falcon ROV” was updated by operator.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(2);
    });

    act(() => {
      client.emit(
        '/topic/equipment',
        makeEvent({ eventId: 'evt-2', type: 'CREATED', name: 'Triton AUV', actor: 'admin' }),
      );
    });

    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(3);
    });
    expect(screen.queryByText(/Triton AUV” was added/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Live update:/)).toHaveLength(1);
  });

  it('ignores malformed frames and events on other destinations', async () => {
    renderApp({ initialEntries: ['/equipment'] });
    await screen.findByRole('link', { name: 'Falcon ROV' });
    const client = latestStompClient();
    act(() => {
      client.simulateConnect();
      client.emit('/topic/equipment', '{not-json');
      client.emit('/topic/equipment', JSON.stringify({ type: 'UPDATED', equipmentId: 1 }));
      client.emit('/topic/other', makeEvent());
    });

    expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/^Live update:/)).not.toBeInTheDocument();
  });

  it('shows reconnecting after a drop and resubscribes on reconnect', async () => {
    renderApp({ initialEntries: ['/equipment'] });
    await screen.findByRole('link', { name: 'Falcon ROV' });
    const client = latestStompClient();
    act(() => {
      client.simulateConnect();
    });

    act(() => {
      client.simulateWebSocketClose();
    });
    expect(liveStatus('Reconnecting…')).toBeInTheDocument();

    act(() => {
      client.simulateConnect();
    });
    expect(liveStatus('Live')).toBeInTheDocument();
    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(2);
    });
    const activeSubscriptions = client.subscriptions.filter(
      (subscription) => !subscription.unsubscribed && subscription.destination === '/topic/equipment',
    );
    expect(activeSubscriptions).toHaveLength(1);

    act(() => {
      client.emit('/topic/equipment', makeEvent({ eventId: 'evt-3' }));
    });
    expect(
      await screen.findByText('Live update: “Falcon ROV” was updated by operator.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(3);
    });
  });

  it('refreshes an open detail view on matching events and returns to the list on delete', async () => {
    const updated = makeEquipment({ ...falcon, status: 'IN_USE', version: 1 });
    equipmentMock.getEquipment.mockResolvedValueOnce(falcon).mockResolvedValue(updated);
    renderApp({ initialEntries: ['/equipment/1'] });
    expect(
      await screen.findByRole('heading', { name: 'Falcon ROV', level: 1 }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(equipmentMock.getEquipment).toHaveBeenCalledTimes(1);
      expect(equipmentMock.listEquipmentHistory).toHaveBeenCalledTimes(1);
    });
    const client = latestStompClient();
    act(() => {
      client.simulateConnect();
    });

    // Events for other equipment still toast, but do not refetch this record.
    act(() => {
      client.emit(
        '/topic/equipment',
        makeEvent({ equipmentId: 2, name: 'Triton AUV', actor: 'operator' }),
      );
    });
    expect(
      await screen.findByText('Live update: “Triton AUV” was updated by operator.'),
    ).toBeInTheDocument();
    expect(equipmentMock.getEquipment).toHaveBeenCalledTimes(1);
    expect(equipmentMock.listEquipmentHistory).toHaveBeenCalledTimes(1);

    act(() => {
      client.emit('/topic/equipment', makeEvent({ equipmentId: 1, status: 'IN_USE', version: 1 }));
    });
    await waitFor(() => {
      expect(equipmentMock.getEquipment).toHaveBeenCalledTimes(2);
      expect(equipmentMock.listEquipmentHistory).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Version 1')).toBeInTheDocument();

    act(() => {
      client.emit(
        '/topic/equipment',
        makeEvent({ eventId: 'evt-delete', equipmentId: 1, type: 'DELETED', actor: 'operator' }),
      );
    });
    expect(
      await screen.findByRole('heading', { name: 'Equipment', level: 1 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Live update: “Falcon ROV” was deleted by operator.'),
    ).toBeInTheDocument();
    expect(equipmentMock.listEquipment).toHaveBeenCalled();
  });

  it('deactivates the STOMP client on sign out', async () => {
    const { user } = renderApp({ initialEntries: ['/equipment'] });
    await screen.findByRole('link', { name: 'Falcon ROV' });
    const client = latestStompClient();
    act(() => {
      client.simulateConnect();
    });

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(client.deactivateCount).toBe(1);
    });
    expect(client.active).toBe(false);
    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('stops reconnecting and reports offline when the stored token is gone', async () => {
    renderApp({ initialEntries: ['/equipment'] });
    await screen.findByRole('link', { name: 'Falcon ROV' });
    const client = latestStompClient();
    act(() => {
      client.simulateConnect();
    });
    expect(liveStatus('Live')).toBeInTheDocument();

    sessionStorage.clear();
    act(() => {
      client.simulateBeforeConnect();
    });

    expect(liveStatus('Offline')).toBeInTheDocument();
    expect(client.deactivateCount).toBe(1);
    expect(client.active).toBe(false);

    // A close callback arriving after deactivation must not flip the indicator back.
    act(() => {
      client.simulateWebSocketClose();
    });
    expect(liveStatus('Offline')).toBeInTheDocument();
  });
});
