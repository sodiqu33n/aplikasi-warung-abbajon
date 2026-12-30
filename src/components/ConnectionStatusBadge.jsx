import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Crown,
  LogOut,
  RefreshCw,
  Store,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { useSync } from '../hooks/useSync';

export function ConnectionStatusBadge() {
  const { user, isOwner, logout } = useAuth();
  const { isOnline, status, pendingCount } = useNetworkStatus();
  const {
    isSyncing,
    lastSyncedLabel,
    lastStatus,
    lastMessage,
    triggerSync,
  } = useSync();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [open]);

  const handleBadgeClick = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    // Mengetuk badge saat online otomatis memicu sinkronisasi sesuai PRD & spesifikasi Tahap 4
    if (nextOpen && isOnline && !isSyncing) {
      triggerSync();
    }
  };

  const visualStatus = isSyncing ? 'syncing' : status;

  const config = {
    syncing: {
      dotClass: 'bg-sky-300 animate-ping',
      badgeClass: 'bg-sky-950/50 text-sky-50 border-sky-300/50',
      shortLabel: 'Menyinkronkan',
      subLabel: 'Mohon tunggu...',
      fullTitle: 'Sedang Menyinkronkan Data',
      description: 'Sedang mengirim data tersimpan di HP ke cloud...',
      Icon: RefreshCw,
      iconColor: 'text-sky-600 animate-spin',
    },
    synced: {
      dotClass: 'bg-emerald-400',
      badgeClass: 'bg-emerald-950/40 text-emerald-50 border-emerald-300/40',
      shortLabel: 'Online',
      subLabel: 'Tersinkron',
      fullTitle: 'Online & Tersinkron',
      description:
        'Internet tersambung dan seluruh catatan di HP ini sudah selaras dengan cloud.',
      Icon: CheckCircle2,
      iconColor: 'text-emerald-600',
    },
    pending: {
      dotClass: 'bg-amber-300 animate-pulse',
      badgeClass: 'bg-amber-950/40 text-amber-50 border-amber-300/50',
      shortLabel: 'Menunggu Sinkron',
      subLabel: `${pendingCount} data`,
      fullTitle: `Menunggu Sinkronisasi - ${pendingCount} data`,
      description: `Ada ${pendingCount} data tersimpan aman di HP ini yang siap dikirim ke cloud.`,
      Icon: CloudUpload,
      iconColor: 'text-amber-600',
    },
    offline: {
      dotClass: 'bg-stone-300',
      badgeClass: 'bg-stone-900/45 text-stone-100 border-stone-300/35',
      shortLabel: 'Mode Offline',
      subLabel: 'Simpan di HP',
      fullTitle: 'Mode Offline',
      description:
        pendingCount > 0
          ? `Tidak ada sinyal internet. Tenang, ${pendingCount} data tetap aman tersimpan di HP ini dan akan otomatis terkirim saat online.`
          : 'Tidak ada sinyal internet. Semua catatan tetap berjalan lancar dan tersimpan di HP ini.',
      Icon: WifiOff,
      iconColor: 'text-stone-600',
    },
  }[visualStatus];

  const StatusIcon = config.Icon;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={handleBadgeClick}
        aria-expanded={open}
        aria-label={config.fullTitle}
        title={config.fullTitle}
        className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-left backdrop-blur-xs transition active:scale-95 ${config.badgeClass}`}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${config.dotClass}`} />
        <span className="flex flex-col leading-tight">
          <span className="whitespace-nowrap text-[10px] font-bold">
            {config.shortLabel}
          </span>
          <span className="whitespace-nowrap text-[10px] opacity-90">
            {config.subLabel}
          </span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Detail status koneksi dan akun"
          className="absolute right-0 top-12 z-50 w-76 rounded-2xl border border-stone-200 bg-white p-4 text-stone-800 shadow-2xl"
        >
          {/* Status Koneksi */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusIcon className={`h-5 w-5 shrink-0 ${config.iconColor}`} />
              <div>
                <p className="text-sm font-extrabold leading-snug text-stone-900">
                  {config.fullTitle}
                </p>
                <p className="text-[11px] text-stone-500">
                  Terakhir update: {lastSyncedLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup info koneksi"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-stone-600">
            {config.description}
          </p>

          {lastMessage && (
            <div
              role="status"
              className={`mt-2.5 rounded-xl border px-3 py-2 text-[11px] font-semibold leading-relaxed ${
                lastStatus === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : lastStatus === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              {lastMessage}
            </div>
          )}

          {/* Tombol Sinkronkan Sekarang */}
          <button
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={() => triggerSync()}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#9A3412] px-3 text-xs font-extrabold text-white transition hover:bg-orange-900 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
          >
            <RefreshCw
              className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
            />
            <span>
              {isSyncing ? 'Sedang Menyinkronkan...' : 'Sinkronkan Sekarang'}
            </span>
          </button>

          {/* Info Akun Aktif & Keluar */}
          {user && (
            <div className="mt-3.5 border-t border-stone-100 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      isOwner
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-orange-100 text-[#9A3412]'
                    }`}
                  >
                    {isOwner ? (
                      <Crown className="h-4 w-4" />
                    ) : (
                      <Store className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-stone-900">
                      {user.fullName}
                    </p>
                    <p className="truncate text-[11px] text-stone-500">
                      Peran: <strong>{isOwner ? 'Pemilik' : 'Kasir'}</strong>
                      {user.mode === 'simulasi' ? ' (Lokal)' : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    logout();
                  }}
                  className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-extrabold text-rose-700 transition hover:bg-rose-100 active:scale-95"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
