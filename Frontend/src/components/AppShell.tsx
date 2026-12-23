import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useToast } from '../toast/useToast';
import { BrandMark } from './BrandMark';
import { LiveStatusIndicator } from './LiveStatusIndicator';

export function AppShell() {
  const { session, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const username = session?.user.username ?? '';
  const initials = username.slice(0, 2).toUpperCase() || '?';

  function handleLogout() {
    logout();
    notify('You have been signed out.', 'info');
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/equipment" className="brand" aria-label="EyeROV Equipment Tracker">
            <BrandMark />
            <span className="brand-text">
              <span className="brand-name">EyeROV</span>
              <span className="brand-sub">Equipment Tracker</span>
            </span>
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            <NavLink
              to="/equipment"
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              Equipment
            </NavLink>
          </nav>
          <div className="header-user">
            <LiveStatusIndicator />
            <span className="user-chip" title={`Signed in as ${username}`}>
              <span className="avatar" aria-hidden="true">
                {initials}
              </span>
              <span className="user-name">{username}</span>
            </span>
            <button type="button" className="btn btn-header" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main id="main-content" className="app-main">
        <Outlet />
      </main>
      <footer className="app-footer">
        <span>EyeROV Equipment Tracker</span>
        <span aria-hidden="true">·</span>
        <span>Status &amp; audit history</span>
      </footer>
    </div>
  );
}
