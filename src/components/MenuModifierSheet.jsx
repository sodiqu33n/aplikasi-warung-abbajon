import { useEffect, useState } from 'react';
import { AlertTriangle, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import {
  getMenuAvailability,
  getToppingAvailability,
  parseRecipeJson,
} from '../db/operations';
import { formatRupiah } from '../utils/format';

export function MenuModifierSheet({
  menu,
  toppings,
  ingredientMap = {},
  onClose,
  onAddToCart,
}) {
  const [qty, setQty] = useState(1);
  const [toppingQuantities, setToppingQuantities] = useState({});

  useEffect(() => {
    setQty(1);
    setToppingQuantities({});
  }, [menu?.id]);

  if (!menu) return null;

  const updateToppingQty = (toppingId, delta) => {
    setToppingQuantities((prev) => {
      const nextValue = Math.max(0, (prev[toppingId] || 0) + delta);
      if (nextValue === 0) {
        const clone = { ...prev };
        delete clone[toppingId];
        return clone;
      }
      return { ...prev, [toppingId]: nextValue };
    });
  };

  const selectedToppings = toppings
    .filter((t) => (toppingQuantities[t.id] || 0) > 0)
    .map((t) => ({
      id: t.id,
      name: t.name,
      price: Number(t.price) || 0,
      qty: toppingQuantities[t.id],
    }));

  const toppingUnitCost = selectedToppings.reduce(
    (sum, t) => sum + t.price * t.qty,
    0
  );
  const unitPrice = (Number(menu.price) || 0) + toppingUnitCost;
  const subtotal = unitPrice * qty;

  // Hitung peringatan stok bahan (Opsi A: tampilkan peringatan ramah, tetap boleh dijual)
  const stockWarnings = [];
  const neededByIngredient = new Map();

  for (const entry of parseRecipeJson(menu.recipe_json)) {
    neededByIngredient.set(
      entry.ingredient_id,
      (neededByIngredient.get(entry.ingredient_id) || 0) + entry.qty * qty
    );
  }
  for (const t of selectedToppings) {
    const tObj = toppings.find((item) => item.id === t.id);
    for (const entry of parseRecipeJson(tObj?.recipe_json)) {
      neededByIngredient.set(
        entry.ingredient_id,
        (neededByIngredient.get(entry.ingredient_id) || 0) +
          entry.qty * t.qty * qty
      );
    }
  }
  for (const [ingId, needed] of neededByIngredient.entries()) {
    const ing = ingredientMap[ingId];
    if (!ing || ing.is_active === false) continue;
    const stock = Math.max(0, Number(ing.current_stock) || 0);
    if (stock === 0) {
      stockWarnings.push(`Stok ${ing.name} sedang Habis (0 ${ing.unit})`);
    } else if (needed > stock) {
      stockWarnings.push(
        `Stok ${ing.name} tinggal ${stock} ${ing.unit} (pesanan butuh ${needed} ${ing.unit})`
      );
    }
  }
  const menuAvail = getMenuAvailability(menu, ingredientMap);
  if (
    stockWarnings.length === 0 &&
    menuAvail.mode === 'legacy' &&
    menuAvail.availablePortions !== null &&
    qty > menuAvail.availablePortions
  ) {
    stockWarnings.push(
      `Stok ${menu.name} tinggal ${menuAvail.availablePortions} porsi`
    );
  }

  const handleConfirm = () => {
    onAddToCart({
      menuId: menu.id,
      menuName: menu.name,
      basePrice: Number(menu.price) || 0,
      toppings: selectedToppings,
      unitPrice,
      qty,
      subtotal,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Atur pesanan ${menu.name}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/55 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[430px] flex-col rounded-t-3xl bg-[#FFFBF5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pegangan visual sheet */}
        <div className="flex justify-center pt-2.5">
          <span className="h-1.5 w-11 rounded-full bg-stone-300" />
        </div>

        {/* Header sheet */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-4 pb-3 pt-2">
          <div>
            <h3 className="text-lg font-extrabold text-stone-900">
              {menu.name}
            </h3>
            <p className="text-sm font-bold text-[#9A3412]">
              {formatRupiah(menu.price)} / porsi
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pilihan menu"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600 transition hover:bg-stone-200 active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Isi scrollable */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {stockWarnings.length > 0 && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-extrabold">Peringatan Stok Bahan</p>
                <p className="mt-0.5">
                  {stockWarnings.join(' • ')}. Tetap bisa dijual jika stok fisik
                  di dapur masih ada.
                </p>
              </div>
            </div>
          )}

          {/* Jumlah Porsi */}
          <div className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
            <div>
              <p className="text-sm font-extrabold text-stone-900">
                Jumlah Porsi
              </p>
              <p className="text-xs text-stone-500">
                Atur banyak porsi pesanan ini
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                disabled={qty <= 1}
                aria-label="Kurangi jumlah porsi"
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-stone-200 bg-stone-100 text-stone-800 transition hover:bg-stone-200 active:scale-95 disabled:opacity-40"
              >
                <Minus className="h-5 w-5" />
              </button>
              <span
                data-testid="modifier-qty"
                className="min-w-[28px] text-center text-lg font-extrabold text-stone-900"
              >
                {qty}
              </span>
              <button
                type="button"
                onClick={() => setQty((prev) => prev + 1)}
                aria-label="Tambah jumlah porsi"
                className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#9A3412] text-white transition hover:bg-orange-900 active:scale-95"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Daftar Topping Tambahan (hanya tampil jika ada topping aktif) */}
          {toppings.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-extrabold text-stone-900">
                  Topping Tambahan
                </p>
                <span className="text-xs text-stone-500">
                  Opsional (per porsi)
                </span>
              </div>

              <div className="space-y-2.5">
                {toppings.map((topping) => {
                  const currentQty = toppingQuantities[topping.id] || 0;
                  const isSelected = currentQty > 0;
                  const toppingAvail = getToppingAvailability(
                    topping,
                    ingredientMap
                  );

                  return (
                    <div
                      key={topping.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-3 transition ${
                        isSelected
                          ? 'border-orange-300 bg-orange-50/80'
                          : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-stone-900">
                            {topping.name}
                          </p>
                          {toppingAvail.hasStockTracking && (
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                toppingAvail.isOut
                                  ? 'bg-rose-100 text-rose-700'
                                  : toppingAvail.isLow
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-stone-100 text-stone-600'
                              }`}
                            >
                              {toppingAvail.isOut
                                ? 'Habis'
                                : `Sisa ${toppingAvail.availableQty}`}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-[#9A3412]">
                          +{formatRupiah(topping.price)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateToppingQty(topping.id, -1)}
                          disabled={currentQty === 0}
                          aria-label={`Kurangi topping ${topping.name}`}
                          className="flex h-12 w-12 items-center justify-center rounded-xl border border-stone-200 bg-stone-100 text-stone-800 transition hover:bg-stone-200 active:scale-95 disabled:opacity-35"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-[22px] text-center text-sm font-extrabold text-stone-900">
                          {currentQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateToppingQty(topping.id, 1)}
                          aria-label={`Tambah topping ${topping.name}`}
                          className={`flex h-12 w-12 items-center justify-center rounded-xl transition active:scale-95 ${
                            isSelected
                              ? 'bg-[#9A3412] text-white'
                              : 'bg-orange-100 text-[#9A3412] hover:bg-orange-200'
                          }`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Tombol Tambah ke Pesanan */}
        <div className="safe-bottom border-t border-stone-200 bg-white px-4 pt-3">
          {selectedToppings.length > 0 && (
            <p className="mb-2 truncate text-xs text-stone-600">
              {qty}× {menu.name} +{' '}
              {selectedToppings
                .map((t) => (t.qty > 1 ? `${t.name} (${t.qty})` : t.name))
                .join(', ')}
            </p>
          )}
          <button
            type="button"
            onClick={handleConfirm}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md shadow-orange-950/15 transition hover:bg-orange-900 active:scale-[0.98]"
          >
            <ShoppingBag className="h-5 w-5" />
            <span>Tambah ke Pesanan • {formatRupiah(subtotal)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
