import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, CheckCircle2, MessageCircle, Wallet } from 'lucide-react';
import { db } from '../db/db';
import { getTodaySummary } from '../db/operations';
import { formatRupiah } from '../utils/format';

export function TutupPage() {
  const closingCount = useLiveQuery(() => db.daily_closings.count(), [], 0);
  const summary = useLiveQuery(() => getTodaySummary(), [], {
    cashSales: 0,
    laciExpenses: 0,
  });

  const expectedWithoutOpening = summary.cashSales - summary.laciExpenses;

  return (
    <div className="space-y-4">
      {/* Header Tutup Warung */}
      <section className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-stone-900">
              Tutup Warung
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
              Cocokkan uang tunai di laci setiap selesai jualan supaya hitungan
              harian selalu klop.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-700">
            {closingCount} Hari Tercatat
          </span>
        </div>
      </section>

      {/* Ringkasan Uang di Laci Hari Ini */}
      <section
        aria-label="Hitungan uang di laci"
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-[#9A3412]" />
          <h3 className="text-sm font-bold text-stone-900">
            Perkiraan Uang di Laci Hari Ini
          </h3>
        </div>

        <div className="mt-3 space-y-2.5 text-sm">
          <div className="flex items-center justify-between text-stone-600">
            <span>Modal Awal Laci</span>
            <span className="font-semibold text-stone-900">
              {formatRupiah(0)}
            </span>
          </div>
          <div className="flex items-center justify-between text-stone-600">
            <span>Uang Masuk Tunai</span>
            <span className="font-semibold text-emerald-700">
              +{formatRupiah(summary.cashSales)}
            </span>
          </div>
          <div className="flex items-center justify-between text-stone-600">
            <span>Belanja dari Laci</span>
            <span className="font-semibold text-rose-700">
              -{formatRupiah(summary.laciExpenses)}
            </span>
          </div>
          <div className="border-t border-dashed border-stone-200 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-stone-900">
                Uang Seharusnya di Laci
              </span>
              <span className="text-lg font-extrabold text-[#9A3412]">
                {formatRupiah(expectedWithoutOpening)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Pratinjau Fitur Tahap 3 */}
      <section className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
        <h3 className="text-sm font-bold text-amber-950">
          Siap untuk Tahap 3: Hitung Laci &amp; Kirim WhatsApp
        </h3>
        <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-amber-950/90">
          <li className="flex items-start gap-2">
            <Banknote className="mt-0.5 h-4 w-4 shrink-0 text-[#9A3412]" />
            <span>
              Masukkan modal awal &amp; jumlah uang fisik di laci saat warung
              tutup.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              Otomatis cek apakah uang di laci <strong>Klop</strong>,{' '}
              <strong>Lebih</strong>, atau <strong>Kurang</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              Satu tombol untuk kirim ringkasan tutup warung langsung ke
              WhatsApp Pemilik.
            </span>
          </li>
        </ul>
      </section>
    </div>
  );
}
