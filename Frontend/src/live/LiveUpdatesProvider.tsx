import { Client, ReconnectionTimeMode } from '@stomp/stompjs';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getAccessToken } from '../auth/storage';
import { useAuth } from '../auth/useAuth';
import { useToast } from '../toast/useToast';
import { LiveContext, type EquipmentLiveListener, type LiveContextValue } from './LiveContext';
import { parseEquipmentLiveEvent } from './parseEvent';
import type { EquipmentLiveEvent, LiveStatus } from './types';

const EQUIPMENT_TOPIC = '/topic/equipment';
const RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 15000;
const HEARTBEAT_MS = 10000;
const CONNECTION_TIMEOUT_MS = 8000;

interface ConnectionState {
  token: string;
  status: LiveStatus;
}

function brokerUrl(): string {
  // Served same-origin by Vite (dev/preview) or nginx in Docker, both proxying /ws to Spring.
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function describeEvent(event: EquipmentLiveEvent): string {
  const action =
    event.type === 'CREATED' ? 'added' : event.type === 'UPDATED' ? 'updated' : 'deleted';
  return `Live update: “${event.name}” was ${action} by ${event.actor}.`;
}

export function LiveUpdatesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { notify } = useToast();
  const token = session?.token ?? null;
  const username = session?.user.username ?? null;
  const [connection, setConnection] = useState<ConnectionState>({ token: '', status: 'live' });
  const listeners = useRef(new Set<EquipmentLiveListener>());
  const reconnectListeners = useRef(new Set<() => void>());

  const subscribe = useCallback((listener: EquipmentLiveListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const onReconnect = useCallback((listener: () => void) => {
    reconnectListeners.current.add(listener);
    return () => {
      reconnectListeners.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!token || !username) {
      return undefined;
    }
    let active = true;
    let hasConnected = false;
    let subscription: { unsubscribe: () => void } | null = null;
    const setStatus = (status: LiveStatus) => {
      if (active) {
        setConnection({ token, status });
      }
    };

    const client = new Client({
      brokerURL: brokerUrl(),
      connectHeaders: { Authorization: `Bearer ${token}` },
      reconnectDelay: RECONNECT_DELAY_MS,
      maxReconnectDelay: MAX_RECONNECT_DELAY_MS,
      reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
      heartbeatIncoming: HEARTBEAT_MS,
      heartbeatOutgoing: HEARTBEAT_MS,
      connectionTimeout: CONNECTION_TIMEOUT_MS,
      debug: () => {},
      beforeConnect: () => {
        if (!active) {
          return;
        }
        const currentToken = getAccessToken();
        if (!currentToken) {
          // Session expired or was cleared in another tab; never reconnect with a stale token.
          setStatus('offline');
          active = false;
          subscription?.unsubscribe();
          subscription = null;
          void client.deactivate();
          return;
        }
        client.connectHeaders = { Authorization: `Bearer ${currentToken}` };
      },
      onConnect: () => {
        if (!active) {
          return;
        }
        const isReconnect = hasConnected;
        hasConnected = true;
        setStatus('live');
        subscription = client.subscribe(EQUIPMENT_TOPIC, (message) => {
          if (!active) {
            return;
          }
          const event = parseEquipmentLiveEvent(message.body);
          if (!event) {
            return;
          }
          listeners.current.forEach((listener) => listener(event));
          if (event.actor !== username) {
            notify(describeEvent(event), 'info');
          }
        });
        if (isReconnect) {
          // Events committed while disconnected are not replayed, so resync active views.
          reconnectListeners.current.forEach((listener) => listener());
        }
      },
      onWebSocketClose: () => {
        setStatus('reconnecting');
      },
      onStompError: () => {
        setStatus('reconnecting');
      },
      onWebSocketError: () => {
        setStatus('reconnecting');
      },
    });
    client.activate();

    return () => {
      active = false;
      subscription?.unsubscribe();
      subscription = null;
      void client.deactivate();
    };
  }, [token, username, notify]);

  const status: LiveStatus = !token
    ? 'offline'
    : connection.token === token
      ? connection.status
      : 'connecting';
  const value = useMemo<LiveContextValue>(
    () => ({ status, subscribe, onReconnect }),
    [status, subscribe, onReconnect],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
