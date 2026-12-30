import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Building2,
  Calculator,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Download,
  Flame,
  Percent,
  Plus,
  PlusCircle,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { PricingCalculatorPanel } from './PricingCalculatorPanel';
import { ProfitCalendarPanel } from './ProfitCalendarPanel';
import {
  EXPENSE_SOURCES,
  OTHER_INCOME_CATEGORIES,
  WALLET_TYPES,
} from '../db/db';
import {
  exportPeriodToCsv,
  getIngredientPriceTrends,
  getLocalMonthKey,
  getOjolCommissionPercent,
  getPeriodAnalytics,
  getRecentOtherIncomes,
  getRecentWalletTransfers,
  getRecurringBills,
  getWalletBalances,
  payRecurringBillNow,
  saveOtherIncome,
  saveWalletTransfer,
  setOjolCommissionPercent,
  upsertRecurringBill,
} from '../db/financeOps';
import { getLocalDateKey } from '../db/operations';
import { useSync } from '../hooks/useSync';
import { formatJam, formatRupiah } from '../utils/format';

const FINANCE_SUB_TABS = [
  { id: 'kalender', label: 'Kalender', Icon: CalendarDays },
  { id: 'harga', label: 'Hitung Harga', Icon: Calculator },
  { id: 'rekap', label: 'Rekap', Icon: BarChart3 },
  { id: 'dompet', label: 'Dompet', Icon: Wallet },
  { id: 'masuk', label: 'Masuk Lain', Icon: PlusCircle },
  { id: 'tagihan', label: 'Tagihan', Icon: CalendarClock },
];

const WALLET_LABELS = {
  [WALLET_TYPES.LACI]: 'Uang Laci (Tunai)',
  [WALLET_TYPES.TRANSFER]: 'Rekening Bank',
  [WALLET_TYPES.QRIS_OJOL]: 'QRIS & Ojol',
};

const OTHER_INCOME_LABELS = {
  [OTHER_INCOME_CATEGORIES.BORONGAN]: 'Borongan / Katering',
  [OTHER_INCOME_CATEGORIES.MODAL]: 'Tambah Modal Bos',
  [OTHER_INCOME_CATEGORIES.LAINNYA]: 'Pemasukan Lain',
};

function offsetDateKey(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return getLocalDateKey(d);
}

function monthStartKey() {
  const d = new Date();
  return getLocalDateKey(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function FinanceAnalyticsPanel() {
  const { triggerSync } = useSync();
  const [subTab, setSubTab] = useState('kalender');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // State Rekap Periode & Komisi Ojol
  const [preset, setPreset] = useState('7hari'); // 'hari' | '7hari' | 'bulan' | 'custom'
  const [startDate, setStartDate] = useState(() => offsetDateKey(6));
  const [endDate, setEndDate] = useState(() => getLocalDateKey());
  const [ojolPct, setOjolPct] = useState(() => getOjolCommissionPercent());
  const [analytics, setAnalytics] = useState(null);

  // State Pindah Saldo Dompet
  const [fromWallet, setFromWallet] = useState(WALLET_TYPES.LACI);
  const [toWallet, setToWallet] = useState(WALLET_TYPES.TRANSFER);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  // State Pemasukan Lain
  const [incTitle, setIncTitle] = useState('');
  const [incCategory, setIncCategory] = useState(OTHER_INCOME_CATEGORIES.BORONGAN);
  const [incAmount, setIncAmount] = useState('');
  const [incSource, setIncSource] = useState(EXPENSE_SOURCES.LACI);
  const [incNotes, setIncNotes] = useState('');

  // State Tagihan Rutin
  const [billName, setBillName] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDueDay, setBillDueDay] = useState('5');

  const wallets = useLiveQuery(
    () => getWalletBalances(ojolPct),
    [ojolPct],
    { laci: 0, bank: 0, qrisOjol: 0, totalSaldo: 0 }
  );
  const recentTransfers = useLiveQuery(() => getRecentWalletTransfers(8), [], []);
  const recentIncomes = useLiveQuery(() => getRecentOtherIncomes(10), [], []);
  const recurringBills = useLiveQuery(() => getRecurringBills(), [], []);
  const priceTrends = useLiveQuery(() => getIngredientPriceTrends(), [], []);

  const currentMonthKey = getLocalMonthKey();

  useEffect(() => {
    let active = true;
    getPeriodAnalytics({
      startDateKey: startDate,
      endDateKey: endDate,
      ojolCommissionPct: ojolPct,
    }).then((data) => {
      if (active) setAnalytics(data);
    });
    return () => {
      active = false;
    };
  }, [startDate, endDate, ojolPct, wallets, recentIncomes, recurringBills]);

  const applyPreset = (nextPreset) => {
    setPreset(nextPreset);
    const today = getLocalDateKey();
    if (nextPreset === 'hari') {
      setStartDate(today);
      setEndDate(today);
    } else if (nextPreset === '7hari') {
      setStartDate(offsetDateKey(6));
      setEndDate(today);
    } else if (nextPreset === 'bulan') {
      setStartDate(monthStartKey());
      setEndDate(today);
    }
  };

  const handleUpdateOjolPct = (nextVal) => {
    const clean = setOjolCommissionPercent(nextVal);
    setOjolPct(clean);
  };

  const handleSaveTransfer = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setFeedback('');
    try {
      const saved = await saveWalletTransfer({
        fromWallet,
        toWallet,
        amount: Number(String(transferAmount).replace(/\D/g, '')) || 0,
        notes: transferNotes,
      });
      setTransferAmount('');
      setTransferNotes('');
      setFeedback(
        `Pindah saldo ${formatRupiah(saved.amount)} (${WALLET_LABELS[saved.from_wallet]} → ${WALLET_LABELS[saved.to_wallet]}) tersimpan.`
      );
      triggerSync();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mencatat pindah saldo.');
    }
  };

  const handleSaveOtherIncome = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setFeedback('');
    try {
      const saved = await saveOtherIncome({
        title: incTitle,
        category: incCategory,
        amount: Number(String(incAmount).replace(/\D/g, '')) || 0,
        source: incSource,
        notes: incNotes,
      });
      setIncTitle('');
      setIncAmount('');
      setIncNotes('');
      setFeedback(
        `Pemasukan "${saved.title}" (${formatRupiah(saved.amount)}) berhasil dicatat.`
      );
      triggerSync();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mencatat pemasukan lain.');
    }
  };

  const handleSaveBill = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setFeedback('');
    try {
      const saved = await upsertRecurringBill({
        name: billName,
        amount: Number(String(billAmount).replace(/\D/g, '')) || 0,
        due_day: Number(billDueDay) || 1,
      });
      setBillName('');
      setBillAmount('');
      setFeedback(`Tagihan rutin "${saved.name}" ditambahkan.`);
      triggerSync();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan tagihan rutin.');
    }
  };

  const handlePayBill = async (bill, source) => {
    setErrorMsg('');
    setFeedback('');
    try {
      await payRecurringBillNow({ bill, source });
      setFeedback(
        `Tagihan "${bill.name}" (${formatRupiah(bill.amount)}) sudah dibayar & masuk catatan pengeluaran.`
      );
      triggerSync();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mencatat pembayaran tagihan.');
    }
  };

  const maxTrendValue = useMemo(() => {
    if (!analytics?.dailyTrend?.length) return 1;
    return Math.max(
      1,
      ...analytics.dailyTrend.flatMap((d) => [d.sales, d.expenses])
    );
  }, [analytics]);

  const unpaidBillsCount = useMemo(
    () =>
      recurringBills.filter(
        (b) => b.is_active !== false && b.last_paid_month !== currentMonthKey
      ).length,
    [recurringBills, currentMonthKey]
  );

  return (
    <div className="space-y-4">
      {/* Sub-Navigasi 6 Bagian Keuangan (2 baris x 3 kolom lega) */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs">
        {FINANCE_SUB_TABS.map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
                setErrorMsg('');
              }}
              className={`relative flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-extrabold transition active:scale-95 ${
                active
                  ? 'bg-[#9A3412] text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
              {id === 'tagihan' && unpaidBillsCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                  {unpaidBillsCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p className="text-xs font-bold leading-relaxed">{feedback}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback('')}
            aria-label="Tutup pesan"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800">
          {errorMsg}
        </p>
      )}

      {/* ==================== 0. KALENDER & GRAFIK UNTUNG-RUGI ==================== */}
      {subTab === 'kalender' && <ProfitCalendarPanel ojolPct={ojolPct} />}

      {/* ==================== 0B. KALKULATOR HARGA JUAL & BALIK MODAL ==================== */}
      {subTab === 'harga' && <PricingCalculatorPanel ojolPct={ojolPct} />}

      {/* ==================== 1. REKAP MINGGUAN / BULANAN & GRAFIK ==================== */}
      {subTab === 'rekap' && (
        <section className="space-y-4">
          {/* Pemilih Periode */}
          <div className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-stone-900">
                Rekap Keuangan Warung
              </h3>
              <button
                type="button"
                disabled={!analytics}
                onClick={() => exportPeriodToCsv(analytics)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-700 active:scale-95 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Excel (.csv)</span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {[
                { id: 'hari', label: 'Hari Ini' },
                { id: '7hari', label: '7 Hari' },
                { id: 'bulan', label: 'Bulan Ini' },
                { id: 'custom', label: 'Tanggal' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyPreset(opt.id)}
                  className={`min-h-[44px] rounded-xl border text-[11px] font-extrabold transition ${
                    preset === opt.id
                      ? 'border-[#9A3412] bg-[#9A3412] text-white'
                      : 'border-stone-200 bg-stone-50 text-stone-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {preset === 'custom' && (
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <input
                  type="date"
                  aria-label="Tanggal mulai"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs font-bold text-stone-800"
                />
                <input
                  type="date"
                  aria-label="Tanggal selesai"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs font-bold text-stone-800"
                />
              </div>
            )}

            {/* Ringkasan Untung Bersih */}
            {analytics && (
              <div className="mt-3.5 space-y-2.5">
                <div className="rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50 to-amber-50 p-3.5">
                  <p className="text-xs font-bold text-[#9A3412]">
                    Perkiraan Untung Bersih ({analytics.startDateKey} s/d{' '}
                    {analytics.endDateKey})
                  </p>
                  <p
                    className={`mt-1 text-2xl font-extrabold ${
                      analytics.netProfit >= 0
                        ? 'text-emerald-800'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatRupiah(analytics.netProfit)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-stone-600">
                    Uang masuk bersih dikurangi belanja bahan, operasional &amp;
                    gaji (di luar Ambil Pribadi &amp; Modal).
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <p className="font-bold text-emerald-900">
                      Uang Masuk Bersih
                    </p>
                    <p className="mt-1 text-base font-extrabold text-emerald-950">
                      {formatRupiah(analytics.totalRevenueNet)}
                    </p>
                    <p className="mt-1 text-[10px] text-emerald-800">
                      {analytics.transactionCount} transaksi kasir
                      {analytics.otherRevenue > 0
                        ? ` + ${formatRupiah(analytics.otherRevenue)} lain`
                        : ''}
                    </p>
                  </div>

                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                    <p className="font-bold text-rose-900">Belanja Warung</p>
                    <p className="mt-1 text-base font-extrabold text-rose-950">
                      {formatRupiah(analytics.totalWarungExpenses)}
                    </p>
                    <p className="mt-1 text-[10px] text-rose-800">
                      Ambil Pribadi: {formatRupiah(analytics.expensePrive)}
                    </p>
                  </div>
                </div>

                {/* Rincian Pengeluaran per Kategori */}
                <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-xs">
                  <div className="grid grid-cols-2 gap-y-1.5">
                    <span className="text-stone-600">Belanja Bahan</span>
                    <span className="text-right font-bold text-stone-900">
                      {formatRupiah(analytics.expenseBahan)}
                    </span>
                    <span className="text-stone-600">Operasional &amp; Gaji</span>
                    <span className="text-right font-bold text-stone-900">
                      {formatRupiah(analytics.expenseOperasional)}
                    </span>
                    <span className="text-stone-600">Kasbon Keluar</span>
                    <span className="text-right font-bold text-stone-900">
                      {formatRupiah(analytics.expenseKasbon)}
                    </span>
                    {analytics.ojolGross > 0 && (
                      <>
                        <span className="text-stone-600">
                          Potongan Ojol ({analytics.ojolCommissionPct}%)
                        </span>
                        <span className="text-right font-bold text-rose-700">
                          -{formatRupiah(analytics.ojolCommission)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Grafik Batang Tren Harian */}
          {analytics && analytics.dailyTrend.length > 0 && (
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-stone-900">
                  Grafik Harian (Masuk vs Keluar)
                </h4>
                <div className="flex items-center gap-2 text-[10px] font-bold">
                  <span className="flex items-center gap-1 text-emerald-700">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                    Masuk
                  </span>
                  <span className="flex items-center gap-1 text-rose-700">
                    <span className="h-2.5 w-2.5 rounded-xs bg-rose-400" />
                    Belanja
                  </span>
                </div>
              </div>

              <div className="mt-4 flex h-36 items-end justify-between gap-1.5 border-b border-stone-200 pb-2">
                {analytics.dailyTrend.map((day) => {
                  const salesHeight = Math.max(
                    day.sales > 0 ? 8 : 2,
                    Math.round((day.sales / maxTrendValue) * 100)
                  );
                  const expHeight = Math.max(
                    day.expenses > 0 ? 8 : 2,
                    Math.round((day.expenses / maxTrendValue) * 100)
                  );
                  return (
                    <div
                      key={day.dateKey}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                    >
                      <div className="flex h-full w-full items-end justify-center gap-0.5">
                        <div
                          title={`Masuk ${day.shortLabel}: ${formatRupiah(day.sales)}`}
                          style={{ height: `${salesHeight}%` }}
                          className="w-2.5 rounded-t-md bg-emerald-500 transition-all"
                        />
                        <div
                          title={`Belanja ${day.shortLabel}: ${formatRupiah(day.expenses)}`}
                          style={{ height: `${expHeight}%` }}
                          className="w-2.5 rounded-t-md bg-rose-400 transition-all"
                        />
                      </div>
                      <span className="text-[9px] font-bold text-stone-500">
                        {day.shortLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top 5 Menu Paling Laris */}
          {analytics && analytics.topMenus.length > 0 && (
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-orange-600" />
                <h4 className="text-sm font-extrabold text-stone-900">
                  Menu Paling Laris
                </h4>
              </div>
              <div className="mt-3 space-y-2.5">
                {analytics.topMenus.map((menu, index) => (
                  <div
                    key={menu.name}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[11px] font-extrabold text-[#9A3412]">
                        {index + 1}
                      </span>
                      <span className="truncate font-bold text-stone-900">
                        {menu.name}
                      </span>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-extrabold text-stone-900">
                        {menu.qty} porsi
                      </p>
                      <p className="text-[10px] text-stone-500">
                        {formatRupiah(menu.revenue)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pantau Kenaikan Harga Bahan Pasar */}
          {priceTrends.length > 0 && (
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-stone-900">
                  Pantau Harga Bahan Pasar
                </h4>
                <span className="text-[10px] font-bold text-stone-500">
                  vs belanja sebelumnya
                </span>
              </div>
              <div className="mt-3 space-y-2.5">
                {priceTrends.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-stone-900">
                        {item.name}
                      </p>
                      <p className="text-[10px] text-stone-500">
                        Terakhir {item.latestDate}
                        {item.latestQtyNote ? ` • ${item.latestQtyNote}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-extrabold text-stone-900">
                        {formatRupiah(item.latestUnitPrice)}
                        {item.unitLabel}
                      </p>
                      {item.delta !== null && item.delta !== 0 ? (
                        <span
                          className={`inline-flex items-center gap-0.5 text-[10px] font-extrabold ${
                            item.delta > 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {item.delta > 0 ? (
                            <TrendingUp className="h-3 w-3" />
                          ) : (
                            <TrendingDown className="h-3 w-3" />
                          )}
                          {item.delta > 0 ? '+' : '-'}
                          {formatRupiah(Math.abs(item.delta))}
                        </span>
                      ) : (
                        <span className="text-[10px] text-stone-400">
                          {item.buyCount > 1 ? 'Stabil' : 'Baru 1×'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pengaturan Persen Komisi Ojol */}
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Percent className="h-4 w-4 text-[#9A3412]" />
                <h4 className="text-xs font-extrabold text-stone-900">
                  Potongan Komisi Ojol (GoFood/Grab/Shopee)
                </h4>
              </div>
              <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-extrabold text-[#9A3412]">
                {ojolPct}%
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-1.5">
              {[0, 15, 20, 25].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleUpdateOjolPct(pct)}
                  className={`min-h-[44px] rounded-xl border text-xs font-extrabold ${
                    ojolPct === pct
                      ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                      : 'border-stone-200 bg-stone-50 text-stone-700'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ==================== 2. SALDO DOMPET & PINDAH SALDO ==================== */}
      {subTab === 'dompet' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
            <p className="text-xs font-bold text-stone-500">
              Total Saldo Warung (3 Kantong)
            </p>
            <p className="mt-1 text-2xl font-extrabold text-stone-900">
              {formatRupiah(wallets.totalSaldo)}
            </p>

            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2.5">
                <span className="font-bold text-stone-800">Uang Laci (Tunai)</span>
                <span className="text-sm font-extrabold text-[#9A3412]">
                  {formatRupiah(wallets.laci)}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
                <span className="font-bold text-stone-800">Rekening Bank</span>
                <span className="text-sm font-extrabold text-sky-900">
                  {formatRupiah(wallets.bank)}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                <span className="font-bold text-stone-800">
                  Dompet QRIS &amp; Ojol
                </span>
                <span className="text-sm font-extrabold text-emerald-900">
                  {formatRupiah(wallets.qrisOjol)}
                </span>
              </div>
            </div>
          </div>

          {/* Form Pindah Saldo */}
          <form
            onSubmit={handleSaveTransfer}
            className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-[#9A3412]" />
              <h3 className="text-sm font-extrabold text-stone-900">
                Pindah Saldo (Setor / Tarik / Cairkan)
              </h3>
            </div>
            <p className="text-[11px] text-stone-500">
              Pindah kantong tidak mengubah hitungan omzet maupun belanja.
            </p>

            {/* Preset cepat pindah saldo */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setFromWallet(WALLET_TYPES.LACI);
                  setToWallet(WALLET_TYPES.TRANSFER);
                }}
                className="min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-1.5 text-[10px] font-extrabold text-stone-800 hover:bg-orange-50"
              >
                Setor Laci → Bank
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromWallet(WALLET_TYPES.TRANSFER);
                  setToWallet(WALLET_TYPES.LACI);
                }}
                className="min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-1.5 text-[10px] font-extrabold text-stone-800 hover:bg-orange-50"
              >
                Tarik Bank → Laci
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromWallet(WALLET_TYPES.QRIS_OJOL);
                  setToWallet(WALLET_TYPES.TRANSFER);
                }}
                className="min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-1.5 text-[10px] font-extrabold text-stone-800 hover:bg-orange-50"
              >
                Cair QRIS → Bank
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-stone-700">
                  Dari Kantong
                </label>
                <select
                  value={fromWallet}
                  onChange={(e) => setFromWallet(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs font-bold text-stone-900"
                >
                  {Object.entries(WALLET_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700">
                  Ke Kantong
                </label>
                <select
                  value={toWallet}
                  onChange={(e) => setToWallet(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs font-bold text-stone-900"
                >
                  {Object.entries(WALLET_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-stone-400">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Nominal pindah saldo"
                value={
                  transferAmount
                    ? new Intl.NumberFormat('id-ID').format(
                        Number(String(transferAmount).replace(/\D/g, '')) || 0
                      )
                    : ''
                }
                onChange={(e) =>
                  setTransferAmount(e.target.value.replace(/\D/g, ''))
                }
                className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-9 pr-3 text-sm font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
              />
            </div>

            <input
              type="text"
              placeholder="Catatan (opsional, mis. Setor hasil jualan)"
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-xs text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
            />

            <button
              type="submit"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#9A3412] text-sm font-extrabold text-white shadow-xs hover:bg-orange-900 active:scale-[0.98]"
            >
              <ArrowLeftRight className="h-4 w-4" />
              <span>Simpan Pindah Saldo</span>
            </button>
          </form>

          {recentTransfers.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-stone-600">
                Riwayat Pindah Saldo ({recentTransfers.length})
              </p>
              {recentTransfers.map((tr) => (
                <div
                  key={tr.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white p-3 text-xs"
                >
                  <div>
                    <p className="font-extrabold text-stone-900">
                      {WALLET_LABELS[tr.from_wallet]} →{' '}
                      {WALLET_LABELS[tr.to_wallet]}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {formatJam(tr.created_at)}
                      {tr.notes ? ` • ${tr.notes}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-extrabold text-[#9A3412]">
                    {formatRupiah(tr.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== 3. PEMASUKAN LAIN (BORONGAN / MODAL) ==================== */}
      {subTab === 'masuk' && (
        <section className="space-y-4">
          <form
            onSubmit={handleSaveOtherIncome}
            className="space-y-3 rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs"
          >
            <h3 className="text-sm font-extrabold text-stone-900">
              Catat Pemasukan di Luar Kasir
            </h3>
            <p className="text-[11px] text-stone-500">
              Untuk pesanan katering/borongan, tambahan modal Bos, atau
              pemasukan lain.
            </p>

            <input
              type="text"
              placeholder="Mis. DP 50 porsi pengajian Pak RT"
              value={incTitle}
              onChange={(e) => setIncTitle(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
            />

            <div className="grid grid-cols-3 gap-1.5">
              {Object.entries(OTHER_INCOME_LABELS).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setIncCategory(id)}
                  className={`min-h-[48px] rounded-xl border px-1.5 text-[11px] font-extrabold ${
                    incCategory === id
                      ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                      : 'border-stone-200 bg-stone-50 text-stone-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-stone-400">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Nominal uang masuk"
                value={
                  incAmount
                    ? new Intl.NumberFormat('id-ID').format(
                        Number(String(incAmount).replace(/\D/g, '')) || 0
                      )
                    : ''
                }
                onChange={(e) =>
                  setIncAmount(e.target.value.replace(/\D/g, ''))
                }
                className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-9 pr-3 text-sm font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIncSource(EXPENSE_SOURCES.LACI)}
                className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold ${
                  incSource === EXPENSE_SOURCES.LACI
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-stone-200 bg-stone-50 text-stone-700'
                }`}
              >
                <Banknote className="h-4 w-4" />
                <span>Masuk Laci</span>
              </button>
              <button
                type="button"
                onClick={() => setIncSource(EXPENSE_SOURCES.TRANSFER)}
                className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold ${
                  incSource === EXPENSE_SOURCES.TRANSFER
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-stone-200 bg-stone-50 text-stone-700'
                }`}
              >
                <Building2 className="h-4 w-4" />
                <span>Masuk Bank</span>
              </button>
            </div>

            <input
              type="text"
              placeholder="Catatan tambahan (opsional)"
              value={incNotes}
              onChange={(e) => setIncNotes(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-xs text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
            />

            <button
              type="submit"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-extrabold text-white shadow-xs hover:bg-emerald-700 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              <span>Simpan Pemasukan</span>
            </button>
          </form>

          {recentIncomes.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-stone-600">
                Pemasukan Lain Terbaru ({recentIncomes.length})
              </p>
              {recentIncomes.map((inc) => (
                <div
                  key={inc.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-stone-200 bg-white p-3 text-xs"
                >
                  <div>
                    <p className="font-extrabold text-stone-900">{inc.title}</p>
                    <p className="text-[11px] text-stone-500">
                      {OTHER_INCOME_LABELS[inc.category]} •{' '}
                      {inc.source === EXPENSE_SOURCES.LACI
                        ? 'Masuk Laci'
                        : 'Masuk Bank'}
                    </p>
                  </div>
                  <span className="shrink-0 font-extrabold text-emerald-700">
                    +{formatRupiah(inc.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== 4. TAGIHAN RUTIN BULANAN ==================== */}
      {subTab === 'tagihan' && (
        <section className="space-y-4">
          <form
            onSubmit={handleSaveBill}
            className="space-y-3 rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs"
          >
            <h3 className="text-sm font-extrabold text-stone-900">
              Tambah Tagihan Rutin Bulanan
            </h3>
            <p className="text-[11px] text-stone-500">
              Catat sewa lapak, listrik, air, atau iuran kebersihan agar tidak
              lupa tiap bulan.
            </p>

            <input
              type="text"
              placeholder="Mis. Sewa Ruko / Token Listrik / Air PDAM"
              value={billName}
              onChange={(e) => setBillName(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                inputMode="numeric"
                placeholder="Nominal (Rp)"
                value={
                  billAmount
                    ? new Intl.NumberFormat('id-ID').format(
                        Number(String(billAmount).replace(/\D/g, '')) || 0
                      )
                    : ''
                }
                onChange={(e) =>
                  setBillAmount(e.target.value.replace(/\D/g, ''))
                }
                className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
              />
              <input
                type="number"
                min={1}
                max={31}
                placeholder="Tgl jatuh tempo (1-31)"
                value={billDueDay}
                onChange={(e) => setBillDueDay(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#9A3412] text-sm font-extrabold text-white shadow-xs hover:bg-orange-900 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              <span>Simpan Tagihan Rutin</span>
            </button>
          </form>

          <div className="space-y-2">
            <p className="text-xs font-bold text-stone-600">
              Daftar Tagihan Bulan Ini ({currentMonthKey})
            </p>
            {recurringBills.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-4 text-center text-xs text-stone-500">
                Belum ada tagihan rutin bulanan.
              </div>
            ) : (
              recurringBills.map((bill) => {
                const isPaidThisMonth = bill.last_paid_month === currentMonthKey;
                return (
                  <article
                    key={bill.id}
                    className={`rounded-2xl border p-3.5 text-xs shadow-xs ${
                      isPaidThisMonth
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-amber-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-stone-900">
                          {bill.name}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          Jatuh tempo setiap tanggal {bill.due_day}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-stone-900">
                          {formatRupiah(bill.amount)}
                        </p>
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isPaidThisMonth
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {isPaidThisMonth ? 'Lunas Bulan Ini' : 'Belum Dibayar'}
                        </span>
                      </div>
                    </div>

                    {!isPaidThisMonth && (
                      <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-stone-100 pt-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            handlePayBill(bill, EXPENSE_SOURCES.LACI)
                          }
                          className="min-h-[44px] rounded-xl border border-orange-200 bg-orange-50 text-[11px] font-extrabold text-[#9A3412] hover:bg-orange-100"
                        >
                          Bayar (Uang Laci)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handlePayBill(bill, EXPENSE_SOURCES.TRANSFER)
                          }
                          className="min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 text-[11px] font-extrabold text-stone-800 hover:bg-stone-100"
                        >
                          Bayar (Transfer)
                        </button>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}
    </div>
  );
}
