import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CloudUpload, WifiOff, X } from 'lucide-react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';

export function ConnectionStatusBadge() {
  const { status, pendingCount } = useNetworkStatus();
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

  const config = {
    synced: {
      dotClass: 'bg-emerald-400',
      badgeClass: 'bg-emerald-950/40 text-emerald-50 border-emerald-300/40',
      shortLabel: 'Online',
      subLabel: 'Tersinkron',
      fullTitle: 'Online & Tersinkron',
      description:
        'Internet tersambung dan seluruh catatan di HP ini sudah selaras.',
      Icon: CheckCircle2,
      iconColor: 'text-emerald-600',
    },
    pending: {
      dotClass: 'bg-amber-300 animate-pulse',
      badgeClass: 'bg-amber-950/40 text-amber-50 border-amber-300/50',
      shortLabel: 'Menunggu Sinkron',
      subLabel: `${pendingCount} data`,
      fullTitle: `Menunggu Sinkronisasi - ${pendingCount} data`,
      description: `Ada ${pendingCount} data tersimpan aman di HP ini yang menunggu disinkronkan ke cloud saat integrasi aktif.`,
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
          ? `Tidak ada sinyal internet. Tenang, ${pendingCount} data tetap aman tersimpan di HP ini.`
          : 'Tidak ada sinyal internet. Semua catatan tetap berjalan lancar dan tersimpan di HP ini.',
      Icon: WifiOff,
      iconColor: 'text-stone-600',
    },
  }[status];

  const StatusIcon = config.Icon;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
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
          aria-label="Detail status koneksi"
          className="absolute right-0 top-11 z-50 w-72 rounded-2xl border border-stone-200 bg-white p-3.5 text-stone-800 shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusIcon className={`h-5 w-5 shrink-0 ${config.iconColor}`} />
              <p className="text-sm font-bold leading-snug text-stone-900">
                {config.fullTitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup info koneksi"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-stone-600">
            {config.description}
          </p>
        </div>
      )}
    </div>
  );
}
