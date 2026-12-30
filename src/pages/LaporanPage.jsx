import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Ban,
  BarChart3,
  Boxes,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  HardDrive,
  Image as ImageIcon,
  Printer,
  ReceiptText,
  RefreshCw,
  ShoppingBasket,
  SlidersHorizontal,
  Smartphone,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { EmployeePayrollPanel } from '../components/EmployeePayrollPanel';
import { FinanceAnalyticsPanel } from '../components/FinanceAnalyticsPanel';
import { MenuManagerPanel } from '../components/MenuManagerPanel';
import { PhotoLightbox } from '../components/PhotoLightbox';
import { ReceiptModal } from '../components/ReceiptModal';
import { VoidTransactionSheet } from '../components/VoidTransactionSheet';
import {
  db,
  EXPENSE_SOURCES,
  getLocalDatabaseSummary,
  ORDER_TYPES,
  PAYMENT_METHODS,
  TRANSACTION_STATUS,
} from '../db/db';
import {
  getTodayExpenses,
  getTodaySummary,
  getTodayTransactionsWithItems,
  voidTransaction,
} from '../db/operations';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { useSync } from '../hooks/useSync';
import { fetchCloudDashboardToday, formatRelativeSyncTime } from '../lib/sync';
import { formatJam, formatRupiah, formatTanggalHariIni } from '../utils/format';

const PAYMENT_LABELS = {
  [PAYMENT_METHODS.CASH]: 'Tunai',
  [PAYMENT_METHODS.QRIS]: 'QRIS',
  [PAYMENT_METHODS.OJOL]: 'Ojol',
};

export function LaporanPage() {
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  const { lastSyncedLabel, isSyncing, triggerSync } = useSync();

  const [ownerSubTab, setOwnerSubTab] = useState('laporan'); // 'laporan' | 'kelola'
  const [dataSource, setDataSource] = useState('local'); // 'local' | 'cloud'
  const [cloudState, setCloudState] = useState({
    loading: false,
    error: '',
    data: null,
  });

  const [selectedTxToVoid, setSelectedTxToVoid] = useState(null);
  const [voidNotice, setVoidNotice] = useState('');
  const [receiptTx, setReceiptTx] = useState(null);
  const [lightboxPhoto, setLightboxPhoto] = useState(null);

  const dbSummary = useLiveQuery(() => getLocalDatabaseSummary(), [], {
    menus: 0,
    toppings: 0,
    ingredients: 0,
    expenseTemplates: 0,
    transactions: 0,
    expenses: 0,
    dailyClosings: 0,
    employees: 0,
    kasbonsUnpaid: 0,
    payrolls: 0,
    pendingSync: 0,
  });

  const localToday = useLiveQuery(() => getTodaySummary(), [], {
    transactionCount: 0,
    voidedCount: 0,
    totalSales: 0,
    cashSales: 0,
    qrisSales: 0,
    ojolSales: 0,
    nonCashSales: 0,
    totalExpenses: 0,
    priveExpenses: 0,
    netCash: 0,
  });

  const localTransactions = useLiveQuery(
    () => getTodayTransactionsWithItems(),
    [],
    []
  );

  const localExpenses = useLiveQuery(() => getTodayExpenses(), [], []);
  const localIngredients = useLiveQuery(
    () => db.ingredients.orderBy('sort_order').toArray(),
    [],
    []
  );

  const loadCloudData = async () => {
    setCloudState((prev) => ({ ...prev, loading: true, error: '' }));
    const res = await fetchCloudDashboardToday();
    if (!res.ok) {
      setCloudState({
        loading: false,
        error: res.message || 'Gagal mengambil data dari cloud.',
        data: null,
      });
      return;
    }
    setCloudState({
      loading: false,
      error: '',
      data: res,
    });
  };

  const handleSelectSource = (source) => {
    setDataSource(source);
    if (source === 'cloud') {
      loadCloudData();
    }
  };

  const handleConfirmVoid = async ({ transactionId, reason }) => {
    await voidTransaction({ transactionId, reason });
    setVoidNotice(
      `Transaksi ditandai Batal (alasan: "${reason}"). Data tetap tersimpan sebagai catatan pembatalan.`
    );
    triggerSync();
  };

  const isCloudMode = dataSource === 'cloud';
  const activeSummary =
    isCloudMode && cloudState.data ? cloudState.data.summary : localToday;
  const activeTransactions =
    isCloudMode && cloudState.data
      ? cloudState.data.transactions
      : localTransactions;
  const activeExpenses =
    isCloudMode && cloudState.data ? cloudState.data.expenses : localExpenses;
  const activeIngredients = (
    isCloudMode && cloudState.data?.ingredients
      ? cloudState.data.ingredients
      : localIngredients
  ).filter((ing) => ing.is_active !== false);

  const dataRows = [
    { label: 'Daftar Menu Utama', value: `${dbSummary.menus} menu` },
    { label: 'Pilihan Topping', value: `${dbSummary.toppings} topping` },
    { label: 'Bahan Stok Harian', value: `${dbSummary.ingredients || 0} bahan` },
    {
      label: 'Template Belanja Pasar',
      value: `${dbSummary.expenseTemplates} barang`,
    },
    { label: 'Catatan Penjualan', value: `${dbSummary.transactions} catatan` },
    { label: 'Catatan Belanja', value: `${dbSummary.expenses} catatan` },
    { label: 'Catatan Tutup Warung', value: `${dbSummary.dailyClosings} hari` },
    { label: 'Karyawan Terdaftar', value: `${dbSummary.employees || 0} orang` },
    { label: 'Kasbon Belum Lunas', value: `${dbSummary.kasbonsUnpaid || 0} catatan` },
    { label: 'Riwayat Gajian', value: `${dbSummary.payrolls || 0} catatan` },
  ];

  return (
    <div className="space-y-4">
      {/* Sub-Navigasi Khusus Pemilik: Hari Ini, Keuangan, Karyawan, Menu */}
      <div
        role="tablist"
        aria-label="Menu Pemilik"
        className="grid grid-cols-4 gap-1 rounded-2xl border border-orange-200/80 bg-white p-1.5 shadow-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={ownerSubTab === 'laporan'}
          onClick={() => setOwnerSubTab('laporan')}
          className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-extrabold transition active:scale-95 ${
            ownerSubTab === 'laporan'
              ? 'bg-[#9A3412] text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <BarChart3 className="h-4 w-4 shrink-0" />
          <span>Hari Ini</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={ownerSubTab === 'keuangan'}
          onClick={() => setOwnerSubTab('keuangan')}
          className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-extrabold transition active:scale-95 ${
            ownerSubTab === 'keuangan'
              ? 'bg-[#9A3412] text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Wallet className="h-4 w-4 shrink-0" />
          <span>Keuangan</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={ownerSubTab === 'karyawan'}
          onClick={() => setOwnerSubTab('karyawan')}
          className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-extrabold transition active:scale-95 ${
            ownerSubTab === 'karyawan'
              ? 'bg-[#9A3412] text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Users className="h-4 w-4 shrink-0" />
          <span>Karyawan</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={ownerSubTab === 'kelola'}
          onClick={() => setOwnerSubTab('kelola')}
          className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-extrabold transition active:scale-95 ${
            ownerSubTab === 'kelola'
              ? 'bg-[#9A3412] text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" />
          <span>Menu</span>
        </button>
      </div>

      {ownerSubTab === 'kelola' ? (
        <MenuManagerPanel />
      ) : ownerSubTab === 'karyawan' ? (
        <EmployeePayrollPanel />
      ) : ownerSubTab === 'keuangan' ? (
        <FinanceAnalyticsPanel />
      ) : (
        <>
          {/* Pemberitahuan pembatalan berhasil */}
          {voidNotice && (
            <div
              role="status"
              className="flex items-start justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 shadow-xs"
            >
              <div className="flex items-start gap-2">
                <Ban className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <p className="text-xs font-bold leading-relaxed">{voidNotice}</p>
              </div>
              <button
                type="button"
                onClick={() => setVoidNotice('')}
                aria-label="Tutup pemberitahuan pembatalan"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-amber-800 hover:bg-amber-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Header Laporan & Pilihan Sumber Data (HP Ini vs Cloud) */}
          <section className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-stone-900">
                  Dashboard Pemilik
                </h2>
                <p className="mt-0.5 text-xs text-stone-600">
                  {formatTanggalHariIni()}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-stone-500">
                  Terakhir update:{' '}
                  <strong>
                    {isCloudMode && cloudState.data?.fetchedAt
                      ? formatRelativeSyncTime(cloudState.data.fetchedAt)
                      : lastSyncedLabel}
                  </strong>
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  isCloudMode ? loadCloudData() : triggerSync()
                }
                disabled={isSyncing || cloudState.loading}
                aria-label="Segarkan data laporan"
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 text-xs font-extrabold text-[#9A3412] transition hover:bg-orange-100 active:scale-95 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    isSyncing || cloudState.loading ? 'animate-spin' : ''
                  }`}
                />
                <span>Segarkan</span>
              </button>
            </div>

            {/* Switcher Data Lokal HP vs Pantau Cloud */}
            <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => handleSelectSource('local')}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  !isCloudMode
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600'
                }`}
              >
                <HardDrive className="h-3.5 w-3.5" />
                <span>Data HP Ini</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectSource('cloud')}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                  isCloudMode
                    ? 'bg-white text-[#9A3412] shadow-xs'
                    : 'text-stone-600'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>Pantau Cloud</span>
              </button>
            </div>

            {/* Pesan jika mode Cloud belum terhubung */}
            {isCloudMode && cloudState.error && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                {cloudState.error}
              </div>
            )}

            {/* Kartu Ringkasan: Total Omzet, Total Belanja, Estimasi Uang Bersih */}
            <div className="mt-3.5 grid grid-cols-1 gap-2.5">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                      <TrendingUp className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-emerald-950">
                        Total Omzet Hari Ini
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        {activeSummary.transactionCount} transaksi selesai
                      </p>
                    </div>
                  </div>
                  <p
                    data-testid="laporan-total-omzet"
                    className="shrink-0 text-base font-extrabold text-emerald-900"
                  >
                    {formatRupiah(activeSummary.totalSales)}
                  </p>
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-emerald-200/70 pt-2 text-[11px] text-emerald-950">
                  <div>
                    <p className="text-emerald-800">Tunai</p>
                    <p className="font-extrabold">
                      {formatRupiah(activeSummary.cashSales)}
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-800">QRIS</p>
                    <p className="font-extrabold">
                      {formatRupiah(activeSummary.qrisSales)}
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-800">Ojol</p>
                    <p className="font-extrabold">
                      {formatRupiah(activeSummary.ojolSales)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3">
                  <div className="flex items-center gap-1.5 text-rose-800">
                    <TrendingDown className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold">Total Belanja</span>
                  </div>
                  <p
                    data-testid="laporan-total-belanja"
                    className="mt-1.5 text-base font-extrabold text-rose-950"
                  >
                    {formatRupiah(activeSummary.totalExpenses)}
                  </p>
                  {activeSummary.priveExpenses > 0 && (
                    <p className="mt-0.5 text-[10px] text-rose-700">
                      Prive: {formatRupiah(activeSummary.priveExpenses)}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-orange-200 bg-orange-50/80 p-3">
                  <div className="flex items-center gap-1.5 text-[#9A3412]">
                    <Wallet className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold">
                      Estimasi Uang Bersih
                    </span>
                  </div>
                  <p
                    data-testid="laporan-uang-bersih"
                    className="mt-1.5 text-base font-extrabold text-stone-900"
                  >
                    {formatRupiah(activeSummary.netCash)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-stone-500">
                    Di luar Ambil Pribadi
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Pantau Sisa Stok Bahan Harian (Tampil Lokal maupun Cloud!) */}
          {activeIngredients.length > 0 && (
            <section
              aria-label="Pantau sisa stok bahan"
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Boxes className="h-4 w-4 text-[#9A3412]" />
                  <h3 className="text-sm font-extrabold text-stone-800">
                    Sisa Stok Bahan ({activeIngredients.length})
                  </h3>
                </div>
                <span className="text-[10px] font-bold text-stone-500">
                  {isCloudMode ? 'Live Cloud' : 'Data HP Ini'}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                {activeIngredients.map((ing) => {
                  const stock = Math.max(0, Number(ing.current_stock) || 0);
                  const lowLimit = Number(ing.low_stock_threshold ?? 5);
                  const isOut = stock <= 0;
                  const isLow = stock > 0 && stock <= lowLimit;
                  const cardTone = isOut
                    ? 'border-rose-200 bg-rose-50/70 text-rose-900'
                    : isLow
                      ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                      : 'border-emerald-200 bg-emerald-50/60 text-emerald-950';

                  return (
                    <div
                      key={ing.id}
                      className={`rounded-xl border px-3 py-2.5 text-xs ${cardTone}`}
                    >
                      <p className="truncate font-bold">{ing.name}</p>
                      <p className="mt-0.5 text-base font-extrabold">
                        {isOut ? 'Habis' : `${stock} ${ing.unit || 'pcs'}`}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Daftar Riwayat Transaksi & Log Pembatalan (Void) */}
          <section
            aria-label="Riwayat transaksi hari ini"
            className="space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ReceiptText className="h-4 w-4 text-[#9A3412]" />
                <h3 className="text-sm font-extrabold text-stone-800">
                  Riwayat &amp; Log Pembatalan ({activeTransactions.length})
                </h3>
              </div>
              {activeSummary.voidedCount > 0 && (
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                  {activeSummary.voidedCount} batal
                </span>
              )}
            </div>

            {activeTransactions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-4 text-center text-xs text-stone-500">
                Belum ada transaksi hari ini.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeTransactions.map((tx) => {
                  const isVoided = tx.status === TRANSACTION_STATUS.VOIDED;

                  return (
                    <article
                      key={tx.id}
                      className={`rounded-2xl border p-3.5 shadow-xs ${
                        isVoided
                          ? 'border-rose-200 bg-rose-50/40'
                          : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                            <Clock className="h-3 w-3" />
                            {formatJam(tx.created_at)}
                          </span>
                          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-[#9A3412]">
                            {tx.order_type === ORDER_TYPES.TAKEAWAY
                              ? 'Bungkus'
                              : 'Makan di Tempat'}
                          </span>
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            {PAYMENT_LABELS[tx.payment_method] ||
                              tx.payment_method}
                          </span>
                          {isVoided && (
                            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
                              Dibatalkan
                            </span>
                          )}
                        </div>

                        <p
                          className={`shrink-0 text-sm font-extrabold ${
                            isVoided
                              ? 'text-stone-400 line-through'
                              : 'text-stone-900'
                          }`}
                        >
                          {formatRupiah(tx.total_amount)}
                        </p>
                      </div>

                      <ul
                        className={`mt-2 space-y-1 text-xs ${
                          isVoided
                            ? 'text-stone-400 line-through'
                            : 'text-stone-700'
                        }`}
                      >
                        {tx.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-start justify-between gap-2"
                          >
                            <span>
                              <strong>{item.qty}×</strong> {item.menu_name}
                              {item.toppings.length > 0 && (
                                <span className="opacity-80">
                                  {' '}
                                  (+{' '}
                                  {item.toppings
                                    .map((t) =>
                                      t.qty > 1 ? `${t.name} ×${t.qty}` : t.name
                                    )
                                    .join(', ')}
                                  )
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-semibold">
                              {formatRupiah(item.subtotal)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {tx.payment_method === PAYMENT_METHODS.CASH &&
                        !isVoided && (
                          <p className="mt-2 border-t border-stone-100 pt-1.5 text-[11px] text-stone-500">
                            Bayar {formatRupiah(tx.cash_received)} • Kembalian{' '}
                            <strong className="text-emerald-700">
                              {formatRupiah(tx.change_amount)}
                            </strong>
                          </p>
                        )}

                      {isVoided ? (
                        <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                          <strong>Alasan batal:</strong> {tx.void_reason || '-'}
                        </div>
                      ) : (
                        <div className="mt-2.5 flex gap-2 border-t border-stone-100 pt-2.5">
                          <button
                            type="button"
                            onClick={() => setReceiptTx(tx)}
                            className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 text-xs font-extrabold text-stone-800 hover:bg-stone-100 active:scale-[0.98]"
                          >
                            <Printer className="h-4 w-4" />
                            <span>Struk</span>
                          </button>
                          {!isCloudMode && (
                            <button
                              type="button"
                              onClick={() => setSelectedTxToVoid(tx)}
                              className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 text-xs font-extrabold text-rose-700 transition hover:bg-rose-100 active:scale-[0.98]"
                            >
                              <Ban className="h-4 w-4" />
                              <span>Batalkan</span>
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Belanja & Bukti Nota Hari Ini (Tampil Lokal maupun Cloud!) */}
          {activeExpenses.length > 0 && (
            <section
              aria-label="Belanja dan bukti nota hari ini"
              className="space-y-2.5"
            >
              <div className="flex items-center gap-1.5">
                <ShoppingBasket className="h-4 w-4 text-[#9A3412]" />
                <h3 className="text-sm font-extrabold text-stone-800">
                  Belanja &amp; Bukti Nota Hari Ini ({activeExpenses.length})
                </h3>
              </div>

              <div className="space-y-2">
                {activeExpenses.map((exp) => {
                  const isVoided = exp.status === TRANSACTION_STATUS.VOIDED;
                  return (
                    <article
                      key={exp.id}
                      className={`rounded-2xl border p-3.5 text-xs shadow-xs ${
                        isVoided
                          ? 'border-rose-200 bg-rose-50/40'
                          : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-extrabold ${
                              isVoided
                                ? 'text-stone-400 line-through'
                                : 'text-stone-900'
                            }`}
                          >
                            {exp.item_name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-stone-500">
                            {formatJam(exp.created_at)} •{' '}
                            {exp.source === EXPENSE_SOURCES.LACI
                              ? 'Uang Laci'
                              : 'Transfer'}
                            {isVoided ? ' • Dibatalkan' : ''}
                          </p>
                          {exp.notes && (
                            <p className="mt-1 text-stone-600">{exp.notes}</p>
                          )}
                          {isVoided && exp.void_reason && (
                            <p className="mt-1 text-rose-800">
                              Alasan batal: <strong>{exp.void_reason}</strong>
                            </p>
                          )}
                        </div>
                        <p
                          className={`shrink-0 text-sm font-extrabold ${
                            isVoided
                              ? 'text-stone-400 line-through'
                              : 'text-rose-700'
                          }`}
                        >
                          -{formatRupiah(exp.amount)}
                        </p>
                      </div>

                      {exp.receipt_photo && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxPhoto({
                              src: exp.receipt_photo,
                              title: `Nota ${exp.item_name} (${formatRupiah(exp.amount)})`,
                            })
                          }
                          className="mt-2.5 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 text-[11px] font-extrabold text-sky-800 hover:bg-sky-100"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          <span>Lihat Foto Nota</span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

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
                      Pasang di layar utama agar bisa dibuka cepat seperti
                      aplikasi biasa dan tetap lancar saat offline.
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
                    <strong>Tambahkan ke Layar Utama</strong> agar aplikasi
                    selalu siap dipakai walau tanpa sinyal.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Bottom Sheet Alasan Pembatalan Transaksi */}
          <VoidTransactionSheet
            transaction={selectedTxToVoid}
            onClose={() => setSelectedTxToVoid(null)}
            onConfirmVoid={handleConfirmVoid}
          />

          {/* Modal Struk Pembelian 58mm / WhatsApp */}
          <ReceiptModal
            transaction={receiptTx}
            onClose={() => setReceiptTx(null)}
          />

          {/* Modal Zoom Foto Nota Belanja */}
          <PhotoLightbox
            src={lightboxPhoto?.src}
            title={lightboxPhoto?.title}
            onClose={() => setLightboxPhoto(null)}
          />
        </>
      )}
    </div>
  );
}
