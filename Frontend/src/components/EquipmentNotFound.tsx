import { Link } from 'react-router-dom';

export function EquipmentNotFound({ backTo = '/equipment' }: { backTo?: string }) {
  return (
    <div className="state-page state-page-embedded">
      <div className="state-card">
        <span className="state-code">404</span>
        <h1>Equipment not found</h1>
        <p>This equipment does not exist or has been deleted from the tracker.</p>
        <Link to={backTo} className="btn btn-primary">
          Back to equipment
        </Link>
      </div>
    </div>
  );
}
