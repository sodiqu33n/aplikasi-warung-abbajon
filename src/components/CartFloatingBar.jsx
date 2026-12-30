import { ArrowRight, ShoppingBag } from 'lucide-react';
import { ORDER_TYPES } from '../db/db';
import { formatRupiah } from '../utils/format';

export function CartFloatingBar({
  totalQty,
  totalAmount,
  orderType,
  onOpenPayment,
}) {
  if (totalQty <= 0) return null;

  const orderLabel =
    orderType === ORDER_TYPES.TAKEAWAY ? 'Bungkus' : 'Makan di Tempat';

  return (
    <div className="pointer-events-none fixed bottom-[76px] left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 px-3">
      <button
        type="button"
        onClick={onOpenPayment}
        className="pointer-events-auto flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl bg-[#9A3412] px-4 py-3 text-white shadow-xl shadow-orange-950/30 ring-2 ring-orange-200/60 transition hover:bg-orange-900 active:scale-[0.98]"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <ShoppingBag className="h-5 w-5" />
          </span>
          <div className="text-left">
            <p className="text-xs font-semibold text-orange-100">
              {totalQty} porsi • {orderLabel}
            </p>
            <p className="text-base font-extrabold leading-tight text-white">
              {formatRupiah(totalAmount)}
            </p>
          </div>
        </div>

        <span className="flex shrink-0 items-center gap-1 rounded-xl bg-[#FFFBF5] px-3.5 py-2 text-xs font-extrabold text-[#9A3412] shadow-xs">
          <span>Bayar</span>
          <ArrowRight className="h-4 w-4" />
        </span>
      </button>
    </div>
  );
}
