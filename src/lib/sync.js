import {
  db,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  PAYMENT_METHODS,
  SYNC_STATUS,
  TRANSACTION_STATUS,
} from '../db/db';
import { parseToppingsJson } from '../db/operations';
import { isSupabaseConfigured, supabase } from './supabase';

const LAST_SYNCED_STORAGE_KEY = 'abbajon_last_synced_at';

function readLastSyncedAt() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_SYNCED_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function writeLastSyncedAt(isoString) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_SYNCED_STORAGE_KEY, isoString);
  } catch {
    // Abaikan jika penyimpanan terbatas
  }
}

let syncState = {
  isSyncing: false,
  lastSyncedAt: readLastSyncedAt(),
  lastStatus: 'idle', // 'idle' | 'syncing' | 'success' | 'info' | 'error'
  lastMessage: '',
};

const listeners = new Set();

function emitSyncState(patch) {
  syncState = { ...syncState, ...patch };
  for (const listener of listeners) {
    listener(syncState);
  }
}

export function getSyncState() {
  return syncState;
}

export function subscribeSyncState(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Memformat waktu sinkronisasi terakhir dalam Bahasa Indonesia sehari-hari (mis. "2 menit lalu").
 */
export function formatRelativeSyncTime(isoString) {
  if (!isoString) return 'Belum pernah sinkron';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Belum pernah sinkron';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 45) return 'baru saja';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} menit lalu`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} hari lalu`;
}

function toSupabaseRow(tableName, record) {
  const { sync_status: _localOnly, ...rest } = record;
  if (tableName === 'transaction_items') {
    return {
      ...rest,
      toppings_json: parseToppingsJson(rest.toppings_json),
    };
  }
  return rest;
}

async function pushPendingTable(tableName, onConflictColumn = 'id') {
  const table = db.table(tableName);
  const pendingRecords = await table
    .where('sync_status')
    .equals(SYNC_STATUS.PENDING)
    .toArray();

  if (pendingRecords.length === 0) return 0;

  const payload = pendingRecords.map((record) =>
    toSupabaseRow(tableName, record)
  );

  const { error } = await supabase
    .from(tableName)
    .upsert(payload, { onConflict: onConflictColumn });

  if (error) {
    throw new Error(`Gagal kirim ${tableName}: ${error.message}`);
  }

  // Tandai record lokal menjadi synced tanpa mengubah timestamp
  await db.transaction('rw', table, async () => {
    for (const record of pendingRecords) {
      await table.update(record.id, { sync_status: SYNC_STATUS.SYNCED });
    }
  });

  return pendingRecords.length;
}

/**
 * Menarik pembaruan master menu, topping, dan template belanja terbaru dari Supabase ke Dexie.js.
 */
export async function pullMasterDataFromCloud({ replaceLocal = false } = {}) {
  if (!isSupabaseConfigured || !supabase) return 0;

  const [menusRes, toppingsRes, templatesRes, employeesRes, kasbonsRes, holidaysRes] =
    await Promise.all([
      supabase.from('menus').select('*').order('sort_order', { ascending: true }),
      supabase
        .from('toppings')
        .select('*')
        .order('sort_order', { ascending: true }),
      supabase
        .from('expense_templates')
        .select('*')
        .order('sort_order', { ascending: true }),
      supabase.from('employees').select('*').order('name', { ascending: true }),
      supabase
        .from('kasbons')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('warung_holidays')
        .select('*')
        .order('date', { ascending: false })
        .limit(120),
    ]);

  if (menusRes.error) throw new Error(`Gagal tarik menu: ${menusRes.error.message}`);
  if (toppingsRes.error) {
    throw new Error(`Gagal tarik topping: ${toppingsRes.error.message}`);
  }
  if (templatesRes.error) {
    throw new Error(
      `Gagal tarik template belanja: ${templatesRes.error.message}`
    );
  }
  // Tabel Tahap 5–8 opsional bila migrasi SQL belum dijalankan di Supabase
  const hasEmployeesData = !employeesRes.error && Array.isArray(employeesRes.data);
  const hasKasbonsData = !kasbonsRes.error && Array.isArray(kasbonsRes.data);
  const hasHolidaysData = !holidaysRes.error && Array.isArray(holidaysRes.data);

  let pulled = 0;

  await db.transaction(
    'rw',
    [
      db.menus,
      db.toppings,
      db.expense_templates,
      db.employees,
      db.kasbons,
      db.warung_holidays,
    ],
    async () => {
      if (Array.isArray(menusRes.data) && menusRes.data.length > 0) {
        const syncedMenus = menusRes.data.map((row) => ({
          ...row,
          sync_status: SYNC_STATUS.SYNCED,
        }));
        if (replaceLocal) await db.menus.clear();
        await db.menus.bulkPut(syncedMenus);
        pulled += syncedMenus.length;
      }

      if (Array.isArray(toppingsRes.data) && toppingsRes.data.length > 0) {
        const syncedToppings = toppingsRes.data.map((row) => ({
          ...row,
          sync_status: SYNC_STATUS.SYNCED,
        }));
        if (replaceLocal) await db.toppings.clear();
        await db.toppings.bulkPut(syncedToppings);
        pulled += syncedToppings.length;
      }

      if (Array.isArray(templatesRes.data) && templatesRes.data.length > 0) {
        const syncedTemplates = templatesRes.data.map((row) => ({
          ...row,
          sync_status: SYNC_STATUS.SYNCED,
        }));
        if (replaceLocal) await db.expense_templates.clear();
        await db.expense_templates.bulkPut(syncedTemplates);
        pulled += syncedTemplates.length;
      }

      if (hasEmployeesData && employeesRes.data.length > 0) {
        const syncedEmployees = employeesRes.data.map((row) => ({
          ...row,
          sync_status: SYNC_STATUS.SYNCED,
        }));
        if (replaceLocal) await db.employees.clear();
        await db.employees.bulkPut(syncedEmployees);
        pulled += syncedEmployees.length;
      }

      if (hasKasbonsData && kasbonsRes.data.length > 0) {
        const syncedKasbons = kasbonsRes.data.map((row) => ({
          ...row,
          sync_status: SYNC_STATUS.SYNCED,
        }));
        await db.kasbons.bulkPut(syncedKasbons);
        pulled += syncedKasbons.length;
      }

      if (hasHolidaysData && holidaysRes.data.length > 0) {
        const syncedHolidays = holidaysRes.data.map((row) => ({
          ...row,
          sync_status: SYNC_STATUS.SYNCED,
        }));
        await db.warung_holidays.bulkPut(syncedHolidays);
        pulled += syncedHolidays.length;
      }
    }
  );

  return pulled;
}

/**
 * Mengirim data pending dari Dexie.js ke Supabase (upsert berdasarkan UUID),
 * menandai lokal menjadi 'synced', lalu menarik pembaruan daftar menu/harga dari Supabase.
 */
export async function syncNow({ role = 'kasir' } = {}) {
  if (syncState.isSyncing) {
    return { ok: false, reason: 'busy', message: 'Sinkronisasi sedang berjalan...' };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const message = 'Sedang tidak ada sinyal. Data aman tersimpan di HP.';
    emitSyncState({ lastStatus: 'info', lastMessage: message });
    return { ok: false, reason: 'offline', message };
  }

  if (!isSupabaseConfigured || !supabase) {
    const message =
      'Cloud Supabase belum dihubungkan (.env belum diisi). Data tetap aman tersimpan di HP ini.';
    emitSyncState({ lastStatus: 'info', lastMessage: message });
    return { ok: false, reason: 'unconfigured', message };
  }

  emitSyncState({
    isSyncing: true,
    lastStatus: 'syncing',
    lastMessage: 'Sedang menyinkronkan data dengan cloud...',
  });

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      const message =
        'Masuk dengan akun Supabase asli untuk menyinkronkan data ke cloud.';
      emitSyncState({
        isSyncing: false,
        lastStatus: 'info',
        lastMessage: message,
      });
      return { ok: false, reason: 'unauthenticated', message };
    }

    let pushedCount = 0;

    // 1. Pemilik boleh push perubahan master data & gaji
    if (role === 'pemilik') {
      pushedCount += await pushPendingTable('menus', 'id');
      pushedCount += await pushPendingTable('toppings', 'id');
      pushedCount += await pushPendingTable('expense_templates', 'id');
      pushedCount += await pushPendingTable('employees', 'id');
    }

    // 2. Semua peran push data operasional (urut sesuai foreign key)
    pushedCount += await pushPendingTable('transactions', 'id');
    pushedCount += await pushPendingTable('transaction_items', 'id');
    pushedCount += await pushPendingTable('expenses', 'id');
    pushedCount += await pushPendingTable('daily_closings', 'id');
    pushedCount += await pushPendingTable('attendances', 'id');
    pushedCount += await pushPendingTable('kasbons', 'id');
    pushedCount += await pushPendingTable('other_incomes', 'id');
    pushedCount += await pushPendingTable('warung_holidays', 'id');

    if (role === 'pemilik') {
      pushedCount += await pushPendingTable('payrolls', 'id');
      pushedCount += await pushPendingTable('wallet_transfers', 'id');
      pushedCount += await pushPendingTable('recurring_bills', 'id');
    }

    // 3. Tarik daftar menu, topping, dan template belanja terbaru dari cloud ke Dexie.js
    const pulledCount = await pullMasterDataFromCloud({
      replaceLocal: role !== 'pemilik',
    });

    const nowIso = new Date().toISOString();
    writeLastSyncedAt(nowIso);

    const message =
      pushedCount > 0
        ? `Sinkron selesai: ${pushedCount} data terkirim & menu terbaru diperbarui.`
        : 'Semua data sudah selaras dengan cloud.';

    emitSyncState({
      isSyncing: false,
      lastSyncedAt: nowIso,
      lastStatus: 'success',
      lastMessage: message,
    });

    return {
      ok: true,
      pushedCount,
      pulledCount,
      lastSyncedAt: nowIso,
      message,
    };
  } catch (error) {
    const message =
      error?.message || 'Sinkronisasi gagal. Coba beberapa saat lagi.';
    emitSyncState({
      isSyncing: false,
      lastStatus: 'error',
      lastMessage: message,
    });
    return { ok: false, reason: 'error', message };
  }
}

/**
 * Menghapus 1 record di cloud Supabase (dipakai saat Pemilik menghapus menu/topping/belanja).
 */
export async function deleteCloudRecord(tableName, id) {
  if (!isSupabaseConfigured || !supabase || !id) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return false;
    const { error } = await supabase.from(tableName).delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Mengaktifkan sinkronisasi otomatis saat browser kembali online.
 */
export function initAutoSync({ getRole }) {
  if (typeof window === 'undefined') return () => {};

  const handleOnline = () => {
    syncNow({ role: typeof getRole === 'function' ? getRole() : 'kasir' });
  };

  window.addEventListener('online', handleOnline);
  return () => window.removeEventListener('online', handleOnline);
}

/**
 * Menarik ringkasan & riwayat transaksi hari ini langsung dari Cloud Supabase (Dashboard Pemilik).
 */
export async function fetchCloudDashboardToday(referenceDate = new Date()) {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      reason: 'unconfigured',
      message:
        'Cloud Supabase belum terhubung. Isi VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY di file .env untuk pantau jarak jauh.',
    };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    return {
      ok: false,
      reason: 'unauthenticated',
      message:
        'Masuk menggunakan akun Supabase Pemilik untuk menarik laporan cloud dari HP kasir.',
    };
  }

  const startOfDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  ).toISOString();

  const endOfDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    23,
    59,
    59,
    999
  ).toISOString();

  const [txRes, expRes] = await Promise.all([
    supabase
      .from('transactions')
      .select('*, transaction_items(*)')
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay)
      .order('created_at', { ascending: false }),
    supabase
      .from('expenses')
      .select('*')
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay)
      .order('created_at', { ascending: false }),
  ]);

  if (txRes.error) {
    return { ok: false, reason: 'error', message: txRes.error.message };
  }
  if (expRes.error) {
    return { ok: false, reason: 'error', message: expRes.error.message };
  }

  const transactions = (txRes.data || []).map((tx) => ({
    ...tx,
    items: (tx.transaction_items || []).map((item) => ({
      ...item,
      toppings: parseToppingsJson(item.toppings_json),
    })),
  }));

  const expenses = expRes.data || [];

  let totalSales = 0;
  let cashSales = 0;
  let qrisSales = 0;
  let ojolSales = 0;
  let transactionCount = 0;
  let voidedCount = 0;

  for (const tx of transactions) {
    if (tx.status === TRANSACTION_STATUS.VOIDED) {
      voidedCount += 1;
      continue;
    }
    transactionCount += 1;
    const amt = Number(tx.total_amount) || 0;
    totalSales += amt;
    if (tx.payment_method === PAYMENT_METHODS.CASH) cashSales += amt;
    else if (tx.payment_method === PAYMENT_METHODS.QRIS) qrisSales += amt;
    else if (tx.payment_method === PAYMENT_METHODS.OJOL) ojolSales += amt;
  }

  let totalExpenses = 0;
  let laciExpenses = 0;
  let transferExpenses = 0;
  let priveExpenses = 0;

  for (const exp of expenses) {
    if (exp.status === TRANSACTION_STATUS.VOIDED) continue;
    const amt = Number(exp.amount) || 0;
    totalExpenses += amt;
    if (exp.source === EXPENSE_SOURCES.LACI) laciExpenses += amt;
    else transferExpenses += amt;
    if (exp.category === EXPENSE_CATEGORIES.PRIVE) priveExpenses += amt;
  }

  const netCash = totalSales - (totalExpenses - priveExpenses);
  const fetchedAt = new Date().toISOString();

  return {
    ok: true,
    fetchedAt,
    transactions,
    expenses,
    summary: {
      transactionCount,
      voidedCount,
      totalSales,
      cashSales,
      qrisSales,
      ojolSales,
      nonCashSales: qrisSales + ojolSales,
      totalExpenses,
      laciExpenses,
      transferExpenses,
      priveExpenses,
      netCash,
    },
  };
}
