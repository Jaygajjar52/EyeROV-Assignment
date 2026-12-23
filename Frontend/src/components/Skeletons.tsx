export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton-block" role="status" aria-live="polite">
      <span className="sr-only">Loading equipment…</span>
      <div className="skeleton-row skeleton-header" aria-hidden="true">
        <span className="skeleton skeleton-line w-40" />
        <span className="skeleton skeleton-line w-20" />
        <span className="skeleton skeleton-line w-24" />
        <span className="skeleton skeleton-line w-16" />
        <span className="skeleton skeleton-line w-32" />
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div className="skeleton-row" key={index} aria-hidden="true">
          <span className="skeleton skeleton-line w-50" />
          <span className="skeleton skeleton-line w-30" />
          <span className="skeleton skeleton-pill" />
          <span className="skeleton skeleton-line w-12" />
          <span className="skeleton skeleton-line w-40" />
        </div>
      ))}
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="skeleton-block" role="status" aria-live="polite">
      <span className="sr-only">Loading equipment details…</span>
      <div className="skeleton skeleton-line w-24" aria-hidden="true" />
      <div className="skeleton-card" aria-hidden="true">
        <span className="skeleton skeleton-line w-50 h-lg" />
        <div className="skeleton-chip-row">
          <span className="skeleton skeleton-pill" />
          <span className="skeleton skeleton-pill" />
          <span className="skeleton skeleton-line w-24" />
        </div>
      </div>
      <div className="skeleton-card" aria-hidden="true">
        <div className="skeleton-grid">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index}>
              <span className="skeleton skeleton-line w-30" />
              <span className="skeleton skeleton-line w-60" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HistorySkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton-timeline" role="status" aria-live="polite">
      <span className="sr-only">Loading status history…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div className="skeleton-timeline-row" key={index} aria-hidden="true">
          <span className="skeleton skeleton-dot" />
          <div className="skeleton-timeline-lines">
            <span className="skeleton skeleton-line w-50" />
            <span className="skeleton skeleton-line w-30" />
          </div>
        </div>
      ))}
    </div>
  );
}
