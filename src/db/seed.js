import { db } from './db';

/**
 * Daftar sampel bawaan sengaja dikosongkan agar tidak membuat duplikat otomatis
 * saat beberapa perangkat Pemilik masuk bersamaan, sekaligus memudahkan warung
 * mengisi daftar menu & belanja bahan sendiri yang benar-benar sesuai.
 */
export const SAMPLE_MENUS = Object.freeze([]);
export const SAMPLE_TOPPINGS = Object.freeze([]);
export const SAMPLE_EXPENSE_TEMPLATES = Object.freeze([]);

let ongoingInitPromise = null;

/**
 * Memastikan database lokal IndexedDB (Dexie.js) terbuka dan siap dipakai
 * tanpa menyisipkan data sampel otomatis.
 */
export function seedDatabase() {
  if (ongoingInitPromise) {
    return ongoingInitPromise;
  }

  ongoingInitPromise = db
    .open()
    .then(() => ({
      seededMenus: 0,
      seededToppings: 0,
      seededTemplates: 0,
    }))
    .finally(() => {
      ongoingInitPromise = null;
    });

  return ongoingInitPromise;
}
