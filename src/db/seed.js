import {
  db,
  createOperationalRecord,
  MENU_CATEGORIES,
  EXPENSE_CATEGORIES,
} from './db';

/**
 * 6 Menu sampel awal sesuai spesifikasi Tahap 1.
 */
export const SAMPLE_MENUS = Object.freeze([
  { name: 'Mie Ayam Ori', category: MENU_CATEGORIES.MIE_AYAM, price: 12000, icon: '🍜', image_url: '', is_active: true, sort_order: 1 },
  { name: 'Mie Ayam Bakso', category: MENU_CATEGORIES.MIE_AYAM, price: 16000, icon: '🍜', image_url: '', is_active: true, sort_order: 2 },
  { name: 'Bakso Biasa', category: MENU_CATEGORIES.BAKSO, price: 14000, icon: '🍲', image_url: '', is_active: true, sort_order: 3 },
  { name: 'Bakso Urat', category: MENU_CATEGORIES.BAKSO, price: 18000, icon: '🍲', image_url: '', is_active: true, sort_order: 4 },
  { name: 'Es Teh', category: MENU_CATEGORIES.MINUMAN, price: 4000, icon: '🧋', image_url: '', is_active: true, sort_order: 5 },
  { name: 'Es Jeruk', category: MENU_CATEGORIES.MINUMAN, price: 5000, icon: '🍊', image_url: '', is_active: true, sort_order: 6 },
]);

/**
 * 4 Topping sampel awal sesuai spesifikasi Tahap 1.
 */
export const SAMPLE_TOPPINGS = Object.freeze([
  { name: 'Ceker', price: 3000, is_active: true, sort_order: 1 },
  { name: 'Bakso Kecil', price: 3000, is_active: true, sort_order: 2 },
  { name: 'Pangsit Goreng', price: 2000, is_active: true, sort_order: 3 },
  { name: 'Kerupuk', price: 2000, is_active: true, sort_order: 4 },
]);

/**
 * 8 Template belanja pasar rutin sesuai spesifikasi Tahap 1 & PRD Bagian 4B.
 */
export const SAMPLE_EXPENSE_TEMPLATES = Object.freeze([
  { name: 'Mie Basah', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🍜', image_url: '', is_active: true, sort_order: 1 },
  { name: 'Daging Sapi', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🥩', image_url: '', is_active: true, sort_order: 2 },
  { name: 'Daging Ayam', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🍗', image_url: '', is_active: true, sort_order: 3 },
  { name: 'Sawi', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🥬', image_url: '', is_active: true, sort_order: 4 },
  { name: 'Cabai & Bumbu', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🌶️', image_url: '', is_active: true, sort_order: 5 },
  { name: 'Gas LPG 3kg', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🔥', image_url: '', is_active: true, sort_order: 6 },
  { name: 'Es Batu', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🧊', image_url: '', is_active: true, sort_order: 7 },
  { name: 'Plastik & Karet', default_category: EXPENSE_CATEGORIES.BAHAN, icon: '🛍️', image_url: '', is_active: true, sort_order: 8 },
]);

let ongoingSeedPromise = null;

/**
 * Mengisi data sampel otomatis ke IndexedDB hanya jika masing-masing tabel masih kosong.
 * Aman dipanggil berulang kali maupun paralel (mis. React StrictMode).
 */
export function seedDatabase() {
  if (ongoingSeedPromise) {
    return ongoingSeedPromise;
  }

  ongoingSeedPromise = db
    .transaction('rw', [db.menus, db.toppings, db.expense_templates], async () => {
      const result = {
        seededMenus: 0,
        seededToppings: 0,
        seededTemplates: 0,
      };

      const menuCount = await db.menus.count();
      if (menuCount === 0) {
        const menuRecords = SAMPLE_MENUS.map((item) => createOperationalRecord(item));
        await db.menus.bulkAdd(menuRecords);
        result.seededMenus = menuRecords.length;
      }

      const toppingCount = await db.toppings.count();
      if (toppingCount === 0) {
        const toppingRecords = SAMPLE_TOPPINGS.map((item) => createOperationalRecord(item));
        await db.toppings.bulkAdd(toppingRecords);
        result.seededToppings = toppingRecords.length;
      }

      const templateCount = await db.expense_templates.count();
      if (templateCount === 0) {
        const templateRecords = SAMPLE_EXPENSE_TEMPLATES.map((item) =>
          createOperationalRecord(item)
        );
        await db.expense_templates.bulkAdd(templateRecords);
        result.seededTemplates = templateRecords.length;
      }

      return result;
    })
    .finally(() => {
      ongoingSeedPromise = null;
    });

  return ongoingSeedPromise;
}
