import { useEffect, useRef, useState } from 'react';
import { Boxes, Check, Infinity as InfinityIcon, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { setMenuDailyStock } from '../db/operations';

export function DailyStockSheet({ isOpen, menus, onClose, onSaved }) {
  const { isOwner } = useAuth();
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const init = {};
      for (const m of menus) {
        init[m.id] =
          typeof m.daily_stock === 'number' ? String(m.daily_stock) : '';
      }
      setDrafts(init);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, menus]);

  if (!isOpen) return null;

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      for (const m of menus) {
        const val = drafts[m.id];
        await setMenuDailyStock({
          menuId: m.id,
          dailyStock: val === '' ? null : Number(val),
          markPending: isOwner,
        });
      }
      if (isOwner) onSaved?.();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atur stok porsi harian"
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
                Stok Porsi Hari Ini
              </h3>
              <p className="text-[11px] text-stone-500">
                Kosongkan jika tanpa batas. Otomatis berkurang tiap terjual.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup stok harian"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
          {menus.map((menu) => {
            const val = drafts[menu.id] ?? '';
            return (
              <div
                key={menu.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-stone-900">
                    {menu.name}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {val === '' ? 'Tanpa batas' : `Sisa ${val} porsi`}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="∞"
                    aria-label={`Stok ${menu.name}`}
                    value={val}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [menu.id]: e.target.value.replace(/\D/g, ''),
                      }))
                    }
                    className="min-h-[46px] w-16 rounded-xl border border-stone-300 bg-stone-50 px-2 text-center text-sm font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
                  />
                  <button
                    type="button"
                    title="Tanpa batas"
                    aria-label={`Tanpa batas untuk ${menu.name}`}
                    onClick={() =>
                      setDrafts((prev) => ({ ...prev, [menu.id]: '' }))
                    }
                    className={`flex h-[46px] w-[46px] items-center justify-center rounded-xl border ${
                      val === ''
                        ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                        : 'border-stone-200 bg-stone-50 text-stone-500'
                    }`}
                  >
                    <InfinityIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="safe-bottom border-t border-stone-200 bg-white px-4 pt-3">
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAll}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
          >
            <Check className="h-5 w-5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Stok Hari Ini'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
