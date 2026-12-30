import { useEffect, useRef, useState } from 'react';
import { Boxes, Check, Plus, X } from 'lucide-react';
import { setIngredientStock } from '../db/operations';

export function DailyStockSheet({ isOpen, ingredients = [], onClose, onSaved }) {
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const init = {};
      for (const ing of ingredients) {
        init[ing.id] = String(Math.max(0, Number(ing.current_stock) || 0));
      }
      setDrafts(init);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, ingredients]);

  if (!isOpen) return null;

  const adjustDraft = (ingredientId, delta) => {
    setDrafts((prev) => {
      const current = Number(String(prev[ingredientId] ?? '0').replace(/\D/g, '')) || 0;
      return {
        ...prev,
        [ingredientId]: String(Math.max(0, current + delta)),
      };
    });
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      for (const ing of ingredients) {
        const nextVal =
          Number(String(drafts[ing.id] ?? '0').replace(/\D/g, '')) || 0;
        if (nextVal !== (Number(ing.current_stock) || 0)) {
          await setIngredientStock({
            ingredientId: ing.id,
            currentStock: nextVal,
          });
        }
      }
      onSaved?.();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atur stok bahan harian"
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[430px] flex-col rounded-t-3xl bg-[#FFFBF5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5">
          <span className="h-1.5 w-11 rounded-full bg-stone-300" />
        </div>

        <div className="flex items-start justify-between gap-2 border-b border-stone-200 px-4 pb-3 pt-2">
          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-[#9A3412]">
              <Boxes className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-stone-900">
                Stok Bahan Hari Ini
              </h3>
              <p className="text-[11px] text-stone-500">
                Otomatis berkurang tiap menu terjual &amp; lanjut ke besok pagi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup stok bahan"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
          {ingredients.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-5 text-center text-xs leading-relaxed text-stone-600">
              <p className="font-extrabold text-stone-800">
                Belum ada bahan stok yang diatur
              </p>
              <p className="mt-1.5">
                Pemilik dapat menambahkan bahan seperti <strong>Mie</strong>,{' '}
                <strong>Bakso Kecil</strong>, atau <strong>Ceker</strong> di tab{' '}
                <strong>Laporan → Menu → Bahan</strong>, lalu hubungkan ke menu
                terkait.
              </p>
            </div>
          ) : (
            ingredients.map((ing) => {
              const rawVal = drafts[ing.id] ?? '0';
              const numVal = Number(String(rawVal).replace(/\D/g, '')) || 0;
              const lowLimit = Number(ing.low_stock_threshold ?? 5);
              const isOut = numVal <= 0;
              const isLow = numVal > 0 && numVal <= lowLimit;

              return (
                <div
                  key={ing.id}
                  className={`space-y-2.5 rounded-2xl border p-3.5 ${
                    isOut
                      ? 'border-rose-200 bg-rose-50/50'
                      : isLow
                        ? 'border-amber-200 bg-amber-50/50'
                        : 'border-stone-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-stone-900">
                        {ing.name}
                      </p>
                      <p className="text-[11px] font-bold">
                        {isOut ? (
                          <span className="text-rose-700">
                            Habis (0 {ing.unit})
                          </span>
                        ) : isLow ? (
                          <span className="text-amber-800">
                            Menipis — {numVal} {ing.unit}
                          </span>
                        ) : (
                          <span className="text-emerald-700">
                            Tersedia {numVal} {ing.unit}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Stok ${ing.name}`}
                        value={rawVal}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [ing.id]: e.target.value.replace(/\D/g, ''),
                          }))
                        }
                        className="min-h-[46px] w-20 rounded-xl border border-stone-300 bg-white px-2 text-center text-base font-extrabold text-stone-900 outline-none focus:border-[#9A3412]"
                      />
                      <span className="text-xs font-bold text-stone-500">
                        {ing.unit}
                      </span>
                    </div>
                  </div>

                  {/* Tombol cepat tambah stok (mis. siang hari tambah bahan dari pasar) */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {[5, 10, 20, 30].map((addQty) => (
                      <button
                        key={addQty}
                        type="button"
                        onClick={() => adjustDraft(ing.id, addQty)}
                        className="flex min-h-[38px] items-center justify-center gap-0.5 rounded-xl border border-orange-200 bg-orange-50 text-xs font-extrabold text-[#9A3412] active:scale-95"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{addQty}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {ingredients.length > 0 && (
          <div className="safe-bottom border-t border-stone-200 bg-white px-4 pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveAll}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
            >
              <Check className="h-5 w-5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Stok Bahan'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
