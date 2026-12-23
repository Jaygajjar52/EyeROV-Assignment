import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';

export function NotFoundPage() {
  const { session } = useAuth();
  return (
    <div className="state-page">
      <div className="state-card">
        <span className="state-code">404</span>
        <h1>Page not found</h1>
        <p>The page you are looking for does not exist or has moved.</p>
        <Link to={session ? '/equipment' : '/login'} className="btn btn-primary">
          {session ? 'Back to equipment' : 'Go to sign in'}
        </Link>
      </div>
    </div>
  );
}
