import type { EquipmentStatus } from '../api/types';
import { statusLabel } from '../utils/format';

export function StatusBadge({ status }: { status: EquipmentStatus }) {
  return (
    <span className="status-badge" data-status={status}>
      <span className="status-dot" aria-hidden="true" />
      {statusLabel(status)}
    </span>
  );
}
