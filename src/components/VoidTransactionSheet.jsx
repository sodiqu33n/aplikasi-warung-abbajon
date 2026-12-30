import { useEffect, useState } from 'react';
import { AlertTriangle, Ban, X } from 'lucide-react';
import { formatJam, formatRupiah } from '../utils/format';

const QUICK_VOID_REASONS = [
  'Salah pencet menu',
  'Pembeli batal pesan',
  'Salah pilih cara bayar',
  'Transaksi tercatat dobel',
];

export function VoidTransactionSheet({ transaction, onClose, onConfirmVoid }) {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setReason('');
    setIsSubmitting(false);
    setErrorMsg('');
  }, [transaction?.id]);

  if (!transaction) return null;

  const canSubmit = reason.trim().length > 0 && !isSubmitting;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    try {
      setIsSubmitting(true);
      setErrorMsg('');
      await onConfirmVoid({
        transactionId: transaction.id,
        reason: reason.trim(),
      });
      onClose();
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal membatalkan transaksi.');
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Batalkan transaksi"
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[430px] flex-col rounded-t-3xl bg-[#FFFBF5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pegangan visual */}
        <div className="flex justify-center pt-2.5">
          <span className="h-1.5 w-11 rounded-full bg-stone-300" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-stone-200 px-4 pb-3 pt-2">
          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-stone-900">
                Batalkan Transaksi
              </h3>
              <p className="text-xs text-stone-500">
                Jam {formatJam(transaction.created_at)} •{' '}
                {formatRupiah(transaction.total_amount)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form pembatalan"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-950">
              Data transaksi <strong>tidak dihapus</strong> demi keamanan
              catatan warung. Transaksi hanya ditandai <strong>Batal</strong>{' '}
              dan tidak lagi dihitung dalam omzet maupun uang laci hari ini.
            </div>

            {/* Ringkasan item yang dibatalkan */}
            <div className="rounded-xl border border-stone-200 bg-white p-3 text-xs">
              <p className="font-bold text-stone-700">Pesanan:</p>
              <ul className="mt-1 space-y-1 text-stone-600">
                {transaction.items?.map((item) => (
                  <li key={item.id} className="flex justify-between gap-2">
                    <span>
                      {item.qty}× {item.menu_name}
                      {item.toppings?.length > 0 &&
                        ` (+ ${item.toppings.map((t) => t.name).join(', ')})`}
                    </span>
                    <span className="font-semibold text-stone-800">
                      {formatRupiah(item.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Pilihan alasan cepat */}
            <div>
              <p className="text-xs font-bold text-stone-700">
                Pilih Alasan Cepat
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {QUICK_VOID_REASONS.map((quickReason) => {
                  const selected = reason === quickReason;
                  return (
                    <button
                      key={quickReason}
                      type="button"
                      onClick={() => {
                        setReason(quickReason);
                        setErrorMsg('');
                      }}
                      className={`min-h-[48px] rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                        selected
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-rose-300'
                      }`}
                    >
                      {quickReason}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Input alasan pembatalan (wajib) */}
            <div>
              <label
                htmlFor="void-reason-input"
                className="block text-xs font-bold text-stone-700"
              >
                Alasan Pembatalan <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="void-reason-input"
                rows={3}
                placeholder="Tulis alasan pembatalan transaksi ini..."
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setErrorMsg('');
                }}
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white p-3 text-sm text-stone-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
              />
            </div>

            {errorMsg && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="safe-bottom border-t border-stone-200 bg-white px-4 pt-3">
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 text-sm font-extrabold text-white shadow-md transition hover:bg-rose-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500 disabled:shadow-none"
            >
              <Ban className="h-5 w-5" />
              <span>
                {isSubmitting
                  ? 'Membatalkan...'
                  : 'Ya, Batalkan Transaksi'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
