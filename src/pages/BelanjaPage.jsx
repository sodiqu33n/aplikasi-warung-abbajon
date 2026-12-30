import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  HandCoins,
  Home,
  ShoppingBag,
  ShoppingBasket,
  Zap,
} from 'lucide-react';
import { db } from '../db/db';

const JENIS_PENGELUARAN = [
  {
    id: 'bahan',
    judul: 'Belanja Bahan',
    keterangan: 'Belanja pasar rutin harian',
    Icon: ShoppingBag,
    colorClass: 'bg-amber-100 text-amber-900',
  },
  {
    id: 'operasional',
    judul: 'Biaya Harian Warung',
    keterangan: 'Listrik, air, dan upah harian',
    Icon: Zap,
    colorClass: 'bg-sky-100 text-sky-900',
  },
  {
    id: 'prive',
    judul: 'Ambil Pribadi',
    keterangan: 'Uang warung untuk keperluan rumah tangga',
    Icon: Home,
    colorClass: 'bg-rose-100 text-rose-900',
  },
  {
    id: 'kasbon',
    judul: 'Kasbon',
    keterangan: 'Catatan utang pelanggan atau karyawan',
    Icon: HandCoins,
    colorClass: 'bg-violet-100 text-violet-900',
  },
];

export function BelanjaPage() {
  const [selectedTemplate, setSelectedTemplate] = useState(null);

  const templates = useLiveQuery(
    () => db.expense_templates.orderBy('sort_order').toArray(),
    [],
    []
  );

  const activeTemplates = templates.filter((item) => item.is_active !== false);

  return (
    <div className="space-y-4">
      {/* Header Belanja Pasar */}
      <section className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-stone-900">
              Belanja Pasar
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
              Tombol cepat belanjaan rutin agar tidak perlu mengetik nama barang
              satu per satu.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-[#9A3412]">
            {activeTemplates.length} Barang
          </span>
        </div>
      </section>

      {selectedTemplate && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs font-medium text-orange-950"
        >
          <Check className="h-4 w-4 shrink-0 text-[#9A3412]" />
          <span>
            Barang <strong>{selectedTemplate.name}</strong> terpilih — isian
            harga &amp; pilih bayar dari Uang Laci / Transfer hadir di Tahap 2.
          </span>
        </div>
      )}

      {/* 8 Template Belanja Pasar */}
      <section aria-label="Template belanja pasar rutin">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-800">
            Tombol Cepat Belanja Rutin
          </h3>
          <span className="text-xs text-stone-500">Siap ketuk</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {activeTemplates.map((item) => {
            const isSelected = selectedTemplate?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedTemplate(item)}
                className={`flex min-h-[56px] items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left transition active:scale-[0.98] ${
                  isSelected
                    ? 'border-[#9A3412] bg-orange-50 text-[#9A3412] shadow-xs'
                    : 'border-stone-200 bg-white text-stone-800 shadow-xs hover:border-orange-300 hover:bg-orange-50/40'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    isSelected
                      ? 'bg-[#9A3412] text-white'
                      : 'bg-orange-100 text-[#9A3412]'
                  }`}
                >
                  <ShoppingBasket className="h-4 w-4" />
                </span>
                <span className="text-sm font-bold leading-tight">
                  {item.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Jenis Pengeluaran Warung */}
      <section aria-label="Jenis pengeluaran warung" className="pt-1">
        <h3 className="mb-2.5 text-sm font-bold text-stone-800">
          Kelompok Catatan Uang Keluar
        </h3>
        <div className="space-y-2">
          {JENIS_PENGELUARAN.map(({ id, judul, keterangan, Icon, colorClass }) => (
            <div
              key={id}
              className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-3 shadow-xs"
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${colorClass}`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-stone-900">{judul}</p>
                <p className="text-xs text-stone-600">{keterangan}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
