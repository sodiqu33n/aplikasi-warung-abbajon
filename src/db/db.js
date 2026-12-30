import Dexie from 'dexie';
import { v4 as uuidv4 } from 'uuid';

/**
 * Status sinkronisasi data lokal terhadap cloud (Supabase pada Tahap 4).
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

/**
 * Daftar seluruh tabel operasional sesuai PRD yang wajib memiliki:
 * id (UUID v4), created_at, updated_at, dan sync_status ('pending' | 'synced').
 */
export const OPERATIONAL_TABLES = Object.freeze([
  'menus',
  'toppings',
  'transactions',
  'transaction_items',
  'expenses',
  'daily_closings',
  'expense_templates',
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

    /**
     * Skema Data Inti (PRD Bagian 5):
     * - menus: id, name, category (mie_ayam | bakso | minuman), price, is_active, sort_order, created_at, updated_at, sync_status
     * - toppings: id, name, price, is_active, sort_order, created_at, updated_at, sync_status
     * - transactions: id, order_type (dine_in | takeaway), payment_method (cash | qris | ojol),
     *     total_amount, cash_received, change_amount, status (completed | voided), void_reason,
     *     cashier_id, created_at, updated_at, sync_status
     * - transaction_items: id, transaction_id, menu_id, menu_name, base_price, toppings_json,
     *     qty, subtotal, created_at, updated_at, sync_status
     * - expenses: id, item_name, category (bahan | operasional | prive | kasbon), amount,
     *     source (laci | transfer), notes, created_at, updated_at, sync_status
     * - daily_closings: id, date, opening_cash, expected_cash, actual_cash, discrepancy,
     *     total_sales, total_expenses, net_cash, created_at, updated_at, sync_status
     * - expense_templates: id, name, default_category, is_active, sort_order, created_at, updated_at, sync_status
     */
    this.version(1).stores({
      menus: 'id, name, category, price, is_active, sort_order, created_at, updated_at, sync_status',
      toppings: 'id, name, price, is_active, sort_order, created_at, updated_at, sync_status',
      transactions:
        'id, order_type, payment_method, total_amount, status, cashier_id, created_at, updated_at, sync_status',
      transaction_items:
        'id, transaction_id, menu_id, created_at, updated_at, sync_status',
      expenses:
        'id, item_name, category, amount, source, created_at, updated_at, sync_status',
      daily_closings:
        'id, date, created_at, updated_at, sync_status',
      expense_templates:
        'id, name, default_category, is_active, sort_order, created_at, updated_at, sync_status',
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
        // Jika pembaruan bukan untuk menandai status sinkronisasi, tandai pending agar dikirim ke cloud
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
    expenseTemplates,
    transactions,
    expenses,
    dailyClosings,
    pendingSync,
  ] = await Promise.all([
    db.menus.count(),
    db.toppings.count(),
    db.expense_templates.count(),
    db.transactions.count(),
    db.expenses.count(),
    db.daily_closings.count(),
    countPendingSyncRecords(),
  ]);

  return {
    menus,
    toppings,
    expenseTemplates,
    transactions,
    expenses,
    dailyClosings,
    pendingSync,
  };
}
