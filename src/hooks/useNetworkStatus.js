import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { countPendingSyncRecords } from '../db/db';

/**
 * Memantau status internet perangkat dan jumlah data lokal yang belum terkirim ke cloud.
 * Mengikuti PRD Bagian 6 (Indikator Koneksi Persisten):
 * - Hijau: Online & Tersinkron
 * - Kuning: Menunggu Sinkronisasi - X data
 * - Abu-abu: Mode Offline
 */
export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const pendingCount = useLiveQuery(() => countPendingSyncRecords(), [], 0);

  let status = 'synced';
  if (!isOnline) {
    status = 'offline';
  } else if (pendingCount > 0) {
    status = 'pending';
  }

  return {
    isOnline,
    pendingCount,
    status,
  };
}
