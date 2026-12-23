import { useId, useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { toApiError } from '../api/problem';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { BrandMark } from '../components/BrandMark';
import { CheckCircleIcon } from '../components/icons';

interface LoginFieldErrors {
  username?: string;
  password?: string;
}

function resolveRedirectTarget(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const candidate = (state as { from?: unknown }).from;
    if (
      typeof candidate === 'string' &&
      candidate.startsWith('/') &&
      !candidate.startsWith('//') &&
      !candidate.startsWith('/login')
    ) {
      return candidate;
    }
  }
  return '/equipment';
}

export function LoginPage() {
  const { session, login, lastLogoutReason } = useAuth();
  const location = useLocation();
  const idPrefix = useId();
  const usernameId = `${idPrefix}-username`;
  const usernameErrorId = `${idPrefix}-username-error`;
  const passwordId = `${idPrefix}-password`;
  const passwordErrorId = `${idPrefix}-password-error`;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const redirectTo = resolveRedirectTarget(location.state);

  if (session) {
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    const errors: LoginFieldErrors = {};
    if (!trimmedUsername) {
      errors.username = 'Username is required.';
    } else if (trimmedUsername.length > 50) {
      errors.username = 'Username must be at most 50 characters.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length > 72) {
      errors.password = 'Password must be at most 72 characters.';
    }
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedUsername, password);
    } catch (error) {
      const apiError = toApiError(error);
      setSubmitting(false);
      if (apiError.status === 400 && apiError.errors.length > 0) {
        const nextErrors: LoginFieldErrors = {};
        let hasUnmapped = false;
        for (const violation of apiError.errors) {
          if (violation.field === 'username' && !nextErrors.username) {
            nextErrors.username = violation.message;
          } else if (violation.field === 'password' && !nextErrors.password) {
            nextErrors.password = violation.message;
          } else {
            hasUnmapped = true;
          }
        }
        setFieldErrors(nextErrors);
        if (hasUnmapped || Object.keys(nextErrors).length === 0) {
          setFormError(apiError.detail);
        }
        return;
      }
      setFormError(apiError.detail);
    }
  }

  return (
    <div className="login-page">
      <div className="login-shell">
        <section className="login-hero" aria-label="EyeROV Equipment Tracker overview">
          <div className="login-hero-top">
            <BrandMark className="brand-mark-hero" />
            <span className="login-hero-brand">EyeROV</span>
          </div>
          <div className="login-hero-copy">
            <p className="eyebrow eyebrow-light">Equipment operations</p>
            <h1>
              Every asset.
              <br />
              Every status.
              <span> One clear view.</span>
            </h1>
            <p className="login-hero-text">
              Track EyeROV equipment from deployment to retirement, with a complete audit trail of
              who changed what and when.
            </p>
            <ul className="login-features">
              <li>
                <CheckCircleIcon />
                <span>Status inventory across every equipment type</span>
              </li>
              <li>
                <CheckCircleIcon />
                <span>Audited history for every status transition</span>
              </li>
              <li>
                <CheckCircleIcon />
                <span>Version checks that stop silent overwrites</span>
              </li>
            </ul>
          </div>
          <p className="login-hero-foot">EyeROV Equipment Tracker</p>
          <div className="sonar-decoration" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </section>

        <section className="login-panel">
          <div className="login-panel-inner">
            <p className="eyebrow">Welcome back</p>
            <h2>Sign in</h2>
            <p className="login-subtitle">Use your tracker account to continue.</p>

            {lastLogoutReason === 'expired' && (
              <Alert variant="info">Your session has expired. Sign in again to continue.</Alert>
            )}
            {formError && <Alert variant="error">{formError}</Alert>}

            <form className="login-form" onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label htmlFor={usernameId}>Username</label>
                <input
                  id={usernameId}
                  type="text"
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    if (fieldErrors.username) {
                      setFieldErrors((previous) => ({ ...previous, username: undefined }));
                    }
                  }}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  aria-invalid={Boolean(fieldErrors.username)}
                  aria-describedby={fieldErrors.username ? usernameErrorId : undefined}
                  disabled={submitting}
                />
                {fieldErrors.username && (
                  <p id={usernameErrorId} className="field-error">
                    {fieldErrors.username}
                  </p>
                )}
              </div>

              <div className="field">
                <label htmlFor={passwordId}>Password</label>
                <div className="password-wrap">
                  <input
                    id={passwordId}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((previous) => ({ ...previous, password: undefined }));
                      }
                    }}
                    autoComplete="current-password"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? passwordErrorId : undefined}
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id={passwordErrorId} className="field-error">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="spinner spinner-sm" aria-hidden="true" />
                    Signing in…
                  </>
                ) : (
                  'Sign in'
                )}
              </button>
            </form>

            <p className="login-help">Accounts are provisioned by the backend administrator.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
