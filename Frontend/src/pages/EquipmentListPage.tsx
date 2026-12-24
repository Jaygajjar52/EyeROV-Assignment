import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { getEquipment } from '../api/equipment';
import {
  EQUIPMENT_STATUSES,
  isEquipmentStatus,
  type Equipment,
} from '../api/types';
import { DeleteEquipmentDialog } from '../components/DeleteEquipmentDialog';
import { EmptyState } from '../components/EmptyState';
import { EquipmentFormModal } from '../components/EquipmentFormModal';
import { Pagination } from '../components/Pagination';
import { SearchInput } from '../components/SearchInput';
import { TableSkeleton } from '../components/Skeletons';
import { StatusBadge } from '../components/StatusBadge';
import { Alert } from '../components/Alert';
import { BoxIcon, InboxIcon, PlusIcon } from '../components/icons';
import { useEquipmentList } from '../hooks/useEquipmentList';
import { useEquipmentTypes } from '../hooks/useEquipmentTypes';
import { useLiveUpdates } from '../live/useLiveUpdates';
import { useToast } from '../toast/useToast';
import { formatDateTime, pluralize, statusLabel } from '../utils/format';

const PAGE_SIZE = 10;

export function EquipmentListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const { notify } = useToast();
  const {
    types,
    loading: typesLoading,
    error: typesError,
    reload: reloadTypes,
  } = useEquipmentTypes();

  const rawPage = Number(searchParams.get('page') ?? '0');
  const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0;
  const statusParam = searchParams.get('status');
  const status = isEquipmentStatus(statusParam) ? statusParam : undefined;
  const typeIdParam = searchParams.get('typeId');
  const parsedTypeId =
    typeIdParam === null || typeIdParam.trim() === '' ? undefined : Number(typeIdParam);
  const typeId =
    parsedTypeId !== undefined && Number.isInteger(parsedTypeId) && parsedTypeId > 0
      ? parsedTypeId
      : undefined;
  const q = (searchParams.get('q') ?? '').trim();
  const hasFilters = q !== '' || status !== undefined || typeId !== undefined;

  const { data, error, loading, refreshing, refresh } = useEquipmentList({
    page,
    size: PAGE_SIZE,
    status,
    typeId,
    q: q || undefined,
  });
  const { subscribe: subscribeLive, onReconnect } = useLiveUpdates();

  // Any committed mutation can change ordering, counts, or visible fields, so simply refetch.
  useEffect(() => subscribeLive(() => refresh()), [subscribeLive, refresh]);
  useEffect(() => onReconnect(() => refresh()), [onReconnect, refresh]);

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Equipment | null>(null);
  const [deleting, setDeleting] = useState<Equipment | null>(null);

  const fromPath = `/equipment${location.search}`;

  const commitSearch = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      if (trimmed === q) {
        return;
      }
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (trimmed) {
            next.set('q', trimmed);
          } else {
            next.delete('q');
          }
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [q, setSearchParams],
  );

  const updateFilter = useCallback(
    (name: 'status' | 'typeId', value: string) => {
      setSearchParams(
        (previous) => {
          if ((previous.get(name) ?? '') === value) {
            return previous;
          }
          const next = new URLSearchParams(previous);
          if (value) {
            next.set(name, value);
          } else {
            next.delete(name);
          }
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setPage = useCallback(
    (nextPage: number) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (nextPage <= 0) {
            next.delete('page');
          } else {
            next.set('page', String(nextPage));
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const clearFilters = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  function handleCreated(saved: Equipment) {
    setCreateOpen(false);
    notify(`Created “${saved.name}”.`);
    if (page !== 0 || hasFilters) {
      setSearchParams(new URLSearchParams(), { replace: true });
    } else {
      refresh();
    }
  }

  function handleUpdated(saved: Equipment) {
    setEditing(null);
    notify(`Updated “${saved.name}”.`);
    refresh();
  }

  function handleDeleted() {
    const removedName = deleting?.name ?? 'Equipment';
    setDeleting(null);
    notify(`Deleted “${removedName}”.`);
    if (data && data.content.length === 1 && page > 0) {
      setPage(page - 1);
    } else {
      refresh();
    }
  }

  async function reloadLatestEquipment(id: number): Promise<Equipment> {
    try {
      return await getEquipment(id);
    } finally {
      refresh();
    }
  }

  const resultContent = (() => {
    if (loading && !data) {
      return <TableSkeleton rows={5} />;
    }
    if (!loading && error && !data) {
      return (
        <div className="table-state">
          <Alert
            variant="error"
            title="Could not load equipment"
            action={
              <button type="button" className="btn btn-secondary btn-small" onClick={refresh}>
                Retry
              </button>
            }
          >
            {error.detail}
          </Alert>
        </div>
      );
    }
    if (!data) {
      return null;
    }
    if (data.content.length === 0) {
      if (data.totalElements > 0) {
        return (
          <EmptyState
            icon={<InboxIcon width={26} height={26} />}
            title="No equipment on this page"
            description="This page is beyond the available results."
            action={
              <button type="button" className="btn btn-secondary" onClick={() => setPage(0)}>
                Go to first page
              </button>
            }
          />
        );
      }
      if (hasFilters) {
        return (
          <EmptyState
            icon={<InboxIcon width={26} height={26} />}
            title="No matching equipment"
            description={
              'No equipment matches the current search and filters. ' +
              'Try a different search or clear the filters.'
            }
            action={
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                Clear filters
              </button>
            }
          />
        );
      }
      return (
        <EmptyState
          icon={<BoxIcon width={26} height={26} />}
          title="No equipment yet"
          description="Add your first EyeROV asset to start tracking its status and change history."
          action={
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <PlusIcon />
              Add equipment
            </button>
          }
        />
      );
    }
    return (
      <>
        <div className={`table-wrap${refreshing ? ' is-refreshing' : ''}`} aria-busy={refreshing}>
          <table className="equipment-table">
            <thead>
              <tr>
                <th scope="col">Equipment</th>
                <th scope="col">Type</th>
                <th scope="col">Status</th>
                <th scope="col" className="col-version">
                  Ver.
                </th>
                <th scope="col" className="col-updated">
                  Last updated
                </th>
                <th scope="col" className="col-actions">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.content.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="equipment-cell">
                      <Link
                        className="equipment-link"
                        to={`/equipment/${item.id}`}
                        state={{ from: fromPath }}
                      >
                        {item.name}
                      </Link>
                      <span className="equipment-id">#{item.id}</span>
                    </div>
                  </td>
                  <td>
                    <span className="type-chip">{item.typeName}</span>
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="col-version">
                    <span className="version-pill">v{item.version}</span>
                  </td>
                  <td className="col-updated">
                    <time dateTime={item.updatedAt}>{formatDateTime(item.updatedAt)}</time>
                  </td>
                  <td className="col-actions">
                    <div className="row-actions">
                      <Link
                        className="btn btn-small btn-secondary"
                        to={`/equipment/${item.id}`}
                        state={{ from: fromPath }}
                        aria-label={`View ${item.name}`}
                      >
                        View
                      </Link>
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        onClick={() => setEditing(item)}
                        aria-label={`Edit ${item.name}`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-small btn-danger-ghost"
                        onClick={() => setDeleting(item)}
                        aria-label={`Delete ${item.name}`}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          page={data.page}
          size={data.size}
          totalElements={data.totalElements}
          totalPages={data.totalPages}
          first={data.first}
          last={data.last}
          itemCount={data.content.length}
          singular="item"
          plural="items"
          onPageChange={setPage}
        />
      </>
    );
  })();

  return (
    <div className="page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Inventory</p>
          <h1>Equipment</h1>
          <p className="page-subtitle">
            Track availability, deployment status, and the full audit trail for every EyeROV
            asset.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-lg" onClick={() => setCreateOpen(true)}>
          <PlusIcon />
          Add equipment
        </button>
      </header>

      <section className="filters-card" aria-label="Filter equipment">
        <SearchInput initialValue={q} onCommit={commitSearch} />
        <div className="field field-select">
          <label htmlFor="status-filter">Status</label>
          <select
            id="status-filter"
            value={status ?? ''}
            onChange={(event) => updateFilter('status', event.target.value)}
          >
            <option value="">All statuses</option>
            {EQUIPMENT_STATUSES.map((option) => (
              <option key={option} value={option}>
                {statusLabel(option)}
              </option>
            ))}
          </select>
        </div>
        <div className="field field-select">
          <label htmlFor="type-filter">Type</label>
          <select
            id="type-filter"
            value={typeId !== undefined ? String(typeId) : ''}
            onChange={(event) => updateFilter('typeId', event.target.value)}
            disabled={typesLoading && types.length === 0}
          >
            <option value="">
              {typesLoading && types.length === 0 ? 'Loading types…' : 'All types'}
            </option>
            {types.map((type) => (
              <option key={type.id} value={String(type.id)}>
                {type.name}
              </option>
            ))}
          </select>
        </div>
        <div className="filters-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={clearFilters}
            disabled={!hasFilters}
          >
            Clear filters
          </button>
        </div>
      </section>

      <section className="table-card" aria-labelledby="equipment-table-heading">
        <div className="table-card-head">
          <div>
            <h2 id="equipment-table-heading">Inventory</h2>
            <p className="table-summary">
              {data ? (
                <>
                  {pluralize(data.totalElements, 'item', 'items')}
                  {hasFilters ? ' match your filters' : ''}
                </>
              ) : (
                'Loading equipment…'
              )}
            </p>
          </div>
          {refreshing && (
            <span className="refreshing-label">
              <span className="spinner spinner-sm" aria-hidden="true" />
              Refreshing…
            </span>
          )}
        </div>

        {error && data && (
          <div className="inline-alert-wrap">
            <Alert
              variant="warning"
              action={
                <button type="button" className="btn btn-secondary btn-small" onClick={refresh}>
                  Retry
                </button>
              }
            >
              Could not refresh equipment. {error.detail}
            </Alert>
          </div>
        )}

        {resultContent}
      </section>

      {createOpen && (
        <EquipmentFormModal
          mode="create"
          types={types}
          typesLoading={typesLoading}
          typesError={typesError?.detail ?? null}
          onRetryTypes={reloadTypes}
          onClose={() => setCreateOpen(false)}
          onSaved={handleCreated}
        />
      )}
      {editing && (
        <EquipmentFormModal
          key={editing.id}
          mode="edit"
          equipment={editing}
          types={types}
          typesLoading={typesLoading}
          typesError={typesError?.detail ?? null}
          onRetryTypes={reloadTypes}
          onClose={() => setEditing(null)}
          onSaved={handleUpdated}
          onReloadLatest={reloadLatestEquipment}
        />
      )}
      {deleting && (
        <DeleteEquipmentDialog
          equipment={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={handleDeleted}
          onReload={() => {
            setDeleting(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
