import { useCallback, useEffect, useState } from 'react';
import type { Equipment, EquipmentListParams, PageResponse } from '../api/types';
import { listEquipment } from '../api/equipment';
import { isAbortError, toApiError, type ApiError } from '../api/problem';

interface ListState {
  key: string;
  queryKey: string;
  data: PageResponse<Equipment> | null;
  error: ApiError | null;
}

export interface EquipmentListResult {
  data: PageResponse<Equipment> | null;
  error: ApiError | null;
  loading: boolean;
  refreshing: boolean;
  refresh: () => void;
}

export function useEquipmentList(params: EquipmentListParams): EquipmentListResult {
  const { page, size, status, typeId, q } = params;
  const [refreshToken, setRefreshToken] = useState(0);
  const queryKey = JSON.stringify([page, size, status ?? null, typeId ?? null, q ?? null]);
  const requestKey = `${queryKey}#${refreshToken}`;
  const [state, setState] = useState<ListState>({
    key: '',
    queryKey: '',
    data: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    listEquipment({ page, size, status, typeId, q }, controller.signal)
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
  }, [page, size, status, typeId, q, queryKey, requestKey]);

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), []);
  const isCurrent = state.key === requestKey;
  const hasCurrentQueryData = state.queryKey === queryKey && state.data !== null;

  return {
    data: hasCurrentQueryData ? state.data : null,
    error: isCurrent ? state.error : null,
    loading: !isCurrent,
    refreshing: !isCurrent && hasCurrentQueryData,
    refresh,
  };
}
