import { useId, useState, type FormEvent } from 'react';
import { createEquipment, updateEquipment } from '../api/equipment';
import { toApiError } from '../api/problem';
import {
  EQUIPMENT_STATUSES,
  type Equipment,
  type EquipmentStatus,
  type EquipmentType,
} from '../api/types';
import { statusLabel } from '../utils/format';
import {
  validateEquipmentForm,
  type EquipmentFormFieldErrors,
} from '../utils/validation';
import { Alert } from './Alert';
import { Modal } from './Modal';

type FormMode = 'create' | 'edit';

interface ConflictState {
  message: string;
  detail?: string;
  canReload: boolean;
}

interface EquipmentFormModalProps {
  mode: FormMode;
  equipment?: Equipment;
  types: EquipmentType[];
  typesLoading?: boolean;
  typesError?: string | null;
  onRetryTypes?: () => void;
  onClose: () => void;
  onSaved: (equipment: Equipment, mode: FormMode) => void;
  onReloadLatest?: (id: number) => Promise<Equipment>;
}

export function EquipmentFormModal({
  mode,
  equipment,
  types,
  typesLoading = false,
  typesError = null,
  onRetryTypes,
  onClose,
  onSaved,
  onReloadLatest,
}: EquipmentFormModalProps) {
  const idPrefix = useId();
  const nameId = `${idPrefix}-name`;
  const nameErrorId = `${idPrefix}-name-error`;
  const typeFieldId = `${idPrefix}-type`;
  const typeErrorId = `${idPrefix}-type-error`;
  const statusFieldId = `${idPrefix}-status`;
  const statusHintId = `${idPrefix}-status-hint`;
  const statusErrorId = `${idPrefix}-status-error`;

  const [name, setName] = useState(equipment?.name ?? '');
  const [typeId, setTypeId] = useState(equipment ? String(equipment.typeId) : '');
  const [status, setStatus] = useState<EquipmentStatus>(equipment?.status ?? 'AVAILABLE');
  const [baseVersion, setBaseVersion] = useState<number | null>(
    equipment ? equipment.version : null,
  );
  const [baseStatus, setBaseStatus] = useState<EquipmentStatus | null>(
    equipment ? equipment.status : null,
  );
  const [fieldErrors, setFieldErrors] = useState<EquipmentFormFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);

  const statusLocked = mode === 'edit' && baseStatus === 'RETIRED';
  const typesReady = types.length > 0;
  const submitDisabled = saving || reloading || typesLoading || !typesReady;

  function clearFieldError(field: keyof EquipmentFormFieldErrors) {
    setFieldErrors((previous) => {
      if (!previous[field]) {
        return previous;
      }
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }

  function handleClose() {
    if (!saving) {
      onClose();
    }
  }

  function handleSaveError(apiError: ReturnType<typeof toApiError>) {
    if (apiError.status === 400 && apiError.errors.length > 0) {
      const next: EquipmentFormFieldErrors = {};
      const unmappedMessages: string[] = [];
      for (const violation of apiError.errors) {
        if (violation.field === 'name' && !next.name) {
          next.name = violation.message;
        } else if (violation.field === 'typeId' && !next.typeId) {
          next.typeId = violation.message;
        } else if (violation.field === 'status' && !next.status) {
          next.status = violation.message;
        } else {
          unmappedMessages.push(violation.message);
        }
      }
      setFieldErrors(next);
      if (unmappedMessages.length > 0) {
        setFormError(unmappedMessages.join(' '));
      } else if (Object.keys(next).length === 0) {
        setFormError(apiError.detail);
      }
      return;
    }
    if (apiError.status === 409) {
      setConflict({
        message:
          'This equipment changed on the server before your save was applied. ' +
          'Reload the latest version, review your changes, and save again.',
        detail: apiError.detail,
        canReload: mode === 'edit' && Boolean(onReloadLatest),
      });
      return;
    }
    if (apiError.status === 404 && mode === 'edit') {
      setConflict({
        message: 'This equipment no longer exists. Close this dialog and refresh the list.',
        detail: apiError.detail,
        canReload: false,
      });
      return;
    }
    setFormError(apiError.detail);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setConflict(null);
    setNotice(null);

    const errors = validateEquipmentForm({ name, typeId });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const trimmedName = name.trim();
    const parsedTypeId = Number(typeId);
    setSaving(true);
    try {
      if (mode === 'create') {
        const saved = await createEquipment({ name: trimmedName, typeId: parsedTypeId, status });
        onSaved(saved, mode);
        return;
      }
      if (!equipment || baseVersion === null) {
        setSaving(false);
        setFormError('This equipment could not be saved because its current data is unavailable.');
        return;
      }
      const saved = await updateEquipment(equipment.id, {
        name: trimmedName,
        typeId: parsedTypeId,
        status,
        version: baseVersion,
      });
      onSaved(saved, mode);
    } catch (error) {
      setSaving(false);
      handleSaveError(toApiError(error));
    }
  }

  async function handleReloadLatest() {
    if (!equipment || !onReloadLatest) {
      return;
    }
    setReloading(true);
    setFormError(null);
    try {
      const latest = await onReloadLatest(equipment.id);
      setName(latest.name);
      setTypeId(String(latest.typeId));
      setStatus(latest.status);
      setBaseVersion(latest.version);
      setBaseStatus(latest.status);
      setFieldErrors({});
      setConflict(null);
      setNotice(
        `Loaded the latest version (v${latest.version}). Review the form and save again.`,
      );
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.status === 404) {
        setConflict({
          message: 'This equipment no longer exists. Close this dialog and refresh the list.',
          detail: apiError.detail,
          canReload: false,
        });
      } else {
        setConflict((previous) => ({
          message: previous?.message ?? 'Could not reload the latest data. Try again.',
          detail: apiError.detail,
          canReload: true,
        }));
      }
    } finally {
      setReloading(false);
    }
  }

  return (
    <Modal
      title={mode === 'create' ? 'Add equipment' : 'Edit equipment'}
      subtitle={
        mode === 'create'
          ? 'Register a new asset in the tracker.'
          : `Update ${equipment?.name ?? 'this equipment'} and save a new version.`
      }
      busy={saving}
      onClose={handleClose}
    >
      <form className="equipment-form" onSubmit={handleSubmit} noValidate aria-busy={saving}>
        <div className="modal-body">
          {formError && <Alert variant="error">{formError}</Alert>}
          {conflict && (
            <Alert
              variant="warning"
              title="Save conflict"
              action={
                conflict.canReload && onReloadLatest ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={handleReloadLatest}
                    disabled={reloading}
                  >
                    {reloading ? 'Reloading…' : 'Reload latest'}
                  </button>
                ) : undefined
              }
            >
              <p>{conflict.message}</p>
              {conflict.detail && <p className="alert-detail">{conflict.detail}</p>}
            </Alert>
          )}
          {notice && <Alert variant="info">{notice}</Alert>}
          {typesError && (
            <Alert
              variant="warning"
              action={
                onRetryTypes ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={onRetryTypes}
                  >
                    Retry
                  </button>
                ) : undefined
              }
            >
              Could not load equipment types. {typesError}
            </Alert>
          )}

          <div className="field">
            <label htmlFor={nameId}>
              Name <span className="required-mark" aria-hidden="true">*</span>
            </label>
            <input
              id={nameId}
              data-autofocus
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                clearFieldError('name');
              }}
              placeholder="e.g. Falcon ROV"
              autoComplete="off"
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? nameErrorId : undefined}
            />
            {fieldErrors.name && (
              <p id={nameErrorId} className="field-error">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor={typeFieldId}>
                Type <span className="required-mark" aria-hidden="true">*</span>
              </label>
              <select
                id={typeFieldId}
                value={typeId}
                onChange={(event) => {
                  setTypeId(event.target.value);
                  clearFieldError('typeId');
                }}
                disabled={typesLoading && !typesReady}
                aria-required="true"
                aria-invalid={Boolean(fieldErrors.typeId)}
                aria-describedby={fieldErrors.typeId ? typeErrorId : undefined}
              >
                <option value="">
                  {typesLoading && !typesReady ? 'Loading types…' : 'Select a type'}
                </option>
                {types.map((type) => (
                  <option key={type.id} value={String(type.id)}>
                    {type.name}
                  </option>
                ))}
              </select>
              {fieldErrors.typeId && (
                <p id={typeErrorId} className="field-error">
                  {fieldErrors.typeId}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor={statusFieldId}>Status</label>
              <select
                id={statusFieldId}
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as EquipmentStatus);
                  clearFieldError('status');
                }}
                disabled={statusLocked}
                aria-describedby={statusHintId}
                aria-invalid={Boolean(fieldErrors.status)}
              >
                {statusLocked ? (
                  <option value="RETIRED">{statusLabel('RETIRED')}</option>
                ) : (
                  EQUIPMENT_STATUSES.map((option) => (
                    <option key={option} value={option}>
                      {statusLabel(option)}
                    </option>
                  ))
                )}
              </select>
              {fieldErrors.status && (
                <p id={statusErrorId} className="field-error">
                  {fieldErrors.status}
                </p>
              )}
              <p id={statusHintId} className="field-hint">
                {statusLocked
                  ? 'Retired is final. The status cannot change, but name and type can still be edited.'
                  : mode === 'create'
                    ? 'Defaults to Available. Retired is final; name and type can still be edited later.'
                    : 'Changing the status adds an audit entry. Same-status edits leave history unchanged.'}
              </p>
            </div>
          </div>
        </div>

        <footer className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitDisabled}>
            {saving ? (
              <>
                <span className="spinner spinner-sm" aria-hidden="true" />
                {mode === 'create' ? 'Creating…' : 'Saving…'}
              </>
            ) : mode === 'create' ? (
              'Create equipment'
            ) : (
              'Save changes'
            )}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
