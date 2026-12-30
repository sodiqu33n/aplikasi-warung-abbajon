import Dexie from 'dexie';
import { v4 as uuidv4 } from 'uuid';

/**
 * Status sinkronisasi data lokal terhadap cloud Supabase.
 */
export const SYNC_STATUS = Object.freeze({
  PENDING: 'pending',
  SYNCED: 'synced',
});

export const MENU_CATEGORIES = Object.freeze({
  MIE_AYAM: 'mie_ayam',
  BAKSO: 'bakso',
  MINUMAN: 'minuman',
});

export const ORDER_TYPES = Object.freeze({
  DINE_IN: 'dine_in',
  TAKEAWAY: 'takeaway',
});

export const PAYMENT_METHODS = Object.freeze({
  CASH: 'cash',
  QRIS: 'qris',
  OJOL: 'ojol',
});

export const TRANSACTION_STATUS = Object.freeze({
  COMPLETED: 'completed',
  VOIDED: 'voided',
});

export const EXPENSE_CATEGORIES = Object.freeze({
  BAHAN: 'bahan',
  OPERASIONAL: 'operasional',
  PRIVE: 'prive',
  KASBON: 'kasbon',
});

export const EXPENSE_SOURCES = Object.freeze({
  LACI: 'laci',
  TRANSFER: 'transfer',
});

export const PAY_TYPES = Object.freeze({
  HARIAN: 'harian',
  MINGGUAN: 'mingguan',
  BULANAN: 'bulanan',
});

export const ATTENDANCE_STATUS = Object.freeze({
  HADIR: 'hadir',
  SETENGAH: 'setengah',
  LIBUR: 'libur',
  IZIN: 'izin',
});

export const KASBON_BORROWER_TYPES = Object.freeze({
  KARYAWAN: 'karyawan',
  PELANGGAN: 'pelanggan',
});

export const KASBON_STATUS = Object.freeze({
  BELUM_LUNAS: 'belum_lunas',
  LUNAS: 'lunas',
});

export const OTHER_INCOME_CATEGORIES = Object.freeze({
  BORONGAN: 'borongan',
  MODAL: 'modal',
  LAINNYA: 'lainnya',
});

export const WALLET_TYPES = Object.freeze({
  LACI: 'laci',
  TRANSFER: 'transfer',
  QRIS_OJOL: 'qris_ojol',
});

/**
 * Daftar seluruh tabel operasional yang wajib memiliki:
 * id (UUID v4), created_at, updated_at, dan sync_status ('pending' | 'synced').
 */
export const OPERATIONAL_TABLES = Object.freeze([
  'menus',
  'toppings',
  'ingredients',
  'transactions',
  'transaction_items',
  'expenses',
  'daily_closings',
  'expense_templates',
  'employees',
  'attendances',
  'kasbons',
  'payrolls',
  'other_incomes',
  'wallet_transfers',
  'recurring_bills',
  'warung_holidays',
]);

/**
 * Helper pembuat record operasional dengan UUID v4 dan metadata sinkronisasi standar.
 */
export function createOperationalRecord(fields = {}) {
  const now = new Date().toISOString();
  return {
    id: fields.id || uuidv4(),
    ...fields,
    created_at: fields.created_at || now,
    updated_at: fields.updated_at || now,
    sync_status: fields.sync_status || SYNC_STATUS.PENDING,
  };
}

class WarungAbbajonDB extends Dexie {
  constructor() {
    super('warung_abbajon_db');

    // Versi 1 — Pondasi MVP (Tahap 1-4)
    this.version(1).stores({
      menus:
        'id, name, category, price, is_active, sort_order, created_at, updated_at, sync_status',
      toppings:
        'id, name, price, is_active, sort_order, created_at, updated_at, sync_status',
      transactions:
        'id, order_type, payment_method, total_amount, status, cashier_id, created_at, updated_at, sync_status',
      transaction_items:
        'id, transaction_id, menu_id, created_at, updated_at, sync_status',
      expenses:
        'id, item_name, category, amount, source, created_at, updated_at, sync_status',
      daily_closings: 'id, date, created_at, updated_at, sync_status',
      expense_templates:
        'id, name, default_category, is_active, sort_order, created_at, updated_at, sync_status',
    });

    // Versi 2 — Tahap 5: Karyawan, Absensi 1-Ketuk, Buku Kasbon & Penggajian
    this.version(2).stores({
      menus:
        'id, name, category, price, is_active, sort_order, created_at, updated_at, sync_status',
      toppings:
        'id, name, price, is_active, sort_order, created_at, updated_at, sync_status',
      transactions:
        'id, order_type, payment_method, total_amount, status, cashier_id, created_at, updated_at, sync_status',
      transaction_items:
        'id, transaction_id, menu_id, created_at, updated_at, sync_status',
      expenses:
        'id, item_name, category, amount, source, created_at, updated_at, sync_status',
      daily_closings: 'id, date, created_at, updated_at, sync_status',
      expense_templates:
        'id, name, default_category, is_active, sort_order, created_at, updated_at, sync_status',
      employees:
        'id, name, position, pay_type, is_active, created_at, updated_at, sync_status',
      attendances:
        'id, employee_id, date, [employee_id+date], status, created_at, updated_at, sync_status',
      kasbons:
        'id, borrower_type, employee_id, status, source, created_at, updated_at, sync_status',
      payrolls:
        'id, employee_id, period_start, period_end, created_at, updated_at, sync_status',
    });

    // Versi 3 — Tahap 6: Pemasukan Lain, Pindah Saldo Dompet, Tagihan Rutin, & Open Bill (Bayar Nanti)
    this.version(3).stores({
      menus:
        'id, name, category, price, is_active, sort_order, created_at, updated_at, sync_status',
      toppings:
        'id, name, price, is_active, sort_order, created_at, updated_at, sync_status',
      transactions:
        'id, order_type, payment_method, total_amount, status, cashier_id, created_at, updated_at, sync_status',
      transaction_items:
        'id, transaction_id, menu_id, created_at, updated_at, sync_status',
      expenses:
        'id, item_name, category, amount, source, created_at, updated_at, sync_status',
      daily_closings: 'id, date, created_at, updated_at, sync_status',
      expense_templates:
        'id, name, default_category, is_active, sort_order, created_at, updated_at, sync_status',
      employees:
        'id, name, position, pay_type, is_active, created_at, updated_at, sync_status',
      attendances:
        'id, employee_id, date, [employee_id+date], status, created_at, updated_at, sync_status',
      kasbons:
        'id, borrower_type, employee_id, status, source, created_at, updated_at, sync_status',
      payrolls:
        'id, employee_id, period_start, period_end, created_at, updated_at, sync_status',
      other_incomes:
        'id, category, source, created_at, updated_at, sync_status',
      wallet_transfers:
        'id, from_wallet, to_wallet, created_at, updated_at, sync_status',
      recurring_bills:
        'id, due_day, is_active, created_at, updated_at, sync_status',
      open_bills: 'id, label, created_at, updated_at',
    });

    // Versi 4 — Tahap 8: Warung Libur (default Senin) + Foto/Ikon Menu & Belanja
    this.version(4).stores({
      menus:
        'id, name, category, price, is_active, sort_order, created_at, updated_at, sync_status',
      toppings:
        'id, name, price, is_active, sort_order, created_at, updated_at, sync_status',
      transactions:
        'id, order_type, payment_method, total_amount, status, cashier_id, created_at, updated_at, sync_status',
      transaction_items:
        'id, transaction_id, menu_id, created_at, updated_at, sync_status',
      expenses:
        'id, item_name, category, amount, source, created_at, updated_at, sync_status',
      daily_closings: 'id, date, created_at, updated_at, sync_status',
      expense_templates:
        'id, name, default_category, is_active, sort_order, created_at, updated_at, sync_status',
      employees:
        'id, name, position, pay_type, is_active, created_at, updated_at, sync_status',
      attendances:
        'id, employee_id, date, [employee_id+date], status, created_at, updated_at, sync_status',
      kasbons:
        'id, borrower_type, employee_id, status, source, created_at, updated_at, sync_status',
      payrolls:
        'id, employee_id, period_start, period_end, created_at, updated_at, sync_status',
      other_incomes:
        'id, category, source, created_at, updated_at, sync_status',
      wallet_transfers:
        'id, from_wallet, to_wallet, created_at, updated_at, sync_status',
      recurring_bills:
        'id, due_day, is_active, created_at, updated_at, sync_status',
      warung_holidays: 'id, date, is_closed, created_at, updated_at, sync_status',
      open_bills: 'id, label, created_at, updated_at',
    });

    // Versi 5 — Tahap 9: Stok Bahan Bersama (Mie, Bakso, Ceker, dll.) + Resep Menu & Topping
    this.version(5).stores({
      menus:
        'id, name, category, price, is_active, sort_order, created_at, updated_at, sync_status',
      toppings:
        'id, name, price, is_active, sort_order, created_at, updated_at, sync_status',
      ingredients:
        'id, name, is_active, sort_order, created_at, updated_at, sync_status',
      transactions:
        'id, order_type, payment_method, total_amount, status, cashier_id, created_at, updated_at, sync_status',
      transaction_items:
        'id, transaction_id, menu_id, created_at, updated_at, sync_status',
      expenses:
        'id, item_name, category, amount, source, created_at, updated_at, sync_status',
      daily_closings: 'id, date, created_at, updated_at, sync_status',
      expense_templates:
        'id, name, default_category, is_active, sort_order, created_at, updated_at, sync_status',
      employees:
        'id, name, position, pay_type, is_active, created_at, updated_at, sync_status',
      attendances:
        'id, employee_id, date, [employee_id+date], status, created_at, updated_at, sync_status',
      kasbons:
        'id, borrower_type, employee_id, status, source, created_at, updated_at, sync_status',
      payrolls:
        'id, employee_id, period_start, period_end, created_at, updated_at, sync_status',
      other_incomes:
        'id, category, source, created_at, updated_at, sync_status',
      wallet_transfers:
        'id, from_wallet, to_wallet, created_at, updated_at, sync_status',
      recurring_bills:
        'id, due_day, is_active, created_at, updated_at, sync_status',
      warung_holidays: 'id, date, is_closed, created_at, updated_at, sync_status',
      open_bills: 'id, label, created_at, updated_at',
    });

    // Otomatis isi UUID v4, created_at, updated_at, dan sync_status pada semua tabel operasional
    for (const tableName of OPERATIONAL_TABLES) {
      const table = this.table(tableName);

      table.hook('creating', function (primKey, obj) {
        const now = new Date().toISOString();
        if (!obj.id) {
          obj.id = primKey || uuidv4();
        }
        if (!obj.created_at) {
          obj.created_at = now;
        }
        if (!obj.updated_at) {
          obj.updated_at = obj.created_at;
        }
        if (!obj.sync_status) {
          obj.sync_status = SYNC_STATUS.PENDING;
        }
        return obj.id;
      });

      table.hook('updating', function (modifications) {
        const patch = {
          updated_at: new Date().toISOString(),
        };
        if (!Object.prototype.hasOwnProperty.call(modifications, 'sync_status')) {
          patch.sync_status = SYNC_STATUS.PENDING;
        }
        return patch;
      });
    }
  }
}

export const db = new WarungAbbajonDB();

/**
 * Menghitung jumlah seluruh data operasional lokal yang masih menunggu sinkronisasi.
 */
export async function countPendingSyncRecords() {
  const counts = await Promise.all(
    OPERATIONAL_TABLES.map((tableName) =>
      db.table(tableName).where('sync_status').equals(SYNC_STATUS.PENDING).count()
    )
  );
  return counts.reduce((total, current) => total + current, 0);
}

/**
 * Ringkasan jumlah data yang tersimpan lokal di HP untuk setiap tabel.
 */
export async function getLocalDatabaseSummary() {
  const [
    menus,
    toppings,
    ingredients,
    expenseTemplates,
    transactions,
    expenses,
    dailyClosings,
    employees,
    kasbonsUnpaid,
    payrolls,
    pendingSync,
  ] = await Promise.all([
    db.menus.count(),
    db.toppings.count(),
    db.ingredients.count(),
    db.expense_templates.count(),
    db.transactions.count(),
    db.expenses.count(),
    db.daily_closings.count(),
    db.employees.count(),
    db.kasbons.where('status').equals(KASBON_STATUS.BELUM_LUNAS).count(),
    db.payrolls.count(),
    countPendingSyncRecords(),
  ]);

  return {
    menus,
    toppings,
    ingredients,
    expenseTemplates,
    transactions,
    expenses,
    dailyClosings,
    employees,
    kasbonsUnpaid,
    payrolls,
    pendingSync,
  };
}
