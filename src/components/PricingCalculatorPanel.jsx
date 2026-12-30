import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Target,
  Utensils,
} from 'lucide-react';
import { db, MENU_CATEGORIES, TRANSACTION_STATUS } from '../db/db';
import {
  getTodaySummary,
  getTodayTransactionsWithItems,
  upsertMenuItem,
} from '../db/operations';
import { useSync } from '../hooks/useSync';
import { formatRupiah } from '../utils/format';

const RECIPE_STORAGE_KEY = 'abbajon_menu_recipe_costs_v1';

function readRecipeCosts() {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(RECIPE_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeRecipeCosts(map) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECIPE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Abaikan jika localStorage terbatas
  }
}

function roundToNearest500(amount) {
  return Math.ceil((Number(amount) || 0) / 500) * 500;
}

export function PricingCalculatorPanel({ ojolPct = 20 }) {
  const { triggerSync } = useSync();
  const [mode, setMode] = useState('harian'); // 'harian' | 'resep'
  const [feedback, setFeedback] = useState('');

  // State Mode A — Target Balik Modal Harian dari Stok & Belanja
  const [bahanCostInput, setBahanCostInput] = useState('500000');
  const [dailyOpsInput, setDailyOpsInput] = useState('100000');
  const [stockPortionsInput, setStockPortionsInput] = useState('80');
  const [targetMarginPct, setTargetMarginPct] = useState(40);
  const [avgSellPriceInput, setAvgSellPriceInput] = useState('15000');

  // State Mode B — Hitung Modal per Resep Menu
  const [selectedMenuId, setSelectedMenuId] = useState('');
  const [recipeMap, setRecipeMap] = useState(() => readRecipeCosts());
  const [costMain, setCostMain] = useState('2500');
  const [costProtein, setCostProtein] = useState('4500');
  const [costVeggieSpice, setCostVeggieSpice] = useState('1500');
  const [costGasPack, setCostGasPack] = useState('1000');
  const [recipeMarginPct, setRecipeMarginPct] = useState(40);

  const menus = useLiveQuery(
    () => db.menus.orderBy('sort_order').toArray(),
    [],
    []
  );
  const ingredients = useLiveQuery(
    () => db.ingredients.orderBy('sort_order').toArray(),
    [],
    []
  );
  const todaySummary = useLiveQuery(() => getTodaySummary(), [], {
    bahanExpenses: 0,
    operasionalExpenses: 0,
  });
  const todayTx = useLiveQuery(() => getTodayTransactionsWithItems(), [], []);

  const activeMenus = useMemo(
    () => menus.filter((m) => m.is_active !== false),
    [menus]
  );

  // Jumlah porsi terjual hari ini (untuk progress bar live balik modal!)
  const todayPortionsSold = useMemo(() => {
    let count = 0;
    for (const tx of todayTx) {
      if (tx.status === TRANSACTION_STATUS.VOIDED) continue;
      for (const item of tx.items || []) {
        count += Number(item.qty) || 0;
      }
    }
    return count;
  }, [todayTx]);

  // Rata-rata harga menu makanan (Mie Ayam & Bakso)
  const averageFoodPrice = useMemo(() => {
    const foodMenus = activeMenus.filter(
      (m) => m.category !== MENU_CATEGORIES.MINUMAN
    );
    if (foodMenus.length === 0) return 15000;
    const sum = foodMenus.reduce((s, m) => s + (Number(m.price) || 0), 0);
    return Math.round(sum / foodMenus.length);
  }, [activeMenus]);

  // Total stok harian dari bahan stok utama (atau fallback ke daily_stock menu lama)
  const totalConfiguredStock = useMemo(() => {
    const activeIngs = ingredients.filter((ing) => ing.is_active !== false);
    if (activeIngs.length > 0) {
      return activeIngs.reduce(
        (max, ing) => Math.max(max, Math.max(0, Number(ing.current_stock) || 0)),
        0
      );
    }
    return activeMenus.reduce(
      (sum, m) =>
        sum + (typeof m.daily_stock === 'number' ? m.daily_stock : 0),
      0
    );
  }, [activeMenus, ingredients]);

  useEffect(() => {
    if (activeMenus.length === 0) {
      if (selectedMenuId) setSelectedMenuId('');
      return;
    }
    if (!activeMenus.some((m) => m.id === selectedMenuId)) {
      setSelectedMenuId(activeMenus[0].id);
    }
  }, [activeMenus, selectedMenuId]);

  const selectedMenu = useMemo(
    () => activeMenus.find((m) => m.id === selectedMenuId) || null,
    [activeMenus, selectedMenuId]
  );

  // Muat estimasi bahan tersimpan untuk menu yang dipilih
  useEffect(() => {
    if (!selectedMenuId) return;
    const saved = recipeMap[selectedMenuId];
    if (saved) {
      setCostMain(String(saved.main ?? 0));
      setCostProtein(String(saved.protein ?? 0));
      setCostVeggieSpice(String(saved.veggie ?? 0));
      setCostGasPack(String(saved.gas ?? 0));
    } else {
      setCostMain('2500');
      setCostProtein('4500');
      setCostVeggieSpice('1500');
      setCostGasPack('1000');
    }
  }, [selectedMenuId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoadTodayData = () => {
    let loadedParts = [];
    if (todaySummary.bahanExpenses > 0) {
      setBahanCostInput(String(todaySummary.bahanExpenses));
      loadedParts.push('belanja bahan');
    }
    if (todaySummary.operasionalExpenses > 0) {
      setDailyOpsInput(String(todaySummary.operasionalExpenses));
      loadedParts.push('operasional');
    }
    const totalPorsiHariIni = totalConfiguredStock + todayPortionsSold;
    if (totalPorsiHariIni > 0) {
      setStockPortionsInput(String(totalPorsiHariIni));
      loadedParts.push('stok porsi');
    }
    setAvgSellPriceInput(String(averageFoodPrice));
    setFeedback(
      loadedParts.length > 0
        ? `Diambil dari data hari ini (${loadedParts.join(', ')} & harga rata-rata menu).`
        : 'Belum ada belanja/stok hari ini; harga jual rata-rata menu sudah diselaraskan.'
    );
  };

  // Perhitungan Mode A (Harian / Stok)
  const bahanCost = Number(String(bahanCostInput).replace(/\D/g, '')) || 0;
  const dailyOps = Number(String(dailyOpsInput).replace(/\D/g, '')) || 0;
  const totalModalHariIni = bahanCost + dailyOps;
  const stockPortions = Math.max(
    1,
    Number(String(stockPortionsInput).replace(/\D/g, '')) || 1
  );
  const modalPerPorsi = Math.ceil(totalModalHariIni / stockPortions);
  const suggestedSellPrice = roundToNearest500(
    modalPerPorsi * (1 + targetMarginPct / 100)
  );
  const activeSellPrice = Math.max(
    1000,
    Number(String(avgSellPriceInput).replace(/\D/g, '')) || suggestedSellPrice
  );
  const breakEvenPortions = Math.ceil(totalModalHariIni / activeSellPrice);
  const projectedFullSellProfit =
    activeSellPrice * stockPortions - totalModalHariIni;
  const breakEvenProgressPct = Math.min(
    100,
    Math.round((todayPortionsSold / Math.max(1, breakEvenPortions)) * 100)
  );
  const remainingToBreakEven = Math.max(0, breakEvenPortions - todayPortionsSold);

  // Perhitungan Mode B (Per Resep Menu)
  const rMain = Number(String(costMain).replace(/\D/g, '')) || 0;
  const rProtein = Number(String(costProtein).replace(/\D/g, '')) || 0;
  const rVeggie = Number(String(costVeggieSpice).replace(/\D/g, '')) || 0;
  const rGas = Number(String(costGasPack).replace(/\D/g, '')) || 0;
  const recipeTotalCost = rMain + rProtein + rVeggie + rGas;
  const currentMenuPrice = Number(selectedMenu?.price) || 0;
  const currentMenuProfit = currentMenuPrice - recipeTotalCost;
  const currentMenuMarginPct =
    currentMenuPrice > 0
      ? Math.round((currentMenuProfit / currentMenuPrice) * 100)
      : 0;
  const suggestedMenuPrice = roundToNearest500(
    recipeTotalCost * (1 + recipeMarginPct / 100)
  );
  const suggestedOjolPrice = roundToNearest500(
    suggestedMenuPrice / Math.max(0.5, 1 - ojolPct / 100)
  );

  const persistRecipeDraft = (patch) => {
    if (!selectedMenuId) return;
    const nextEntry = {
      main: rMain,
      protein: rProtein,
      veggie: rVeggie,
      gas: rGas,
      ...patch,
    };
    const nextMap = { ...recipeMap, [selectedMenuId]: nextEntry };
    setRecipeMap(nextMap);
    writeRecipeCosts(nextMap);
  };

  const handleApplySuggestedPrice = async () => {
    if (!selectedMenu || suggestedMenuPrice <= 0) return;
    await upsertMenuItem({
      ...selectedMenu,
      price: suggestedMenuPrice,
    });
    setFeedback(
      `Harga "${selectedMenu.name}" diperbarui menjadi ${formatRupiah(suggestedMenuPrice)}!`
    );
    triggerSync();
  };

  return (
    <section className="space-y-4">
      {/* Pilih Mode Kalkulator */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-orange-200/80 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => {
            setMode('harian');
            setFeedback('');
          }}
          className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
            mode === 'harian'
              ? 'bg-[#9A3412] text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Target className="h-4 w-4" />
          <span>Balik Modal Stok</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('resep');
            setFeedback('');
          }}
          className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
            mode === 'resep'
              ? 'bg-[#9A3412] text-white shadow-xs'
              : 'text-stone-600 hover:bg-stone-100'
          }`}
        >
          <Utensils className="h-4 w-4" />
          <span>Modal per Menu</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {/* ==================== MODE A: TARGET BALIK MODAL DARI STOK ==================== */}
      {mode === 'harian' ? (
        <div className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-stone-900">
                  Hitung Harga Jual &amp; Balik Modal
                </h3>
                <p className="text-[11px] text-stone-500">
                  Masukkan modal belanja &amp; perkiraan jumlah porsi dari stok
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadTodayData}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-orange-200 bg-orange-50 px-2.5 text-[11px] font-extrabold text-[#9A3412] active:scale-95"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Data Hari Ini</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-stone-700">
                  Belanja Bahan (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    bahanCost > 0
                      ? new Intl.NumberFormat('id-ID').format(bahanCost)
                      : ''
                  }
                  onChange={(e) =>
                    setBahanCostInput(e.target.value.replace(/\D/g, ''))
                  }
                  className="mt-1 min-h-[46px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-extrabold text-stone-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700">
                  Biaya Harian (Gas/Gaji)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    dailyOps > 0
                      ? new Intl.NumberFormat('id-ID').format(dailyOps)
                      : ''
                  }
                  onChange={(e) =>
                    setDailyOpsInput(e.target.value.replace(/\D/g, ''))
                  }
                  className="mt-1 min-h-[46px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-extrabold text-stone-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-stone-700">
                  Stok Jadi Berapa Porsi?
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={stockPortionsInput}
                  onChange={(e) =>
                    setStockPortionsInput(e.target.value.replace(/\D/g, ''))
                  }
                  className="mt-1 min-h-[46px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-extrabold text-stone-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-700">
                  Harga Jual Rata-Rata
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    avgSellPriceInput
                      ? new Intl.NumberFormat('id-ID').format(
                          Number(String(avgSellPriceInput).replace(/\D/g, '')) ||
                            0
                        )
                      : ''
                  }
                  onChange={(e) =>
                    setAvgSellPriceInput(e.target.value.replace(/\D/g, ''))
                  }
                  className="mt-1 min-h-[46px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-extrabold text-stone-900"
                />
              </div>
            </div>

            <div>
              <p className="text-[11px] font-bold text-stone-700">
                Target Untung yang Diinginkan
              </p>
              <div className="mt-1 grid grid-cols-4 gap-1.5">
                {[25, 35, 50, 65].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTargetMarginPct(pct)}
                    className={`min-h-[42px] rounded-xl border text-xs font-extrabold ${
                      targetMarginPct === pct
                        ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                        : 'border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    +{pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Hasil Perkiraan Harga Jual & Target Balik Modal */}
          <div className="space-y-3 rounded-2xl border border-orange-200 bg-orange-50/80 p-4 shadow-xs">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-stone-200 bg-white p-3">
                <p className="text-stone-500">Modal per Porsi</p>
                <p className="mt-1 text-base font-extrabold text-stone-900">
                  {formatRupiah(modalPerPorsi)}
                </p>
                <p className="mt-0.5 text-[10px] text-stone-500">
                  Total modal {formatRupiah(totalModalHariIni)}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="font-bold text-emerald-900">
                  Saran Harga (+{targetMarginPct}%)
                </p>
                <p className="mt-1 text-base font-extrabold text-emerald-900">
                  {formatRupiah(suggestedSellPrice)}
                </p>
                <p className="mt-0.5 text-[10px] text-emerald-800">
                  Dibulatkan rapi Rp 500
                </p>
              </div>
            </div>

            {/* Progress Bar Live Menuju Balik Modal Hari Ini */}
            <div className="rounded-xl border border-orange-200 bg-white p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-stone-900">
                  Target Balik Modal Hari Ini
                </span>
                <span className="font-extrabold text-[#9A3412]">
                  {todayPortionsSold} / {breakEvenPortions} porsi
                </span>
              </div>

              <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-stone-200">
                <div
                  style={{
                    width: `${totalModalHariIni > 0 ? breakEvenProgressPct : 0}%`,
                  }}
                  className={`h-full rounded-full transition-all ${
                    totalModalHariIni > 0 && remainingToBreakEven === 0
                      ? 'bg-emerald-500'
                      : 'bg-[#9A3412]'
                  }`}
                />
              </div>

              <p className="mt-2 leading-relaxed text-stone-700">
                {totalModalHariIni <= 0 ? (
                  <span>
                    Masukkan biaya belanja bahan atau biaya harian di atas untuk
                    menghitung target balik modal.
                  </span>
                ) : remainingToBreakEven === 0 ? (
                  <strong className="text-emerald-700">
                    Alhamdulillah, sudah balik modal! Semua penjualan berikutnya
                    jadi untung bersih.
                  </strong>
                ) : (
                  <>
                    Dengan harga jual rata-rata{' '}
                    <strong>{formatRupiah(activeSellPrice)}</strong>, cukup laku{' '}
                    <strong>{breakEvenPortions} porsi</strong> sudah balik
                    modal (kurang <strong>{remainingToBreakEven} porsi</strong>{' '}
                    lagi hari ini).
                  </>
                )}
              </p>

              <p className="mt-1.5 border-t border-stone-100 pt-1.5 text-[11px] text-stone-600">
                Jika seluruh <strong>{stockPortions} porsi</strong> habis
                terjual, perkiraan untung bersih:{' '}
                <strong
                  className={
                    projectedFullSellProfit >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }
                >
                  {formatRupiah(projectedFullSellProfit)}
                </strong>
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== MODE B: SIMULASI MODAL PER MENU & HARGA OJOL ==================== */
        <div className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#9A3412]" />
              <h3 className="text-sm font-extrabold text-stone-900">
                Simulasi Modal per Mangkuk &amp; Harga Ojol
              </h3>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700">
                Pilih Menu
              </label>
              <select
                value={selectedMenuId}
                onChange={(e) => {
                  setSelectedMenuId(e.target.value);
                  setFeedback('');
                }}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-bold text-stone-900"
              >
                {activeMenus.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — Sekarang {formatRupiah(m.price)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block font-bold text-stone-700">
                  Mie / Bahan Utama
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={costMain}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '');
                    setCostMain(v);
                    persistRecipeDraft({ main: Number(v) || 0 });
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700">
                  Ayam / Daging / Bakso
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={costProtein}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '');
                    setCostProtein(v);
                    persistRecipeDraft({ protein: Number(v) || 0 });
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700">
                  Sayur, Kuah &amp; Bumbu
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={costVeggieSpice}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '');
                    setCostVeggieSpice(v);
                    persistRecipeDraft({ veggie: Number(v) || 0 });
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 font-bold text-stone-900"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700">
                  Gas, Plastik &amp; Lainnya
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={costGasPack}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '');
                    setCostGasPack(v);
                    persistRecipeDraft({ gas: Number(v) || 0 });
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 font-bold text-stone-900"
                />
              </div>
            </div>

            <div>
              <p className="text-[11px] font-bold text-stone-700">
                Target Untung dari Modal
              </p>
              <div className="mt-1 grid grid-cols-4 gap-1.5">
                {[30, 40, 50, 65].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setRecipeMarginPct(pct)}
                    className={`min-h-[42px] rounded-xl border text-xs font-extrabold ${
                      recipeMarginPct === pct
                        ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                        : 'border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    +{pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Analisis Harga Saat Ini vs Saran */}
          {selectedMenu && (
            <div className="space-y-3 rounded-2xl border border-orange-200 bg-white p-4 shadow-xs text-xs">
              <div className="flex items-center justify-between">
                <span className="text-stone-600">Total Modal per Porsi</span>
                <span className="text-sm font-extrabold text-stone-900">
                  {formatRupiah(recipeTotalCost)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-600">
                  Untung Harga Sekarang ({formatRupiah(currentMenuPrice)})
                </span>
                <span
                  className={`text-sm font-extrabold ${
                    currentMenuProfit <= 0
                      ? 'text-rose-700'
                      : currentMenuMarginPct < 20
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {formatRupiah(currentMenuProfit)} ({currentMenuMarginPct}%)
                </span>
              </div>

              {currentMenuMarginPct < 20 && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-rose-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    Perhatian: Untung menu ini terlalu tipis (di bawah 20%).
                    Pertimbangkan menyesuaikan harga jual.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 border-t border-stone-100 pt-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="font-bold text-emerald-900">
                    Saran Harga Warung
                  </p>
                  <p className="mt-1 text-base font-extrabold text-emerald-900">
                    {formatRupiah(suggestedMenuPrice)}
                  </p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
                  <p className="font-bold text-sky-900">
                    Saran Harga Ojol (-{ojolPct}%)
                  </p>
                  <p className="mt-1 text-base font-extrabold text-sky-900">
                    {formatRupiah(suggestedOjolPrice)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={suggestedMenuPrice <= 0}
                onClick={handleApplySuggestedPrice}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#9A3412] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-orange-900 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  Terapkan Harga {formatRupiah(suggestedMenuPrice)} ke{' '}
                  {selectedMenu.name}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
