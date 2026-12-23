import { useCallback, useEffect, useState } from 'react';
import { listEquipmentHistory } from '../api/equipment';
import { isAbortError, toApiError, type ApiError } from '../api/problem';
import type { EquipmentHistoryEntry, PageResponse } from '../api/types';

interface HistoryState {
  key: string;
  queryKey: string;
  data: PageResponse<EquipmentHistoryEntry> | null;
  error: ApiError | null;
}

export interface EquipmentHistoryResult {
  page: PageResponse<EquipmentHistoryEntry> | null;
  error: ApiError | null;
  loading: boolean;
  refresh: () => void;
}

export function useEquipmentHistory(
  equipmentId: number,
  page: number,
  size: number,
): EquipmentHistoryResult {
  const [refreshToken, setRefreshToken] = useState(0);
  const queryKey = JSON.stringify([equipmentId, page, size]);
  const requestKey = `${queryKey}#${refreshToken}`;
  const [state, setState] = useState<HistoryState>({
    key: '',
    queryKey: '',
    data: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    listEquipmentHistory(equipmentId, page, size, controller.signal)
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
  }, [equipmentId, page, size, queryKey, requestKey]);

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), []);
  const isCurrent = state.key === requestKey;
  const hasData = state.queryKey === queryKey && state.data !== null;

  return {
    page: hasData ? state.data : null,
    error: isCurrent ? state.error : null,
    loading: !isCurrent,
    refresh,
  };
}
