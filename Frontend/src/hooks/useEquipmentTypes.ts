import { useCallback, useEffect, useState } from 'react';
import { listEquipmentTypes } from '../api/equipment';
import { isAbortError, toApiError, type ApiError } from '../api/problem';
import type { EquipmentType } from '../api/types';

interface TypesState {
  key: string;
  types: EquipmentType[];
  error: ApiError | null;
}

export interface EquipmentTypesResult {
  types: EquipmentType[];
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

export function useEquipmentTypes(): EquipmentTypesResult {
  const [reloadToken, setReloadToken] = useState(0);
  const requestKey = `types#${reloadToken}`;
  const [state, setState] = useState<TypesState>({ key: '', types: [], error: null });

  useEffect(() => {
    const controller = new AbortController();
    listEquipmentTypes(controller.signal)
      .then((types) => {
        if (!controller.signal.aborted) {
          setState({ key: requestKey, types, error: null });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setState((previous) => ({
          key: requestKey,
          types: previous.types,
          error: toApiError(error),
        }));
      });
    return () => controller.abort();
  }, [requestKey]);

  const reload = useCallback(() => setReloadToken((value) => value + 1), []);
  const isCurrent = state.key === requestKey;

  return {
    types: state.types,
    loading: !isCurrent,
    error: isCurrent ? state.error : null,
    reload,
  };
}
