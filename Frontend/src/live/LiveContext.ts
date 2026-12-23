import { createContext } from 'react';
import type { EquipmentLiveEvent, LiveStatus } from './types';

export type EquipmentLiveListener = (event: EquipmentLiveEvent) => void;

export interface LiveContextValue {
  status: LiveStatus;
  subscribe: (listener: EquipmentLiveListener) => () => void;
  onReconnect: (listener: () => void) => () => void;
}

export const LiveContext = createContext<LiveContextValue | null>(null);
