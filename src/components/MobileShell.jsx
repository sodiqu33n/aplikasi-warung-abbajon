import { useAuth } from '../contexts/AuthContext';
import { formatTanggalHariIni } from '../utils/format';
import { BottomNav } from './BottomNav';
import { ConnectionStatusBadge } from './ConnectionStatusBadge';

export function MobileShell({ activeTab, onSelectTab, children }) {
  const { isOwner } = useAuth();
  const tanggalHariIni = formatTanggalHariIni();
  const roleLabel = isOwner ? 'Pemilik' : 'Kasir';

  return (
    <div className="min-h-dvh w-full bg-[#ebe6df]">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[#FFFBF5] shadow-2xl shadow-stone-900/10 sm:border-x sm:border-stone-300/70">
        {/* Header persisten dengan identitas warung & indikator status koneksi */}
        <header className="safe-top sticky top-0 z-30 bg-[#9A3412] px-3.5 pb-3 text-white shadow-md shadow-orange-950/15">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src="/favicon.svg"
                alt="Logo Warung Abbajon"
                className="h-8 w-8 shrink-0 rounded-xl bg-[#FFFBF5] p-0.5 shadow-xs"
              />
              <div className="min-w-0">
                <h1 className="whitespace-nowrap text-[15px] font-extrabold leading-tight tracking-tight text-white">
                  Warung Abbajon
                </h1>
                <p className="truncate text-[11px] font-medium text-orange-100/90">
                  {roleLabel} • {tanggalHariIni}
                </p>
              </div>
            </div>

            <ConnectionStatusBadge />
          </div>
        </header>

        {/* Konten utama */}
        <main className="flex-1 px-4 pb-24 pt-4">{children}</main>

        {/* Navigasi bawah sesuai peran (Kasir: 3 tab, Pemilik: 4 tab) */}
        <BottomNav
          activeTab={activeTab}
          onSelectTab={onSelectTab}
          isOwner={isOwner}
        />
      </div>
    </div>
  );
}
