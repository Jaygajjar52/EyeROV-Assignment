import { useCallback, useEffect, useState } from 'react';
import { getEquipment } from '../api/equipment';
import { isAbortError, toApiError, type ApiError } from '../api/problem';
import type { Equipment } from '../api/types';

interface EquipmentState {
  key: string;
  queryKey: string;
  data: Equipment | null;
  error: ApiError | null;
}

export interface EquipmentResult {
  equipment: Equipment | null;
  error: ApiError | null;
  loading: boolean;
  refresh: () => void;
}

export function useEquipment(id: number): EquipmentResult {
  const [refreshToken, setRefreshToken] = useState(0);
  const queryKey = String(id);
  const requestKey = `${queryKey}#${refreshToken}`;
  const [state, setState] = useState<EquipmentState>({
    key: '',
    queryKey: '',
    data: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    getEquipment(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ key: requestKey, queryKey, data, error: null });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setState((previous) => ({
          key: requestKey,
          queryKey,
          data: previous.queryKey === queryKey ? previous.data : null,
          error: toApiError(error),
        }));
      });
    return () => controller.abort();
  }, [id, queryKey, requestKey]);

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), []);
  const isCurrent = state.key === requestKey;
  const hasData = state.queryKey === queryKey && state.data !== null;

  return {
    equipment: hasData ? state.data : null,
    error: isCurrent ? state.error : null,
    loading: !isCurrent,
    refresh,
  };
}
