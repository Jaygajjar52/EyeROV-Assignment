import type { LiveStatus } from '../live/types';
import { useLiveUpdates } from '../live/useLiveUpdates';

const LABELS: Record<LiveStatus, string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  offline: 'Offline',
};

const DETAILS: Record<LiveStatus, string> = {
  connecting: 'Connecting to live updates',
  live: 'Live updates connected',
  reconnecting: 'Live updates reconnecting',
  offline: 'Live updates offline',
};

export function LiveStatusIndicator() {
  const { status } = useLiveUpdates();
  const label = LABELS[status];
  return (
    <span
      className={`live-status live-status-${status}`}
      role="status"
      aria-label={`Live updates: ${label}`}
      title={DETAILS[status]}
    >
      <span className="live-dot" aria-hidden="true" />
      <span className="live-label">{label}</span>
    </span>
  );
}
