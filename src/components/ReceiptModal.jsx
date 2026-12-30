import { MessageCircle, Printer, X } from 'lucide-react';
import { ORDER_TYPES, PAYMENT_METHODS } from '../db/db';
import { formatJam, formatRupiah, formatTanggalHariIni } from '../utils/format';
import {
  buildWhatsAppCustomerReceipt,
  buildWhatsAppUrl,
} from '../utils/whatsapp';

const PAYMENT_LABELS = {
  [PAYMENT_METHODS.CASH]: 'Tunai',
  [PAYMENT_METHODS.QRIS]: 'QRIS',
  [PAYMENT_METHODS.OJOL]: 'Ojol',
};

export function ReceiptModal({ transaction, onClose }) {
  if (!transaction) return null;

  const waText = buildWhatsAppCustomerReceipt(transaction);
  const waUrl = buildWhatsAppUrl(waText);
  const txDate = new Date(transaction.created_at || Date.now());

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Struk transaksi"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-[1px] print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] overflow-hidden rounded-3xl bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header dialog (disembunyikan saat cetak) */}
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3 print:hidden">
          <h3 className="text-sm font-extrabold text-stone-900">
            Struk Pembelian
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Area Struk Thermal 58mm */}
        <div
          id="printable-receipt"
          className="bg-[#FFFDF9] px-5 py-4 font-mono text-xs text-stone-900 print:bg-white print:px-1 print:py-1 print:text-[11px]"
        >
          <div className="text-center">
            <p className="text-sm font-extrabold tracking-wide">
              WARUNG ABBAJON
            </p>
            <p className="text-[11px] text-stone-600">Mie Ayam &amp; Bakso</p>
            <p className="mt-1 text-[10px] text-stone-500">
              {formatTanggalHariIni(txDate)} • {formatJam(transaction.created_at)}
            </p>
          </div>

          <div className="my-2.5 border-t border-dashed border-stone-400" />

          <div className="flex justify-between text-[11px]">
            <span>
              {transaction.order_type === ORDER_TYPES.TAKEAWAY
                ? 'Bungkus'
                : 'Makan di Tempat'}
            </span>
            <span className="font-bold">
              {PAYMENT_LABELS[transaction.payment_method] ||
                transaction.payment_method}
            </span>
          </div>

          <div className="my-2 border-t border-dashed border-stone-300" />

          <div className="space-y-1.5">
            {(transaction.items || []).map((item) => (
              <div key={item.id}>
                <div className="flex justify-between gap-2">
                  <span className="font-bold">
                    {item.qty}× {item.menu_name}
                  </span>
                  <span className="shrink-0 font-bold">
                    {formatRupiah(item.subtotal)}
                  </span>
                </div>
                {item.toppings?.length > 0 && (
                  <p className="pl-3 text-[10px] text-stone-600">
                    +{' '}
                    {item.toppings
                      .map((t) => (t.qty > 1 ? `${t.name} ×${t.qty}` : t.name))
                      .join(', ')}
                  </p>
                )}
              </div>
            ))}
            {Number(transaction.takeaway_fee) > 0 && (
              <div className="flex justify-between text-[11px] text-stone-700">
                <span>Biaya Bungkus</span>
                <span>{formatRupiah(transaction.takeaway_fee)}</span>
              </div>
            )}
          </div>

          <div className="my-2.5 border-t border-dashed border-stone-400" />

          <div className="space-y-1">
            <div className="flex justify-between text-sm font-extrabold">
              <span>TOTAL</span>
              <span>{formatRupiah(transaction.total_amount)}</span>
            </div>
            {transaction.payment_method === PAYMENT_METHODS.CASH && (
              <>
                <div className="flex justify-between text-[11px]">
                  <span>Bayar Tunai</span>
                  <span>{formatRupiah(transaction.cash_received)}</span>
                </div>
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Kembalian</span>
                  <span>{formatRupiah(transaction.change_amount)}</span>
                </div>
              </>
            )}
          </div>

          <div className="my-2.5 border-t border-dashed border-stone-400" />
          <p className="text-center text-[10px] text-stone-600">
            Terima kasih sudah mampir!
          </p>
        </div>

        {/* Tombol Cetak & WhatsApp (disembunyikan saat cetak) */}
        <div className="grid grid-cols-2 gap-2 border-t border-stone-200 bg-white p-3.5 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-3 text-xs font-extrabold text-white transition hover:bg-stone-800 active:scale-95"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak (58mm)</span>
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-extrabold text-white transition hover:bg-emerald-700 active:scale-95"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Kirim WA</span>
          </a>
        </div>
      </div>
    </div>
  );
}
