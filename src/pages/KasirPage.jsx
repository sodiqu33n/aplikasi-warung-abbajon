import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Coffee, Plus, Soup, Utensils } from 'lucide-react';
import { db, MENU_CATEGORIES } from '../db/db';
import { formatRupiah } from '../utils/format';

const CATEGORY_META = {
  [MENU_CATEGORIES.MIE_AYAM]: {
    label: 'Mie Ayam',
    cardClass: 'border-amber-300 bg-amber-50/90 hover:bg-amber-100/80',
    badgeClass: 'bg-amber-200/80 text-amber-950',
    priceClass: 'text-amber-950',
    Icon: Utensils,
  },
  [MENU_CATEGORIES.BAKSO]: {
    label: 'Bakso',
    cardClass: 'border-orange-300 bg-orange-50/90 hover:bg-orange-100/80',
    badgeClass: 'bg-orange-200/80 text-orange-950',
    priceClass: 'text-[#9A3412]',
    Icon: Soup,
  },
  [MENU_CATEGORIES.MINUMAN]: {
    label: 'Minuman',
    cardClass: 'border-emerald-300 bg-emerald-50/90 hover:bg-emerald-100/80',
    badgeClass: 'bg-emerald-200/80 text-emerald-950',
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

export function KasirPage() {
  const [selectedCategory, setSelectedCategory] = useState('semua');
  const [selectedHint, setSelectedHint] = useState('');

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

  const activeMenus = menus.filter((item) => item.is_active !== false);
  const filteredMenus =
    selectedCategory === 'semua'
      ? activeMenus
      : activeMenus.filter((item) => item.category === selectedCategory);
  const activeToppings = toppings.filter((item) => item.is_active !== false);

  return (
    <div className="space-y-4">
      {/* Header halaman Kasir */}
      <section className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-stone-900">
              Kasir Kilat
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
              Daftar menu dan topping sudah tersimpan di HP ini, siap dipakai
              lancar walau sinyal hilang.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-[#9A3412]">
            {activeMenus.length} Menu
          </span>
        </div>

        {/* Filter kategori ramah jari */}
        <div
          role="tablist"
          aria-label="Filter kategori menu"
          className="mt-3.5 grid grid-cols-4 gap-1.5"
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
                className={`min-h-[48px] rounded-xl px-2 text-xs font-bold transition active:scale-95 ${
                  isSelected
                    ? 'bg-[#9A3412] text-white shadow-xs'
                    : 'border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Info pilihan menu untuk pratinjau Tahap 1 */}
      {selectedHint && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs font-medium text-orange-950"
        >
          <Check className="h-4 w-4 shrink-0 text-[#9A3412]" />
          <span>{selectedHint}</span>
        </div>
      )}

      {/* Grid Menu Besar */}
      <section aria-label="Daftar menu utama">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-800">Menu Utama</h3>
          <span className="text-xs text-stone-500">
            Menampilkan {filteredMenus.length} menu
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {filteredMenus.map((menu) => {
            const meta =
              CATEGORY_META[menu.category] ||
              CATEGORY_META[MENU_CATEGORIES.MIE_AYAM];
            const CategoryIcon = meta.Icon;

            return (
              <button
                key={menu.id}
                type="button"
                onClick={() =>
                  setSelectedHint(
                    `${menu.name} (${formatRupiah(menu.price)}) siap — keranjang & hitung kembalian masuk di Tahap 2.`
                  )
                }
                className={`flex min-h-[108px] flex-col justify-between rounded-2xl border p-3.5 text-left shadow-xs transition active:scale-[0.98] ${meta.cardClass}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                  >
                    <CategoryIcon className="h-3 w-3" />
                    {meta.label}
                  </span>
                </div>

                <div className="mt-2.5">
                  <p className="text-sm font-extrabold leading-snug text-stone-900">
                    {menu.name}
                  </p>
                  <p className={`mt-1 text-base font-extrabold ${meta.priceClass}`}>
                    {formatRupiah(menu.price)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Daftar Topping Tambahan */}
      <section aria-label="Daftar topping tambahan" className="pt-1">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-800">
            Topping Tambahan
          </h3>
          <span className="text-xs text-stone-500">
            {activeToppings.length} pilihan
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {activeToppings.map((topping) => (
            <button
              key={topping.id}
              type="button"
              onClick={() =>
                setSelectedHint(
                  `Topping ${topping.name} (+${formatRupiah(topping.price)}) siap dipakai saat catat pesanan di Tahap 2.`
                )
              }
              className="flex min-h-[56px] items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-left shadow-xs transition hover:border-orange-300 hover:bg-orange-50/50 active:scale-[0.98]"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-stone-900">
                  {topping.name}
                </p>
                <p className="text-xs font-semibold text-[#9A3412]">
                  +{formatRupiah(topping.price)}
                </p>
              </div>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[#9A3412]">
                <Plus className="h-4 w-4" />
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
