import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Ban,
  Bookmark,
  Boxes,
  CalendarOff,
  CheckCircle2,
  Clock,
  Coffee,
  Package,
  Printer,
  ReceiptText,
  Soup,
  Store,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { CartFloatingBar } from '../components/CartFloatingBar';
import { DailyStockSheet } from '../components/DailyStockSheet';
import { MenuModifierSheet } from '../components/MenuModifierSheet';
import { PaymentSheet } from '../components/PaymentSheet';
import { ReceiptModal } from '../components/ReceiptModal';
import { VoidTransactionSheet } from '../components/VoidTransactionSheet';
import { useAuth } from '../contexts/AuthContext';
import {
  db,
  MENU_CATEGORIES,
  ORDER_TYPES,
  PAYMENT_METHODS,
  TRANSACTION_STATUS,
} from '../db/db';
import {
  deleteOpenBill,
  getAllOpenBills,
  saveOpenBill,
} from '../db/financeOps';
import {
  getHolidayMap,
  resolveDayHolidayStatus,
  setDateHolidayStatus,
} from '../db/holidayOps';
import {
  getLocalDateKey,
  getMenuAvailability,
  getTodayTransactionsWithItems,
  saveTransaction,
  TAKEAWAY_FEE_AMOUNT,
  voidTransaction,
} from '../db/operations';
import { useSync } from '../hooks/useSync';
import { formatJam, formatRupiah } from '../utils/format';
import { getMenuIcon } from '../utils/icons';

const CATEGORY_META = {
  [MENU_CATEGORIES.MIE_AYAM]: {
    label: 'Mie Ayam',
    cardClass: 'border-amber-300 bg-amber-50/95 hover:bg-amber-100/80',
    badgeClass: 'bg-amber-200/85 text-amber-950',
    priceClass: 'text-amber-950',
    Icon: Utensils,
  },
  [MENU_CATEGORIES.BAKSO]: {
    label: 'Bakso',
    cardClass: 'border-orange-300 bg-orange-50/95 hover:bg-orange-100/80',
    badgeClass: 'bg-orange-200/85 text-orange-950',
    priceClass: 'text-[#9A3412]',
    Icon: Soup,
  },
  [MENU_CATEGORIES.MINUMAN]: {
    label: 'Minuman',
    cardClass: 'border-emerald-300 bg-emerald-50/95 hover:bg-emerald-100/80',
    badgeClass: 'bg-emerald-200/85 text-emerald-950',
    priceClass: 'text-emerald-950',
    Icon: Coffee,
  },
};

const FILTER_OPTIONS = [
  { id: 'semua', label: 'Semua' },
  { id: MENU_CATEGORIES.MIE_AYAM, label: 'Mie Ayam' },
  { id: MENU_CATEGORIES.BAKSO, label: 'Bakso' },
  { id: MENU_CATEGORIES.MINUMAN, label: 'Minuman' },
];

const PAYMENT_LABELS = {
  [PAYMENT_METHODS.CASH]: 'Tunai',
  [PAYMENT_METHODS.QRIS]: 'QRIS',
  [PAYMENT_METHODS.OJOL]: 'Ojol',
};

function buildCartKey(menuId, toppings) {
  const toppingSig = [...toppings]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => `${t.id}:${t.qty}`)
    .join('|');
  return `${menuId}__${toppingSig}`;
}

export function KasirPage() {
  const { user } = useAuth();
  const { triggerSync } = useSync();
  const [selectedCategory, setSelectedCategory] = useState('semua');
  const [orderType, setOrderType] = useState(ORDER_TYPES.DINE_IN);
  const [includeTakeawayFee, setIncludeTakeawayFee] = useState(false);
  const [cartItems, setCartItems] = useState([]);
  const [activeMenu, setActiveMenu] = useState(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [successNotice, setSuccessNotice] = useState(null);
  const [txToVoid, setTxToVoid] = useState(null);
  const [activeOpenBill, setActiveOpenBill] = useState(null);
  const [receiptTx, setReceiptTx] = useState(null);
  const [isStockSheetOpen, setIsStockSheetOpen] = useState(false);
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false);
  const [holidayReason, setHolidayReason] = useState('');
  const todayDateKey = getLocalDateKey();

  const menus = useLiveQuery(
    () => db.menus.orderBy('sort_order').toArray(),
    [],
    []
  );

  const toppings = useLiveQuery(
    () => db.toppings.orderBy('sort_order').toArray(),
    [],
    []
  );

  const ingredients = useLiveQuery(
    () => db.ingredients.orderBy('sort_order').toArray(),
    [],
    []
  );

  const todayTransactions = useLiveQuery(
    () => getTodayTransactionsWithItems(),
    [],
    []
  );

  const openBills = useLiveQuery(() => getAllOpenBills(), [], []);
  const holidayMap = useLiveQuery(() => getHolidayMap(), [], {});
  const todayHoliday = useMemo(
    () => resolveDayHolidayStatus(todayDateKey, holidayMap),
    [todayDateKey, holidayMap]
  );

  const activeMenus = useMemo(
    () => menus.filter((item) => item.is_active !== false),
    [menus]
  );

  const filteredMenus = useMemo(
    () =>
      selectedCategory === 'semua'
        ? activeMenus
        : activeMenus.filter((item) => item.category === selectedCategory),
    [activeMenus, selectedCategory]
  );

  const activeToppings = useMemo(
    () => toppings.filter((item) => item.is_active !== false),
    [toppings]
  );

  const activeIngredients = useMemo(
    () => ingredients.filter((item) => item.is_active !== false),
    [ingredients]
  );

  const ingredientMap = useMemo(() => {
    const map = {};
    for (const ing of ingredients) {
      map[ing.id] = ing;
    }
    return map;
  }, [ingredients]);

  // Jumlah per menu yang sedang ada di keranjang (untuk badge cepat di kartu menu)
  const cartQtyByMenu = useMemo(() => {
    const map = {};
    for (const item of cartItems) {
      map[item.menuId] = (map[item.menuId] || 0) + item.qty;
    }
    return map;
  }, [cartItems]);

  const totalCartQty = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.qty, 0),
    [cartItems]
  );

  const itemsSubtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.subtotal, 0),
    [cartItems]
  );

  const takeawayFee =
    orderType === ORDER_TYPES.TAKEAWAY && includeTakeawayFee
      ? TAKEAWAY_FEE_AMOUNT
      : 0;
  const totalCartAmount = itemsSubtotal + takeawayFee;

  const activeTodayTransactions = useMemo(
    () =>
      todayTransactions.filter(
        (tx) => tx.status !== TRANSACTION_STATUS.VOIDED
      ),
    [todayTransactions]
  );

  const todayTotalSales = useMemo(
    () =>
      activeTodayTransactions.reduce(
        (sum, tx) => sum + (Number(tx.total_amount) || 0),
        0
      ),
    [activeTodayTransactions]
  );

  const handleAddToCart = (entry) => {
    const cartKey = buildCartKey(entry.menuId, entry.toppings);
    setCartItems((prev) => {
      const existingIndex = prev.findIndex((item) => item.cartKey === cartKey);
      if (existingIndex === -1) {
        return [...prev, { ...entry, cartKey }];
      }
      const next = [...prev];
      const existing = next[existingIndex];
      const newQty = existing.qty + entry.qty;
      next[existingIndex] = {
        ...existing,
        qty: newQty,
        subtotal: existing.unitPrice * newQty,
      };
      return next;
    });
    setSuccessNotice(null);
  };

  const handleUpdateItemQty = (cartKey, delta) => {
    const next = cartItems
      .map((item) => {
        if (item.cartKey !== cartKey) return item;
        const nextQty = item.qty + delta;
        if (nextQty <= 0) return null;
        return {
          ...item,
          qty: nextQty,
          subtotal: item.unitPrice * nextQty,
        };
      })
      .filter(Boolean);
    setCartItems(next);
    if (next.length === 0) {
      setIsPaymentOpen(false);
      setActiveOpenBill(null);
    }
  };

  const handleRemoveItem = (cartKey) => {
    const next = cartItems.filter((item) => item.cartKey !== cartKey);
    setCartItems(next);
    if (next.length === 0) {
      setIsPaymentOpen(false);
      setActiveOpenBill(null);
    }
  };

  const handleConfirmPayment = async ({ paymentMethod, cashReceived }) => {
    const { transaction, items: savedItems } = await saveTransaction({
      orderType,
      includeTakeawayFee,
      paymentMethod,
      cashReceived,
      items: cartItems,
      cashierId: user?.id || 'kasir_lokal',
    });

    const fullReceiptObj = {
      ...transaction,
      items: savedItems.map((it) => ({
        ...it,
        toppings: (() => {
          try {
            return JSON.parse(it.toppings_json || '[]');
          } catch {
            return [];
          }
        })(),
      })),
    };

    if (activeOpenBill?.id) {
      await deleteOpenBill(activeOpenBill.id);
      setActiveOpenBill(null);
    }

    setCartItems([]);
    setIsPaymentOpen(false);
    setOrderType(ORDER_TYPES.DINE_IN);
    setIncludeTakeawayFee(false);

    setSuccessNotice({
      totalAmount: transaction.total_amount,
      paymentMethod: transaction.payment_method,
      cashReceived: transaction.cash_received,
      changeAmount: transaction.change_amount,
      receiptTx: fullReceiptObj,
    });

    // Kirim latar belakang ke cloud bila online & terhubung Supabase
    triggerSync();
  };

  const handleSaveAsOpenBill = async (label) => {
    await saveOpenBill({
      id: activeOpenBill?.id || null,
      label,
      orderType,
      includeTakeawayFee,
      items: cartItems,
      totalAmount: totalCartAmount,
    });
    setCartItems([]);
    setActiveOpenBill(null);
    setIsPaymentOpen(false);
    setOrderType(ORDER_TYPES.DINE_IN);
    setIncludeTakeawayFee(false);
  };

  const handleLoadOpenBill = (bill) => {
    setActiveOpenBill(bill);
    setCartItems(bill.items || []);
    setOrderType(bill.order_type || ORDER_TYPES.DINE_IN);
    setIncludeTakeawayFee(Boolean(bill.include_takeaway_fee));
    setIsPaymentOpen(true);
  };

  const handleConfirmVoid = async ({ transactionId, reason }) => {
    await voidTransaction({ transactionId, reason });
    triggerSync();
  };

  return (
    <div className={`space-y-4 ${totalCartQty > 0 ? 'pb-20' : ''}`}>
      {/* Notifikasi sukses setelah bayar */}
      {successNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-emerald-950 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div className="text-xs leading-relaxed">
              <p className="text-sm font-extrabold text-emerald-900">
                Transaksi Tersimpan!
              </p>
              <p className="mt-0.5">
                Total <strong>{formatRupiah(successNotice.totalAmount)}</strong>{' '}
                ({PAYMENT_LABELS[successNotice.paymentMethod] || 'Tunai'})
                {successNotice.paymentMethod === PAYMENT_METHODS.CASH && (
                  <>
                    {' '}
                    • Diterima {formatRupiah(successNotice.cashReceived)} •{' '}
                    <strong>
                      Kembalian {formatRupiah(successNotice.changeAmount)}
                    </strong>
                  </>
                )}
              </p>
              {successNotice.receiptTx && (
                <button
                  type="button"
                  onClick={() => setReceiptTx(successNotice.receiptTx)}
                  className="mt-2 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 active:scale-95"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak / Kirim Struk</span>
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Banner Warung Libur Hari Ini (Default Senin / Libur Khusus) */}
      {todayHoliday.isClosed && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CalendarOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div className="text-xs leading-relaxed">
                <p className="text-sm font-extrabold">Warung Sedang Libur</p>
                <p className="mt-0.5">
                  {todayHoliday.reason}. Tab Belanja tetap bisa dipakai jika ada
                  belanja persiapan.
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await setDateHolidayStatus({
                dateKey: todayDateKey,
                isClosed: false,
                reason: 'Buka khusus hari ini',
                markEmployeesOff: false,
              });
              triggerSync();
            }}
            className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#9A3412] px-3 text-xs font-extrabold text-white active:scale-[0.98]"
          >
            <Store className="h-4 w-4" />
            <span>Buka Khusus &amp; Jualan Hari Ini</span>
          </button>
        </div>
      )}

      {/* Kontrol Tipe Pesanan & Filter Kategori */}
      <section className="rounded-2xl border border-orange-200/80 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-stone-900">
            Kasir Kilat
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setHolidayReason(todayHoliday.reason || '');
                setIsHolidayModalOpen(true);
              }}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold ${
                todayHoliday.isClosed
                  ? 'border-amber-300 bg-amber-100 text-amber-950'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-amber-300'
              }`}
            >
              <CalendarOff className="h-3.5 w-3.5" />
              <span>{todayHoliday.isClosed ? 'Libur' : 'Libur?'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsStockSheetOpen(true)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 text-[11px] font-bold text-stone-700 hover:border-orange-300 hover:bg-orange-50 hover:text-[#9A3412]"
            >
              <Boxes className="h-3.5 w-3.5" />
              <span>Stok</span>
            </button>
          </div>
        </div>

        {/* Toggle sekali ketuk Makan di Tempat vs Bungkus */}
        <div
          role="group"
          aria-label="Pilih tipe pesanan"
          className="mt-3 grid grid-cols-2 gap-2"
        >
          <button
            type="button"
            onClick={() => setOrderType(ORDER_TYPES.DINE_IN)}
            aria-pressed={orderType === ORDER_TYPES.DINE_IN}
            className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-95 ${
              orderType === ORDER_TYPES.DINE_IN
                ? 'border-[#9A3412] bg-[#9A3412] text-white shadow-xs'
                : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
            }`}
          >
            <Utensils className="h-4 w-4" />
            <span>Makan di Tempat</span>
          </button>
          <button
            type="button"
            onClick={() => setOrderType(ORDER_TYPES.TAKEAWAY)}
            aria-pressed={orderType === ORDER_TYPES.TAKEAWAY}
            className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-95 ${
              orderType === ORDER_TYPES.TAKEAWAY
                ? 'border-[#9A3412] bg-[#9A3412] text-white shadow-xs'
                : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
            }`}
          >
            <Package className="h-4 w-4" />
            <span>Bungkus</span>
          </button>
        </div>

        {/* Opsi biaya bungkus Rp1.000 */}
        {orderType === ORDER_TYPES.TAKEAWAY && (
          <label className="mt-2.5 flex min-h-[48px] cursor-pointer items-center justify-between rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2">
            <span className="text-xs font-bold text-amber-950">
              Tambah biaya bungkus (+{formatRupiah(TAKEAWAY_FEE_AMOUNT)})
            </span>
            <input
              type="checkbox"
              checked={includeTakeawayFee}
              onChange={(e) => setIncludeTakeawayFee(e.target.checked)}
              className="h-5 w-5 accent-[#9A3412]"
            />
          </label>
        )}

        {/* Filter kategori */}
        <div
          role="tablist"
          aria-label="Filter kategori menu"
          className="mt-3 grid grid-cols-4 gap-1.5"
        >
          {FILTER_OPTIONS.map((option) => {
            const isSelected = selectedCategory === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedCategory(option.id)}
                className={`min-h-[48px] rounded-xl px-1.5 text-xs font-bold transition active:scale-95 ${
                  isSelected
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Pesanan Belum Bayar / Meja (Open Bills) */}
      {openBills.length > 0 && (
        <section
          aria-label="Pesanan belum bayar"
          className="rounded-2xl border border-amber-300 bg-amber-50/90 p-3.5 shadow-xs"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-amber-950">
              <Bookmark className="h-4 w-4 text-amber-700" />
              <h3 className="text-xs font-extrabold">
                Belum Bayar ({openBills.length} Meja / Pembeli)
              </h3>
            </div>
            <span className="text-[11px] text-amber-800">Ketuk untuk bayar</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {openBills.map((bill) => (
              <div
                key={bill.id}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => handleLoadOpenBill(bill)}
                  className="text-left"
                >
                  <p className="text-xs font-extrabold text-stone-900">
                    {bill.label}
                  </p>
                  <p className="text-[11px] font-bold text-[#9A3412]">
                    {formatRupiah(bill.total_amount)}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label={`Hapus catatan meja ${bill.label}`}
                  onClick={() => {
                    if (activeOpenBill?.id === bill.id) {
                      setActiveOpenBill(null);
                    }
                    deleteOpenBill(bill.id);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Strip Ringkas Stok Bahan Hari Ini (Mie, Bakso, Ceker, dll.) */}
      {activeIngredients.length > 0 && (
        <section
          aria-label="Ringkasan stok bahan"
          className="rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-xs"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-stone-700">
              <Boxes className="h-3.5 w-3.5 text-[#9A3412]" />
              <span>Stok Bahan Hari Ini</span>
            </span>
            <button
              type="button"
              onClick={() => setIsStockSheetOpen(true)}
              className="text-[11px] font-extrabold text-[#9A3412] underline"
            >
              Atur / Tambah
            </button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {activeIngredients.map((ing) => {
              const stock = Math.max(0, Number(ing.current_stock) || 0);
              const lowLimit = Number(ing.low_stock_threshold ?? 5);
              const pillClass =
                stock <= 0
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : stock <= lowLimit
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900';

              return (
                <button
                  key={ing.id}
                  type="button"
                  onClick={() => setIsStockSheetOpen(true)}
                  className={`flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition active:scale-95 ${pillClass}`}
                >
                  <span>{ing.name}:</span>
                  <span>
                    {stock <= 0 ? 'Habis' : `${stock} ${ing.unit}`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Grid Menu Besar */}
      <section aria-label="Daftar menu utama">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-800">Pilih Menu</h3>
          <span className="text-xs text-stone-500">
            Ketuk menu untuk pilih topping
          </span>
        </div>

        {filteredMenus.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/80 p-5 text-center text-xs leading-relaxed text-stone-600">
            <p className="font-extrabold text-stone-800">
              Belum ada menu tersimpan
            </p>
            <p className="mt-1">
              Pemilik dapat menambahkan daftar menu warung di tab{' '}
              <strong>Laporan → Menu</strong>.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredMenus.map((menu) => {
            const meta =
              CATEGORY_META[menu.category] ||
              CATEGORY_META[MENU_CATEGORIES.MIE_AYAM];
            const CategoryIcon = meta.Icon;
            const qtyInCart = cartQtyByMenu[menu.id] || 0;
            const avail = getMenuAvailability(menu, ingredientMap);
            const hasStock = avail.hasStockTracking;
            const stockOut = avail.isOut;
            const stockLow = avail.isLow;

            return (
              <button
                key={menu.id}
                type="button"
                onClick={() => setActiveMenu(menu)}
                className={`relative flex min-h-[112px] flex-col justify-between rounded-2xl border p-3.5 text-left shadow-xs transition active:scale-[0.97] ${meta.cardClass} ${
                  stockOut ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                  >
                    <CategoryIcon className="h-3 w-3" />
                    {meta.label}
                  </span>
                  {qtyInCart > 0 ? (
                    <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#9A3412] px-1.5 text-xs font-extrabold text-white shadow-xs">
                      {qtyInCart}
                    </span>
                  ) : hasStock ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        stockOut
                          ? 'bg-rose-600 text-white'
                          : stockLow
                            ? 'bg-amber-500 text-white'
                            : 'bg-white/90 text-stone-700'
                      }`}
                    >
                      {stockOut ? 'Habis' : `Sisa ${avail.availablePortions}`}
                    </span>
                  ) : null}
                </div>

                <div className="mt-2.5 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold leading-snug text-stone-900">
                      {menu.name}
                    </p>
                    <p
                      className={`mt-1 text-base font-extrabold ${meta.priceClass}`}
                    >
                      {formatRupiah(menu.price)}
                    </p>
                  </div>
                  {menu.image_url ? (
                    <img
                      src={menu.image_url}
                      alt={menu.name}
                      className="h-11 w-11 shrink-0 rounded-xl border border-white/70 object-cover shadow-xs"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="shrink-0 text-2xl leading-none"
                    >
                      {getMenuIcon(menu)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          </div>
        )}
      </section>

      {/* Riwayat Transaksi Hari Ini */}
      <section aria-label="Penjualan hari ini" className="pt-1">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <ReceiptText className="h-4 w-4 text-[#9A3412]" />
            <h3 className="text-sm font-bold text-stone-800">
              Penjualan Hari Ini
            </h3>
          </div>
          <span className="text-xs font-extrabold text-emerald-700">
            {formatRupiah(todayTotalSales)}
          </span>
        </div>

        {todayTransactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-4 text-center text-xs text-stone-500">
            Belum ada penjualan hari ini. Ketuk menu di atas untuk mulai
            mencatat pesanan.
          </div>
        ) : (
          <div className="space-y-2.5">
            {todayTransactions.map((tx) => {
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
                        {PAYMENT_LABELS[tx.payment_method] || tx.payment_method}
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
                    {Number(tx.takeaway_fee) > 0 && (
                      <li className="flex justify-between text-stone-500">
                        <span>Biaya bungkus</span>
                        <span>{formatRupiah(tx.takeaway_fee)}</span>
                      </li>
                    )}
                  </ul>

                  {isVoided ? (
                    <p className="mt-2 border-t border-rose-200/70 pt-1.5 text-[11px] text-rose-800">
                      Alasan batal: <strong>{tx.void_reason || '-'}</strong>
                    </p>
                  ) : (
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-stone-100 pt-2">
                      <p className="text-[11px] text-stone-500">
                        {tx.payment_method === PAYMENT_METHODS.CASH ? (
                          <>
                            Bayar {formatRupiah(tx.cash_received)} • Kembalian{' '}
                            <strong className="text-emerald-700">
                              {formatRupiah(tx.change_amount)}
                            </strong>
                          </>
                        ) : (
                          <span>Pembayaran non-tunai</span>
                        )}
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptTx(tx)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100 active:scale-95"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Struk</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTxToVoid(tx)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 active:scale-95"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Batal</span>
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Panel Keranjang Mengambang */}
      <CartFloatingBar
        totalQty={totalCartQty}
        totalAmount={totalCartAmount}
        orderType={orderType}
        onOpenPayment={() => setIsPaymentOpen(true)}
      />

      {/* Bottom Sheet Pilih Topping & Jumlah Porsi */}
      <MenuModifierSheet
        menu={activeMenu}
        toppings={activeToppings}
        ingredientMap={ingredientMap}
        onClose={() => setActiveMenu(null)}
        onAddToCart={handleAddToCart}
      />

      {/* Bottom Sheet Keranjang & Pembayaran */}
      <PaymentSheet
        isOpen={isPaymentOpen}
        cartItems={cartItems}
        orderType={orderType}
        includeTakeawayFee={includeTakeawayFee}
        activeOpenBillLabel={activeOpenBill?.label || ''}
        onChangeOrderType={setOrderType}
        onToggleTakeawayFee={() => setIncludeTakeawayFee((prev) => !prev)}
        onUpdateItemQty={handleUpdateItemQty}
        onRemoveItem={handleRemoveItem}
        onClose={() => setIsPaymentOpen(false)}
        onConfirmPayment={handleConfirmPayment}
        onSaveOpenBill={handleSaveAsOpenBill}
      />

      {/* Bottom Sheet Pembatalan Transaksi (Kasir hanya bisa batal dengan alasan) */}
      <VoidTransactionSheet
        transaction={txToVoid}
        onClose={() => setTxToVoid(null)}
        onConfirmVoid={handleConfirmVoid}
      />

      {/* Modal Pratinjau & Cetak Struk 58mm / WhatsApp */}
      <ReceiptModal
        transaction={receiptTx}
        onClose={() => setReceiptTx(null)}
      />

      {/* Sheet Atur Stok Bahan Harian */}
      <DailyStockSheet
        isOpen={isStockSheetOpen}
        ingredients={activeIngredients}
        onClose={() => setIsStockSheetOpen(false)}
        onSaved={() => triggerSync()}
      />

      {/* Modal Tombol Warung Libur / Buka Hari Ini */}
      {isHolidayModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Atur status warung libur hari ini"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[1px]"
          onClick={() => setIsHolidayModalOpen(false)}
        >
          <div
            className="w-full max-w-[360px] space-y-3 rounded-3xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-stone-900">
                  {todayHoliday.isClosed
                    ? 'Buka Warung Hari Ini?'
                    : 'Tandai Warung Libur Hari Ini?'}
                </h3>
                <p className="mt-0.5 text-xs text-stone-600">
                  {todayHoliday.isClosed
                    ? 'Hari ini sedang berstatus Libur. Anda bisa membukanya khusus hari ini.'
                    : 'Karyawan yang belum diabsen otomatis ditandai Libur, dan hari ini tidak mengurangi rata-rata omzet.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsHolidayModalOpen(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!todayHoliday.isClosed && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {['Libur rutin', 'Acara keluarga', 'Stok habis', 'Perbaikan'].map(
                    (presetReason) => (
                      <button
                        key={presetReason}
                        type="button"
                        onClick={() => setHolidayReason(presetReason)}
                        className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-bold ${
                          holidayReason === presetReason
                            ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                            : 'border-stone-200 bg-stone-50 text-stone-700'
                        }`}
                      >
                        {presetReason}
                      </button>
                    )
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Alasan libur (opsional)"
                  value={holidayReason}
                  onChange={(e) => setHolidayReason(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
                />
              </>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsHolidayModalOpen(false)}
                className="min-h-[46px] rounded-xl border border-stone-200 bg-stone-50 text-xs font-extrabold text-stone-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await setDateHolidayStatus({
                    dateKey: todayDateKey,
                    isClosed: !todayHoliday.isClosed,
                    reason: todayHoliday.isClosed
                      ? 'Buka khusus hari ini'
                      : holidayReason.trim() || 'Warung libur',
                    markEmployeesOff: !todayHoliday.isClosed,
                  });
                  setIsHolidayModalOpen(false);
                  triggerSync();
                }}
                className="min-h-[46px] rounded-xl bg-[#9A3412] text-xs font-extrabold text-white"
              >
                {todayHoliday.isClosed ? 'Buka Hari Ini' : 'Ya, Tandai Libur'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
