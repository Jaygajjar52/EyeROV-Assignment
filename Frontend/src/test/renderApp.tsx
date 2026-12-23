import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App';
import { AuthProvider } from '../auth/AuthProvider';
import { saveSession, type AuthSession } from '../auth/storage';
import { LiveUpdatesProvider } from '../live/LiveUpdatesProvider';
import { ToastProvider } from '../toast/ToastProvider';

export function createSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    token: 'test-token',
    tokenType: 'Bearer',
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    user: { id: 1, username: 'admin' },
    ...overrides,
  };
}

interface RenderAppOptions {
  initialEntries?: string[];
  session?: AuthSession | null;
}

export function renderApp({
  initialEntries = ['/'],
  session = createSession(),
}: RenderAppOptions = {}) {
  sessionStorage.clear();
  localStorage.clear();
  if (session) {
    saveSession(session);
  }
  const user = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <ToastProvider>
          <LiveUpdatesProvider>
            <App />
          </LiveUpdatesProvider>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
  return { user, ...utils };
}
