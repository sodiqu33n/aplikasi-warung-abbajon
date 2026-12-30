import { useEffect, useState } from 'react';
import {
  Banknote,
  Bike,
  BookmarkPlus,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  QrCode,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { ORDER_TYPES, PAYMENT_METHODS } from '../db/db';
import { TAKEAWAY_FEE_AMOUNT } from '../db/operations';
import { formatRupiah } from '../utils/format';

const QUICK_CASH_AMOUNTS = [
  { label: 'Rp 10rb', value: 10000 },
  { label: 'Rp 20rb', value: 20000 },
  { label: 'Rp 50rb', value: 50000 },
  { label: 'Rp 100rb', value: 100000 },
];

export function PaymentSheet({
  isOpen,
  cartItems,
  orderType,
  includeTakeawayFee,
  activeOpenBillLabel = '',
  onChangeOrderType,
  onToggleTakeawayFee,
  onUpdateItemQty,
  onRemoveItem,
  onClose,
  onConfirmPayment,
  onSaveOpenBill,
}) {
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS.CASH);
  const [cashInput, setCashInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showOpenBillBox, setShowOpenBillBox] = useState(false);
  const [billLabelInput, setBillLabelInput] = useState('');

  const itemsSubtotal = cartItems.reduce((sum, item) => sum + item.subtotal, 0);
  const takeawayFee =
    orderType === ORDER_TYPES.TAKEAWAY && includeTakeawayFee
      ? TAKEAWAY_FEE_AMOUNT
      : 0;
  const totalAmount = itemsSubtotal + takeawayFee;

  useEffect(() => {
    if (isOpen) {
      setPaymentMethod(PAYMENT_METHODS.CASH);
      setCashInput('');
      setErrorMsg('');
      setIsSaving(false);
      setShowOpenBillBox(false);
      setBillLabelInput(activeOpenBillLabel || '');
    }
  }, [isOpen, activeOpenBillLabel]);

  if (!isOpen) return null;

  const cashReceived = Number(String(cashInput).replace(/\D/g, '')) || 0;
  const isCash = paymentMethod === PAYMENT_METHODS.CASH;
  const changeAmount = cashReceived - totalAmount;
  const canSubmit =
    cartItems.length > 0 &&
    !isSaving &&
    (!isCash || cashReceived >= totalAmount);

  const handleCashInputChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '');
    setCashInput(digitsOnly);
    setErrorMsg('');
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setIsSaving(true);
    setErrorMsg('');
    try {
      await onConfirmPayment({
        paymentMethod,
        cashReceived: isCash ? cashReceived : totalAmount,
      });
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal menyimpan transaksi.');
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pembayaran pesanan"
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-[430px] flex-col rounded-t-3xl bg-[#FFFBF5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pegangan visual */}
        <div className="flex justify-center pt-2.5">
          <span className="h-1.5 w-11 rounded-full bg-stone-300" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-4 pb-3 pt-2">
          <div>
            <h3 className="text-lg font-extrabold text-stone-900">
              Keranjang &amp; Bayar
            </h3>
            <p className="text-xs text-stone-500">
              Cek pesanan lalu pilih cara bayar pembeli
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup layar pembayaran"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-600 transition hover:bg-stone-200 active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Konten scrollable */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {/* Daftar item keranjang */}
          <section className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Rincian Pesanan
            </h4>
            {cartItems.map((item) => (
              <div
                key={item.cartKey}
                className="rounded-2xl border border-stone-200 bg-white p-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-stone-900">
                      {item.menuName}
                    </p>
                    {item.toppings.length > 0 && (
                      <p className="mt-0.5 text-xs text-stone-600">
                        +{' '}
                        {item.toppings
                          .map((t) =>
                            t.qty > 1 ? `${t.name} ×${t.qty}` : t.name
                          )
                          .join(', ')}
                      </p>
                    )}
                    <p className="mt-1 text-xs font-bold text-[#9A3412]">
                      {formatRupiah(item.subtotal)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        item.qty <= 1
                          ? onRemoveItem(item.cartKey)
                          : onUpdateItemQty(item.cartKey, -1)
                      }
                      aria-label={`Kurangi ${item.menuName}`}
                      className="flex h-12 w-12 items-center justify-center rounded-xl border border-stone-200 bg-stone-100 text-stone-700 active:scale-95"
                    >
                      {item.qty <= 1 ? (
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      ) : (
                        <Minus className="h-4 w-4" />
                      )}
                    </button>
                    <span className="min-w-[22px] text-center text-sm font-extrabold text-stone-900">
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateItemQty(item.cartKey, 1)}
                      aria-label={`Tambah ${item.menuName}`}
                      className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-100 text-[#9A3412] active:scale-95"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Tipe Pesanan */}
          <section className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-500">
              Tipe Pesanan
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeOrderType(ORDER_TYPES.DINE_IN)}
                className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition active:scale-95 ${
                  orderType === ORDER_TYPES.DINE_IN
                    ? 'border-[#9A3412] bg-orange-50 text-[#9A3412]'
                    : 'border-stone-200 bg-stone-50 text-stone-600'
                }`}
              >
                <Utensils className="h-4 w-4" />
                <span>Makan di Tempat</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeOrderType(ORDER_TYPES.TAKEAWAY)}
                className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition active:scale-95 ${
                  orderType === ORDER_TYPES.TAKEAWAY
                    ? 'border-[#9A3412] bg-orange-50 text-[#9A3412]'
                    : 'border-stone-200 bg-stone-50 text-stone-600'
                }`}
              >
                <Package className="h-4 w-4" />
                <span>Bungkus</span>
              </button>
            </div>

            {orderType === ORDER_TYPES.TAKEAWAY && (
              <label className="mt-2.5 flex min-h-[48px] cursor-pointer items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                <span className="text-xs font-bold text-amber-950">
                  Tambah biaya bungkus (+{formatRupiah(TAKEAWAY_FEE_AMOUNT)})
                </span>
                <input
                  type="checkbox"
                  checked={includeTakeawayFee}
                  onChange={onToggleTakeawayFee}
                  className="h-5 w-5 accent-[#9A3412]"
                />
              </label>
            )}
          </section>

          {/* Total Tagihan */}
          <section className="rounded-2xl border border-orange-200 bg-orange-50/80 p-3.5">
            <div className="space-y-1 text-xs text-stone-700">
              <div className="flex justify-between">
                <span>Total Menu</span>
                <span className="font-semibold">
                  {formatRupiah(itemsSubtotal)}
                </span>
              </div>
              {takeawayFee > 0 && (
                <div className="flex justify-between">
                  <span>Biaya Bungkus</span>
                  <span className="font-semibold">
                    +{formatRupiah(takeawayFee)}
                  </span>
                </div>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-orange-200 pt-2">
              <span className="text-sm font-extrabold text-stone-900">
                Total Bayar
              </span>
              <span className="text-xl font-extrabold text-[#9A3412]">
                {formatRupiah(totalAmount)}
              </span>
            </div>
          </section>

          {/* Cara Bayar */}
          <section className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Cara Bayar
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  id: PAYMENT_METHODS.CASH,
                  label: 'Tunai',
                  Icon: Banknote,
                },
                {
                  id: PAYMENT_METHODS.QRIS,
                  label: 'QRIS',
                  Icon: QrCode,
                },
                {
                  id: PAYMENT_METHODS.OJOL,
                  label: 'Ojol',
                  Icon: Bike,
                },
              ].map(({ id, label, Icon }) => {
                const active = paymentMethod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(id);
                      setErrorMsg('');
                    }}
                    className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-xs font-extrabold transition active:scale-95 ${
                      active
                        ? 'border-[#9A3412] bg-[#9A3412] text-white shadow-sm'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Area Input Tunai & Kembalian */}
            {isCash ? (
              <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
                <div>
                  <label
                    htmlFor="cash-received-input"
                    className="block text-xs font-bold text-stone-700"
                  >
                    Uang Diterima (Rp)
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-stone-400">
                      Rp
                    </span>
                    <input
                      id="cash-received-input"
                      type="text"
                      inputMode="numeric"
                      placeholder="Masukkan uang pembeli"
                      value={
                        cashReceived > 0
                          ? new Intl.NumberFormat('id-ID').format(cashReceived)
                          : ''
                      }
                      onChange={handleCashInputChange}
                      className="min-h-[52px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-10 pr-3.5 text-lg font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
                    />
                  </div>
                </div>

                {/* Tombol Cepat Pecahan */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCashInput(String(totalAmount));
                      setErrorMsg('');
                    }}
                    className={`min-h-[48px] w-full rounded-xl border px-3 text-sm font-extrabold transition active:scale-[0.98] ${
                      cashReceived === totalAmount
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    }`}
                  >
                    Uang Pas ({formatRupiah(totalAmount)})
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    {QUICK_CASH_AMOUNTS.map(({ label, value }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          setCashInput(String(value));
                          setErrorMsg('');
                        }}
                        className={`min-h-[48px] rounded-xl border px-3 text-sm font-extrabold transition active:scale-95 ${
                          cashReceived === value
                            ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                            : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Status Kembalian Otomatis */}
                {cashReceived > 0 && (
                  <div
                    role="status"
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-3 ${
                      changeAmount >= 0
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    <span className="text-xs font-bold">
                      {changeAmount >= 0 ? 'Kembalian' : 'Uang Masih Kurang'}
                    </span>
                    <span className="text-lg font-extrabold">
                      {formatRupiah(Math.abs(changeAmount))}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 text-xs leading-relaxed text-sky-950">
                {paymentMethod === PAYMENT_METHODS.QRIS ? (
                  <p>
                    Pembayaran <strong>QRIS</strong> dicatat pas sebesar{' '}
                    <strong>{formatRupiah(totalAmount)}</strong> (uang non-tunai,
                    tidak masuk laci kasir).
                  </p>
                ) : (
                  <p>
                    Pesanan <strong>Ojol</strong> (GoFood / GrabFood /
                    ShopeeFood) dicatat pas sebesar{' '}
                    <strong>{formatRupiah(totalAmount)}</strong>.
                  </p>
                )}
              </div>
            )}
          </section>

          {errorMsg && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Tombol Simpan Transaksi & Opsi Bayar Nanti (Meja) */}
        <div className="safe-bottom space-y-2 border-t border-stone-200 bg-white px-4 pt-3">
          {showOpenBillBox && onSaveOpenBill ? (
            <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs font-extrabold text-amber-950">
                Simpan Pesanan Belum Bayar (Nama / No. Meja)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {['Meja 1', 'Meja 2', 'Meja 3', 'Meja 4'].map((presetLabel) => (
                  <button
                    key={presetLabel}
                    type="button"
                    onClick={() => setBillLabelInput(presetLabel)}
                    className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-bold ${
                      billLabelInput === presetLabel
                        ? 'border-[#9A3412] bg-[#9A3412] text-white'
                        : 'border-amber-200 bg-white text-amber-950'
                    }`}
                  >
                    {presetLabel}
                  </button>
                ))}
              </div>
              <input
                type="text"
                placeholder="Atau ketik nama pembeli (mis. Pak RT)"
                value={billLabelInput}
                onChange={(e) => setBillLabelInput(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-amber-300 bg-white px-3 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412]"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowOpenBillBox(false)}
                  className="min-h-[46px] rounded-xl border border-stone-300 bg-white text-xs font-extrabold text-stone-700"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={async () => {
                    if (isSaving) return;
                    try {
                      setIsSaving(true);
                      setErrorMsg('');
                      await onSaveOpenBill(billLabelInput || 'Meja 1');
                    } catch (err) {
                      setErrorMsg(err?.message || 'Gagal simpan meja.');
                      setIsSaving(false);
                    }
                  }}
                  className="min-h-[46px] rounded-xl bg-amber-600 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Meja'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleSubmit}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md shadow-orange-950/15 transition hover:bg-orange-900 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500 disabled:shadow-none"
              >
                <CheckCircle2 className="h-5 w-5" />
                <span>
                  {isSaving ? 'Menyimpan...' : 'Selesai & Simpan Transaksi'}
                </span>
              </button>
              {onSaveOpenBill && cartItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowOpenBillBox(true)}
                  className="flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 text-xs font-extrabold text-amber-950 transition hover:bg-amber-100 active:scale-[0.98]"
                >
                  <BookmarkPlus className="h-4 w-4" />
                  <span>Simpan Dulu (Bayar Nanti / Meja)</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
