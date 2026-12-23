import { ChevronLeftIcon, ChevronRightIcon } from './icons';

interface PaginationProps {
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
  itemCount: number;
  singular: string;
  plural: string;
  onPageChange: (page: number) => void;
}

export function Pagination({
  page,
  size,
  totalElements,
  totalPages,
  first,
  last,
  itemCount,
  singular,
  plural,
  onPageChange,
}: PaginationProps) {
  if (totalElements === 0) {
    return null;
  }
  const label = totalElements === 1 ? singular : plural;
  const start = itemCount === 0 ? 0 : page * size + 1;
  const end = itemCount === 0 ? 0 : Math.min(totalElements, page * size + itemCount);
  const summary =
    itemCount === 0
      ? `No ${plural} on this page`
      : `${start}–${end} of ${totalElements} ${label}`;

  return (
    <nav className="pagination" aria-label="Pagination">
      <p className="pagination-summary">{summary}</p>
      <div className="pagination-controls">
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => onPageChange(page - 1)}
          disabled={first || page <= 0}
          aria-label="Previous page"
        >
          <ChevronLeftIcon />
          Previous
        </button>
        <span className="pagination-page" aria-live="polite">
          Page {page + 1} of {Math.max(totalPages, 1)}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => onPageChange(page + 1)}
          disabled={last || page >= totalPages - 1}
          aria-label="Next page"
        >
          Next
          <ChevronRightIcon />
        </button>
      </div>
    </nav>
  );
}
