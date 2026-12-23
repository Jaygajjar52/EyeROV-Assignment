import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getEquipment } from '../api/equipment';
import type { Equipment } from '../api/types';
import { Alert } from '../components/Alert';
import { DeleteEquipmentDialog } from '../components/DeleteEquipmentDialog';
import { EmptyState } from '../components/EmptyState';
import { EquipmentFormModal } from '../components/EquipmentFormModal';
import { EquipmentNotFound } from '../components/EquipmentNotFound';
import { Pagination } from '../components/Pagination';
import { DetailSkeleton, HistorySkeleton } from '../components/Skeletons';
import { StatusBadge } from '../components/StatusBadge';
import { ArrowLeftIcon, HistoryIcon } from '../components/icons';
import { useEquipment } from '../hooks/useEquipment';
import { useEquipmentHistory } from '../hooks/useEquipmentHistory';
import { useEquipmentTypes } from '../hooks/useEquipmentTypes';
import { useLiveUpdates } from '../live/useLiveUpdates';
import { useToast } from '../toast/useToast';
import { formatDateTime, pluralize } from '../utils/format';

const HISTORY_PAGE_SIZE = 10;

export function EquipmentDetailRoute() {
  const { id: idParam } = useParams();
  const id = Number(idParam);
  if (!idParam || !Number.isInteger(id) || id <= 0) {
    return <EquipmentNotFound />;
  }
  return <EquipmentDetailView key={id} id={id} />;
}

function EquipmentDetailView({ id }: { id: number }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { notify } = useToast();
  const {
    types,
    loading: typesLoading,
    error: typesError,
    reload: reloadTypes,
  } = useEquipmentTypes();
  const {
    equipment,
    error: equipmentError,
    loading: equipmentLoading,
    refresh: refreshEquipment,
  } = useEquipment(id);
  const [historyPage, setHistoryPage] = useState(0);
  const {
    page: history,
    error: historyError,
    loading: historyLoading,
    refresh: refreshHistory,
  } = useEquipmentHistory(id, historyPage, HISTORY_PAGE_SIZE);
  const { subscribe: subscribeLive, onReconnect } = useLiveUpdates();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const locationState = location.state as { from?: unknown } | null;
  const backTo =
    typeof locationState?.from === 'string' && locationState.from.startsWith('/equipment')
      ? locationState.from
      : '/equipment';

  useEffect(
    () =>
      subscribeLive((event) => {
        if (event.equipmentId !== id) {
          return;
        }
        if (event.type === 'DELETED') {
          navigate(backTo, { replace: true });
          return;
        }
        refreshEquipment();
        refreshHistory();
      }),
    [subscribeLive, id, backTo, navigate, refreshEquipment, refreshHistory],
  );

  useEffect(
    () =>
      onReconnect(() => {
        refreshEquipment();
        refreshHistory();
      }),
    [onReconnect, refreshEquipment, refreshHistory],
  );

  const reloadLatest = useCallback(
    async (equipmentId: number) => {
      try {
        return await getEquipment(equipmentId);
      } finally {
        refreshEquipment();
        refreshHistory();
      }
    },
    [refreshEquipment, refreshHistory],
  );

  if (equipmentError?.status === 404) {
    return <EquipmentNotFound backTo={backTo} />;
  }

  if (equipmentLoading && !equipment) {
    return <DetailSkeleton />;
  }

  if (!equipment) {
    return (
      <div className="page">
        <Link to={backTo} className="back-link">
          <ArrowLeftIcon />
          Back to equipment
        </Link>
        <div className="detail-state">
          <Alert
            variant="error"
            title="Could not load equipment"
            action={
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={refreshEquipment}
              >
                Retry
              </button>
            }
          >
            {equipmentError?.detail ?? 'The equipment could not be loaded.'}
          </Alert>
        </div>
      </div>
    );
  }

  function handleSaved(saved: Equipment) {
    setEditOpen(false);
    notify(`Updated “${saved.name}”.`);
    if (equipment && saved.status !== equipment.status && historyPage !== 0) {
      setHistoryPage(0);
    } else {
      refreshHistory();
    }
    refreshEquipment();
  }

  function handleDeleted() {
    const name = equipment?.name ?? 'Equipment';
    setDeleteOpen(false);
    notify(`Deleted “${name}”.`);
    navigate('/equipment', { replace: true });
  }

  function handleDeleteReload() {
    setDeleteOpen(false);
    refreshEquipment();
    refreshHistory();
  }

  return (
    <div className="page detail-page">
      <Link to={backTo} className="back-link">
        <ArrowLeftIcon />
        Back to equipment
      </Link>

      {equipmentLoading && (
        <div className="refresh-bar" role="status">
          <span className="sr-only">Refreshing equipment…</span>
        </div>
      )}

      {equipmentError && (
        <Alert
          variant="warning"
          action={
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={refreshEquipment}
            >
              Retry
            </button>
          }
        >
          Could not refresh equipment. {equipmentError.detail}
        </Alert>
      )}

      <header className="detail-hero">
        <div className="detail-hero-main">
          <p className="eyebrow">
            Equipment <span className="eyebrow-sep">/</span> #{equipment.id}
          </p>
          <h1>{equipment.name}</h1>
          <div className="detail-badges">
            <StatusBadge status={equipment.status} />
            <span className="type-chip">{equipment.typeName}</span>
            <span className="version-pill">Version {equipment.version}</span>
          </div>
          <p className="detail-timestamps">
            Created{' '}
            <time dateTime={equipment.createdAt}>{formatDateTime(equipment.createdAt)}</time>
            <span className="dot-sep" aria-hidden="true">
              ·
            </span>
            Last updated{' '}
            <time dateTime={equipment.updatedAt}>{formatDateTime(equipment.updatedAt)}</time>
          </p>
        </div>
        <div className="detail-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)}>
            Edit equipment
          </button>
          <button
            type="button"
            className="btn btn-danger-outline"
            onClick={() => setDeleteOpen(true)}
          >
            Delete
          </button>
        </div>
      </header>

      {equipment.status === 'RETIRED' && (
        <Alert variant="warning" title="Retired status is final">
          This equipment&apos;s status cannot be changed away from Retired. Its name and type can
          still be edited.
        </Alert>
      )}

      <section className="detail-card" aria-labelledby="details-heading">
        <div className="card-head">
          <div>
            <p className="eyebrow">Record</p>
            <h2 id="details-heading">Equipment details</h2>
          </div>
        </div>
        <dl className="meta-grid">
          <div className="meta-item">
            <dt>Equipment ID</dt>
            <dd>#{equipment.id}</dd>
          </div>
          <div className="meta-item">
            <dt>Name</dt>
            <dd>{equipment.name}</dd>
          </div>
          <div className="meta-item">
            <dt>Type</dt>
            <dd>{equipment.typeName}</dd>
          </div>
          <div className="meta-item">
            <dt>Status</dt>
            <dd>
              <StatusBadge status={equipment.status} />
            </dd>
          </div>
          <div className="meta-item">
            <dt>Version</dt>
            <dd>
              <span className="version-pill">v{equipment.version}</span>
            </dd>
          </div>
          <div className="meta-item">
            <dt>Created</dt>
            <dd>
              <time dateTime={equipment.createdAt}>{formatDateTime(equipment.createdAt)}</time>
            </dd>
          </div>
          <div className="meta-item">
            <dt>Last updated</dt>
            <dd>
              <time dateTime={equipment.updatedAt}>{formatDateTime(equipment.updatedAt)}</time>
            </dd>
          </div>
        </dl>
      </section>

      <section className="history-card" aria-labelledby="history-heading">
        <div className="card-head">
          <div>
            <p className="eyebrow">Audit trail</p>
            <h2 id="history-heading">Status history</h2>
            <p className="card-subtitle">
              {history
                ? `${pluralize(history.totalElements, 'entry', 'entries')} recorded`
                : 'Loading history…'}
            </p>
          </div>
          {historyLoading && history && (
            <span className="refreshing-label">
              <span className="spinner spinner-sm" aria-hidden="true" />
              Updating…
            </span>
          )}
        </div>

        {historyError && history && (
          <div className="inline-alert-wrap">
            <Alert
              variant="warning"
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={refreshHistory}
                >
                  Retry
                </button>
              }
            >
              Could not refresh history. {historyError.detail}
            </Alert>
          </div>
        )}

        {historyLoading && !history && <HistorySkeleton rows={3} />}

        {!historyLoading && historyError && !history && (
          <div className="history-state">
            <Alert
              variant="error"
              title="Could not load history"
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={refreshHistory}
                >
                  Retry
                </button>
              }
            >
              {historyError.detail}
            </Alert>
          </div>
        )}

        {history && history.content.length === 0 && history.totalElements > 0 && (
          <EmptyState
            icon={<HistoryIcon width={26} height={26} />}
            title="No entries on this page"
            description="This page is beyond the available history."
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setHistoryPage(0)}
              >
                Go to first page
              </button>
            }
          />
        )}

        {history && history.totalElements === 0 && (
          <EmptyState
            icon={<HistoryIcon width={26} height={26} />}
            title="No history yet"
            description="Status changes will be recorded here as they happen."
          />
        )}

        {history && history.content.length > 0 && (
          <>
            <ol className="timeline">
              {history.content.map((entry) => (
                <li key={entry.id} className="timeline-item">
                  <span className="timeline-marker" aria-hidden="true">
                    <HistoryIcon width={15} height={15} />
                  </span>
                  <div className="timeline-content">
                    <div className="timeline-transition">
                      {entry.previousStatus === null ? (
                        <>
                          <span className="timeline-created">Created as</span>
                          <StatusBadge status={entry.newStatus} />
                        </>
                      ) : (
                        <>
                          <StatusBadge status={entry.previousStatus} />
                          <span className="timeline-arrow" aria-hidden="true">
                            →
                          </span>
                          <span className="sr-only">changed to</span>
                          <StatusBadge status={entry.newStatus} />
                        </>
                      )}
                    </div>
                    <div className="timeline-meta">
                      <span>
                        by <strong>{entry.changedBy}</strong>
                      </span>
                      <span className="dot-sep" aria-hidden="true">
                        ·
                      </span>
                      <time dateTime={entry.changedAt}>{formatDateTime(entry.changedAt)}</time>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <Pagination
              page={history.page}
              size={history.size}
              totalElements={history.totalElements}
              totalPages={history.totalPages}
              first={history.first}
              last={history.last}
              itemCount={history.content.length}
              singular="entry"
              plural="entries"
              onPageChange={setHistoryPage}
            />
          </>
        )}
      </section>

      {editOpen && (
        <EquipmentFormModal
          mode="edit"
          equipment={equipment}
          types={types}
          typesLoading={typesLoading}
          typesError={typesError?.detail ?? null}
          onRetryTypes={reloadTypes}
          onClose={() => setEditOpen(false)}
          onSaved={handleSaved}
          onReloadLatest={reloadLatest}
        />
      )}
      {deleteOpen && (
        <DeleteEquipmentDialog
          equipment={equipment}
          onClose={() => setDeleteOpen(false)}
          onDeleted={handleDeleted}
          onReload={handleDeleteReload}
        />
      )}
    </div>
  );
}
