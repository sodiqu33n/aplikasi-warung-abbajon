import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  formatRelativeSyncTime,
  getSyncState,
  subscribeSyncState,
  syncNow,
} from '../lib/sync';

export function useSync() {
  const { user } = useAuth();
  const [state, setState] = useState(() => getSyncState());
  const [, setTick] = useState(0);

  useEffect(() => {
    return subscribeSyncState((nextState) => setState(nextState));
  }, []);

  // Perbarui teks relatif ("2 menit lalu") secara berkala
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const triggerSync = useCallback(() => {
    return syncNow({ role: user?.role || 'kasir' });
  }, [user?.role]);

  return {
    ...state,
    lastSyncedLabel: formatRelativeSyncTime(state.lastSyncedAt),
    triggerSync,
  };
}
