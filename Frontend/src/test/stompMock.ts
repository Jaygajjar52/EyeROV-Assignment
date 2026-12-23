export const ReconnectionTimeMode = {
  LINEAR: 0,
  EXPONENTIAL: 1,
} as const;

export interface FakeStompFrame {
  headers: Record<string, string>;
  body: string;
}

type MessageCallback = (message: { body: string }) => void;

interface FakeSubscription {
  destination: string;
  callback: MessageCallback;
  unsubscribed: boolean;
}

interface FakeStompConfig {
  brokerURL?: string;
  connectHeaders?: Record<string, string>;
  reconnectDelay?: number;
  maxReconnectDelay?: number;
  reconnectTimeMode?: number;
  heartbeatIncoming?: number;
  heartbeatOutgoing?: number;
  connectionTimeout?: number;
  debug?: (message: string) => void;
  beforeConnect?: () => void | Promise<void>;
  onConnect?: () => void;
  onStompError?: (frame: FakeStompFrame) => void;
  onWebSocketClose?: (event: { code: number; reason: string; wasClean: boolean }) => void;
  onWebSocketError?: () => void;
}

/**
 * Test double for the subset of `@stomp/stompjs` used by LiveUpdatesProvider. Installed globally
 * in src/test/setup.ts so tests never open a real WebSocket; tests drive connection callbacks
 * and deliver frames explicitly.
 */
export class FakeStompClient {
  static instances: FakeStompClient[] = [];

  brokerURL = '';
  connectHeaders: Record<string, string> = {};
  reconnectDelay = 0;
  maxReconnectDelay = 0;
  reconnectTimeMode = ReconnectionTimeMode.LINEAR;
  heartbeatIncoming = 0;
  heartbeatOutgoing = 0;
  connectionTimeout = 0;
  debug?: (message: string) => void;
  beforeConnect?: () => void | Promise<void>;
  onConnect?: () => void;
  onStompError?: (frame: FakeStompFrame) => void;
  onWebSocketClose?: (event: { code: number; reason: string; wasClean: boolean }) => void;
  onWebSocketError?: () => void;

  active = false;
  activateCount = 0;
  deactivateCount = 0;
  readonly subscriptions: FakeSubscription[] = [];

  constructor(config: FakeStompConfig = {}) {
    Object.assign(this, config);
    FakeStompClient.instances.push(this);
  }

  activate(): void {
    this.active = true;
    this.activateCount += 1;
  }

  deactivate(): void {
    this.active = false;
    this.deactivateCount += 1;
    this.subscriptions.forEach((subscription) => {
      subscription.unsubscribed = true;
    });
  }

  subscribe(destination: string, callback: MessageCallback): { unsubscribe: () => void } {
    const subscription: FakeSubscription = { destination, callback, unsubscribed: false };
    this.subscriptions.push(subscription);
    return {
      unsubscribe: () => {
        subscription.unsubscribed = true;
      },
    };
  }

  latestSubscription(destination: string): FakeSubscription | undefined {
    return [...this.subscriptions]
      .reverse()
      .find((subscription) => subscription.destination === destination && !subscription.unsubscribed);
  }

  simulateBeforeConnect(): void {
    void this.beforeConnect?.();
  }

  simulateConnect(): void {
    this.onConnect?.();
  }

  simulateWebSocketClose(code = 1006): void {
    this.subscriptions.forEach((subscription) => {
      subscription.unsubscribed = true;
    });
    this.onWebSocketClose?.({ code, reason: '', wasClean: false });
  }

  simulateStompError(body = ''): void {
    this.onStompError?.({ headers: { message: 'ERROR' }, body });
  }

  simulateWebSocketError(): void {
    this.onWebSocketError?.();
  }

  emit(destination: string, payload: unknown): void {
    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    this.subscriptions.forEach((subscription) => {
      if (!subscription.unsubscribed && subscription.destination === destination) {
        subscription.callback({ body });
      }
    });
  }
}

export function latestStompClient(): FakeStompClient {
  const client = FakeStompClient.instances[FakeStompClient.instances.length - 1];
  if (!client) {
    throw new Error('No STOMP client was created.');
  }
  return client;
}

export function resetStompClients(): void {
  FakeStompClient.instances.length = 0;
}
