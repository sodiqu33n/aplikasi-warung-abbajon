import { useState } from 'react';
import { LogOut, Monitor, Moon, RefreshCw, Sun, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { formatTanggalHariIni } from '../utils/format';
import { BottomNav } from './BottomNav';
import { ConnectionStatusBadge } from './ConnectionStatusBadge';

export function MobileShell({ activeTab, onSelectTab, children }) {
  const { user, isOwner, logout, refreshProfile } = useAuth();
  const { themeMode, isDark, setThemeMode, toggleLightDark } = useTheme();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [refreshingRole, setRefreshingRole] = useState(false);
  const tanggalHariIni = formatTanggalHariIni();
  const roleLabel = isOwner ? 'Pemilik' : 'Kasir';

  return (
    <div className="min-h-dvh w-full bg-[#ebe6df]">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[#FFFBF5] shadow-2xl shadow-stone-900/10 sm:border-x sm:border-stone-300/70">
        {/* Header persisten: identitas, tema terang/gelap, status koneksi & tombol keluar */}
        <header className="safe-top sticky top-0 z-30 bg-[#9A3412] px-3 pb-3 text-white shadow-md shadow-orange-950/15">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src="/favicon.svg"
                alt="Logo Warung Abbajon"
                className="h-8 w-8 shrink-0 rounded-xl bg-[#FFFBF5] p-0.5 shadow-xs"
              />
              <div className="min-w-0">
                <h1 className="truncate text-[13.5px] font-extrabold leading-tight tracking-tight text-white">
                  Warung Abbajon
                </h1>
                <p className="truncate text-[10px] font-medium text-orange-100/90">
                  {roleLabel} • {tanggalHariIni}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <ConnectionStatusBadge />
              <button
                type="button"
                onClick={toggleLightDark}
                aria-label={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
                title={isDark ? 'Mode Terang' : 'Mode Gelap'}
                className="flex h-[38px] w-[36px] shrink-0 items-center justify-center rounded-xl border border-white/25 bg-black/15 text-orange-50 transition hover:bg-black/25 active:scale-95"
              >
                {isDark ? (
                  <Sun className="h-4 w-4 text-amber-300" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setConfirmLogoutOpen(true)}
                aria-label="Keluar dari akun"
                title="Keluar akun"
                className="flex h-[38px] w-[36px] shrink-0 items-center justify-center rounded-xl border border-white/25 bg-black/15 text-orange-50 transition hover:bg-black/25 active:scale-95"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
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

        {/* Modal Konfirmasi Keluar Akun & Pengaturan Tema */}
        {confirmLogoutOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pengaturan akun dan tema"
            className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[1px]"
            onClick={() => setConfirmLogoutOpen(false)}
          >
            <div
              className="w-full max-w-[360px] space-y-4 rounded-3xl bg-white p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-stone-900">
                    Akun &amp; Tampilan
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    Masuk sebagai <strong>{user?.fullName || roleLabel}</strong>{' '}
                    ({roleLabel}). Catatan yang tersimpan di HP tetap aman saat
                    keluar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmLogoutOpen(false)}
                  aria-label="Tutup dialog"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-500"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {user?.profileWarning && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] font-semibold leading-relaxed text-amber-950">
                  {user.profileWarning}
                </div>
              )}

              <button
                type="button"
                disabled={refreshingRole}
                onClick={async () => {
                  setRefreshingRole(true);
                  try {
                    await refreshProfile();
                  } finally {
                    setRefreshingRole(false);
                  }
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 text-xs font-extrabold text-[#9A3412] active:scale-95 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingRole ? 'animate-spin' : ''}`}
                />
                <span>
                  {refreshingRole
                    ? 'Memeriksa Peran...'
                    : 'Segarkan Peran dari Supabase'}
                </span>
              </button>

              {/* Pilihan Tema 3 Mode */}
              <div>
                <p className="mb-1.5 text-xs font-bold text-stone-700">
                  Tema Tampilan
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'light', label: 'Terang', Icon: Sun },
                    { id: 'dark', label: 'Gelap', Icon: Moon },
                    { id: 'system', label: 'Ikuti HP', Icon: Monitor },
                  ].map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setThemeMode(id)}
                      className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl border text-xs font-extrabold transition ${
                        themeMode === id
                          ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                          : 'border-stone-200 bg-stone-50 text-stone-700'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-stone-100 pt-3">
                <button
                  type="button"
                  onClick={() => setConfirmLogoutOpen(false)}
                  className="min-h-[48px] rounded-xl border border-stone-200 bg-stone-50 text-xs font-extrabold text-stone-700 active:scale-95"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmLogoutOpen(false);
                    logout();
                  }}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 text-xs font-extrabold text-white shadow-xs hover:bg-rose-700 active:scale-95"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Ya, Keluar</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
