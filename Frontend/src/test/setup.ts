import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { resetStompClients } from './stompMock';

// Every test gets a controllable in-memory STOMP client instead of a real WebSocket.
vi.mock('@stomp/stompjs', async () => {
  const mock = await import('./stompMock');
  return { Client: mock.FakeStompClient, ReconnectionTimeMode: mock.ReconnectionTimeMode };
});

afterEach(() => {
  cleanup();
  resetStompClients();
  sessionStorage.clear();
  localStorage.clear();
});
