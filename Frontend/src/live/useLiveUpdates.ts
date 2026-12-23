import { useContext } from 'react';
import { LiveContext, type LiveContextValue } from './LiveContext';

export function useLiveUpdates(): LiveContextValue {
  const value = useContext(LiveContext);
  if (!value) {
    throw new Error('useLiveUpdates must be used within LiveUpdatesProvider.');
  }
  return value;
}
