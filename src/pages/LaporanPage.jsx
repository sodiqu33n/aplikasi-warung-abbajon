import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Download,
  HardDrive,
  Smartphone,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getLocalDatabaseSummary } from '../db/db';
import { getTodaySummary } from '../db/operations';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { formatRupiah, formatTanggalHariIni } from '../utils/format';

export function LaporanPage() {
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();

  const dbSummary = useLiveQuery(() => getLocalDatabaseSummary(), [], {
    menus: 0,
    toppings: 0,
    expenseTemplates: 0,
    transactions: 0,
    expenses: 0,
    dailyClosings: 0,
    pendingSync: 0,
  });

  const today = useLiveQuery(() => getTodaySummary(), [], {
    totalSales: 0,
    cashSales: 0,
    nonCashSales: 0,
    totalExpenses: 0,
    priveExpenses: 0,
    netCash: 0,
  });

  const dataRows = [
    { label: 'Daftar Menu Utama', value: `${dbSummary.menus} menu` },
    { label: 'Pilihan Topping', value: `${dbSummary.toppings} topping` },
    {
      label: 'Template Belanja Pasar',
      value: `${dbSummary.expenseTemplates} barang`,
    },
    { label: 'Catatan Penjualan', value: `${dbSummary.transactions} catatan` },
    { label: 'Catatan Belanja', value: `${dbSummary.expenses} catatan` },
    { label: 'Catatan Tutup Warung', value: `${dbSummary.dailyClosings} hari` },
  ];

  return (
    <div className="space-y-4">
      {/* Header Laporan */}
      <section className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
        <h2 className="text-lg font-extrabold text-stone-900">
          Laporan Harian
        </h2>
        <p className="mt-0.5 text-xs text-stone-600">
          Ringkasan catatan hari ini ({formatTanggalHariIni()}).
        </p>

        {/* Kartu Ringkasan Uang Masuk, Belanja, Uang Bersih */}
        <div className="mt-3.5 grid grid-cols-1 gap-2.5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <TrendingUp className="h-5 w-5" />
                </span>
                <p className="text-xs font-semibold text-emerald-950">
                  Uang Masuk Hari Ini
                </p>
              </div>
              <p className="shrink-0 text-base font-extrabold text-emerald-900">
                {formatRupiah(today.totalSales)}
              </p>
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-emerald-200/70 pt-2 text-[11px] text-emerald-900">
              <span>
                Tunai: <strong>{formatRupiah(today.cashSales)}</strong>
              </span>
              <span>
                QRIS &amp; Ojol:{' '}
                <strong>{formatRupiah(today.nonCashSales)}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3">
              <div className="flex items-center gap-1.5 text-rose-800">
                <TrendingDown className="h-4 w-4 shrink-0" />
                <span className="text-xs font-semibold">Belanja Hari Ini</span>
              </div>
              <p className="mt-1.5 text-base font-extrabold text-rose-950">
                {formatRupiah(today.totalExpenses)}
              </p>
              {today.priveExpenses > 0 && (
                <p className="mt-0.5 text-[10px] text-rose-700">
                  Termasuk Ambil Pribadi {formatRupiah(today.priveExpenses)}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-orange-200 bg-orange-50/80 p-3">
              <div className="flex items-center gap-1.5 text-[#9A3412]">
                <Wallet className="h-4 w-4 shrink-0" />
                <span className="text-xs font-semibold">Uang Bersih</span>
              </div>
              <p className="mt-1.5 text-base font-extrabold text-stone-900">
                {formatRupiah(today.netCash)}
              </p>
              <p className="mt-0.5 text-[10px] text-stone-500">
                Di luar Ambil Pribadi
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Status Penyimpanan Lokal di HP */}
      <section
        aria-label="Data tersimpan di HP"
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <HardDrive className="h-5 w-5 shrink-0 text-[#9A3412]" />
            <h3 className="whitespace-nowrap text-sm font-bold text-stone-900">
              Data di HP
            </h3>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900">
            {dbSummary.pendingSync} belum kirim
          </span>
        </div>

        <dl className="mt-3 divide-y divide-stone-100 text-sm">
          {dataRows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between py-2"
            >
              <dt className="text-stone-600">{row.label}</dt>
              <dd className="font-bold text-stone-900">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Status Pemasangan di Layar Utama HP */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-[#9A3412]">
            <Smartphone className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-stone-900">
              Aplikasi di Layar Utama HP
            </h3>
            {isInstalled ? (
              <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Sudah terpasang dan siap dipakai tanpa sinyal.
              </p>
            ) : canInstall ? (
              <>
                <p className="mt-0.5 text-xs text-stone-600">
                  Pasang di layar utama agar bisa dibuka cepat seperti aplikasi
                  biasa dan tetap lancar saat offline.
                </p>
                <button
                  type="button"
                  onClick={promptInstall}
                  className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#9A3412] px-4 text-sm font-bold text-white shadow-xs transition hover:bg-orange-900 active:scale-[0.98]"
                >
                  <Download className="h-4 w-4" />
                  Pasang di Layar Utama HP
                </button>
              </>
            ) : (
              <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
                Buka menu browser HP lalu pilih{' '}
                <strong>Tambahkan ke Layar Utama</strong> agar aplikasi selalu
                siap dipakai walau tanpa sinyal.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
