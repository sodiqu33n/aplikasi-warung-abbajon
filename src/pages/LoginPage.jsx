import { useState } from 'react';
import {
  CloudOff,
  Crown,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Moon,
  ShieldCheck,
  Store,
  Sun,
} from 'lucide-react';
import { useAuth, USER_ROLES } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

export function LoginPage() {
  const { isSupabaseConfigured, loginWithEmail, loginAsDemoRole } = useAuth();
  const { isDark, toggleLightDark } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    try {
      setIsSubmitting(true);
      await loginWithEmail({ email, password });
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal masuk. Coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#ebe6df]">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col justify-between bg-[#FFFBF5] px-5 py-8 shadow-2xl shadow-stone-900/10 sm:border-x sm:border-stone-300/70">
        <button
          type="button"
          onClick={toggleLightDark}
          aria-label={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
          className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 shadow-xs transition active:scale-95"
        >
          {isDark ? (
            <Sun className="h-5 w-5 text-amber-400" />
          ) : (
            <Moon className="h-5 w-5" />
          )}
        </button>

        <div className="space-y-6">
          {/* Header Identitas Warung */}
          <div className="flex flex-col items-center text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-[#9A3412] p-2 shadow-lg shadow-orange-950/20">
              <img
                src="/favicon.svg"
                alt="Logo Warung Abbajon"
                className="h-full w-full"
              />
            </div>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-stone-900">
              Warung Abbajon
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              Kasir kilat &amp; catatan keuangan harian Mie Ayam &amp; Bakso.
              Masuk sesuai peran Anda.
            </p>
          </div>

          {/* Kartu Form Login */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-3xl border border-orange-200/80 bg-white p-5 shadow-sm"
          >
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-bold text-stone-700"
              >
                Email Akun
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="kasir@abbajon.id"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrorMsg('');
                  }}
                  className="min-h-[50px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-10 pr-3.5 text-sm font-semibold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-stone-700"
              >
                Kata Sandi
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg('');
                  }}
                  className="min-h-[50px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-10 pr-12 text-sm font-semibold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? 'Sembunyikan kata sandi'
                      : 'Lihat kata sandi'
                  }
                  className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800"
              >
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md shadow-orange-950/15 transition hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
            >
              <LogIn className="h-5 w-5" />
              <span>{isSubmitting ? 'Sedang Masuk...' : 'Masuk Aplikasi'}</span>
            </button>
          </form>

          {/* Info Status Koneksi Cloud & Akses Cepat Simulasi Lokal saat .env belum diisi */}
          {isSupabaseConfigured ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-950">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p className="leading-relaxed">
                Terhubung ke cloud Supabase. Peran <strong>Kasir</strong> atau{' '}
                <strong>Pemilik</strong> akan aktif otomatis sesuai akun Anda.
              </p>
            </div>
          ) : (
            <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
              <div className="flex items-start gap-2 text-amber-950">
                <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="text-xs leading-relaxed">
                  <p className="font-extrabold">Mode Lokal (Cloud Belum Diisi)</p>
                  <p className="mt-0.5 text-amber-900/90">
                    Isi file <code className="font-mono">.env</code> dengan kunci
                    Supabase Anda untuk sinkron antar-HP. Untuk coba sekarang,
                    pilih peran di bawah atau masuk lewat form di atas:
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => loginAsDemoRole(USER_ROLES.KASIR)}
                  className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-center text-stone-800 shadow-xs transition hover:border-[#9A3412] hover:bg-orange-50 active:scale-95"
                >
                  <span className="flex items-center gap-1 text-xs font-extrabold">
                    <Store className="h-4 w-4 text-[#9A3412]" />
                    <span>Masuk Kasir</span>
                  </span>
                  <span className="text-[10px] text-stone-500">
                    Kasir, Belanja, Tutup
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => loginAsDemoRole(USER_ROLES.PEMILIK)}
                  className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl border border-[#9A3412] bg-[#9A3412] px-3 py-2 text-center text-white shadow-xs transition hover:bg-orange-900 active:scale-95"
                >
                  <span className="flex items-center gap-1 text-xs font-extrabold">
                    <Crown className="h-4 w-4 text-amber-200" />
                    <span>Masuk Pemilik</span>
                  </span>
                  <span className="text-[10px] text-orange-100">
                    Semua + Laporan &amp; Harga
                  </span>
                </button>
              </div>
            </section>
          )}
        </div>

        <p className="mt-6 text-center text-[11px] text-stone-500">
          Catatan tetap aman tersimpan di HP walau sinyal hilang.
        </p>
      </div>
    </div>
  );
}
