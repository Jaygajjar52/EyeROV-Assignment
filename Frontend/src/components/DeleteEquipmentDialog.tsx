import { useState } from 'react';
import { deleteEquipment } from '../api/equipment';
import { toApiError } from '../api/problem';
import type { Equipment } from '../api/types';
import { Alert } from './Alert';
import { Modal } from './Modal';
import { AlertTriangleIcon } from './icons';

interface DeleteEquipmentDialogProps {
  equipment: Pick<Equipment, 'id' | 'name' | 'version'>;
  onClose: () => void;
  onDeleted: () => void;
  onReload: () => void;
}

export function DeleteEquipmentDialog({
  equipment,
  onClose,
  onDeleted,
  onReload,
}: DeleteEquipmentDialogProps) {
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showReload, setShowReload] = useState(false);

  function handleClose() {
    if (!busy) {
      onClose();
    }
  }

  async function handleConfirm() {
    setBusy(true);
    setErrorMessage(null);
    setShowReload(false);
    try {
      await deleteEquipment(equipment.id, equipment.version);
      onDeleted();
    } catch (error) {
      const apiError = toApiError(error);
      setBusy(false);
      if (apiError.status === 409) {
        setErrorMessage(
          'This equipment changed since it was loaded. Reload the latest data before deleting it again.',
        );
        setShowReload(true);
      } else if (apiError.status === 404) {
        setErrorMessage('This equipment no longer exists. It may already have been deleted.');
        setShowReload(true);
      } else {
        setErrorMessage(apiError.detail);
      }
    }
  }

  return (
    <Modal title="Delete equipment?" size="sm" busy={busy} onClose={handleClose}>
      <div className="modal-body">
        <div className="confirm-block">
          <span className="confirm-icon" aria-hidden="true">
            <AlertTriangleIcon />
          </span>
          <div>
            <p className="confirm-lead">
              Delete <strong>{equipment.name}</strong>?
            </p>
            <p className="confirm-text">
              This removes the item from the active tracker. The record and its status history stay
              in the database (soft delete).
            </p>
          </div>
        </div>
        {errorMessage && (
          <Alert
            variant="error"
            action={
              showReload ? (
                <button type="button" className="btn btn-secondary btn-small" onClick={onReload}>
                  Reload latest
                </button>
              ) : undefined
            }
          >
            {errorMessage}
          </Alert>
        )}
      </div>
      <footer className="modal-footer">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleClose}
          disabled={busy}
          data-autofocus
        >
          Cancel
        </button>
        <button type="button" className="btn btn-danger" onClick={handleConfirm} disabled={busy}>
          {busy ? (
            <>
              <span className="spinner spinner-sm" aria-hidden="true" />
              Deleting…
            </>
          ) : (
            'Delete equipment'
          )}
        </button>
      </footer>
    </Modal>
  );
}
