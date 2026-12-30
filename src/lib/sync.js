import {
  db,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  PAYMENT_METHODS,
  SYNC_STATUS,
  TRANSACTION_STATUS,
} from '../db/db';
import { parseRecipeJson, parseToppingsJson } from '../db/operations';
import { isSupabaseConfigured, supabase } from './supabase';

const LAST_SYNCED_STORAGE_KEY = 'abbajon_last_synced_at';
const PENDING_DELETES_STORAGE_KEY = 'abbajon_pending_cloud_deletes_v1';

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

/**
 * Membaca antrean penghapusan offline agar item yang dihapus Pemilik saat offline
 * tidak muncul kembali saat sinkronisasi online berikutnya.
 */
function readPendingDeletes() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_DELETES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePendingDeletes(list) {
  if (typeof window === 'undefined') return;
  try {
    if (!list || list.length === 0) {
      window.localStorage.removeItem(PENDING_DELETES_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        PENDING_DELETES_STORAGE_KEY,
        JSON.stringify(list)
      );
    }
  } catch {
    // Abaikan jika localStorage terbatas
  }
}

function enqueuePendingDelete(tableName, id) {
  if (!tableName || !id) return;
  const list = readPendingDeletes();
  const exists = list.some(
    (entry) => entry.tableName === tableName && entry.id === id
  );
  if (!exists) {
    list.push({ tableName, id });
    writePendingDeletes(list);
  }
}

function getPendingDeleteIdSet(tableName) {
  return new Set(
    readPendingDeletes()
      .filter((entry) => entry.tableName === tableName)
      .map((entry) => entry.id)
  );
}

async function flushPendingCloudDeletes() {
  const list = readPendingDeletes();
  if (list.length === 0) return 0;

  const remaining = [];
  let deletedCount = 0;

  for (const entry of list) {
    try {
      const { error } = await supabase
        .from(entry.tableName)
        .delete()
        .eq('id', entry.id);
      if (error) {
        remaining.push(entry);
      } else {
        deletedCount += 1;
      }
    } catch {
      remaining.push(entry);
    }
  }

  writePendingDeletes(remaining);
  return deletedCount;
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

  const diffSeconds = Math.max(
    0,
    Math.floor((Date.now() - date.getTime()) / 1000)
  );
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
  if (tableName === 'menus' || tableName === 'toppings') {
    return {
      ...rest,
      recipe_json: parseRecipeJson(rest.recipe_json),
    };
  }
  return rest;
}

function fromSupabaseRow(tableName, row) {
  if (tableName === 'transaction_items') {
    const parsed = parseToppingsJson(row.toppings_json);
    return {
      ...row,
      toppings_json: JSON.stringify(parsed),
      sync_status: SYNC_STATUS.SYNCED,
    };
  }
  if (tableName === 'menus' || tableName === 'toppings') {
    const parsed = parseRecipeJson(row.recipe_json);
    return {
      ...row,
      recipe_json: JSON.stringify(parsed),
      sync_status: SYNC_STATUS.SYNCED,
    };
  }
  return {
    ...row,
    sync_status: SYNC_STATUS.SYNCED,
  };
}

function isMissingSchemaError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function pushPendingTable(
  tableName,
  { onConflict = 'id', optional = false } = {}
) {
  const table = db.table(tableName);
  const pendingRecords = await table
    .where('sync_status')
    .equals(SYNC_STATUS.PENDING)
    .toArray();

  if (pendingRecords.length === 0) return 0;

  const payload = pendingRecords.map((record) =>
    toSupabaseRow(tableName, record)
  );

  // Khusus warung_holidays: unik di kolom `date`, jadi sinkronkan tanpa bentrok UUID antar-HP
  if (tableName === 'warung_holidays') {
    const dedupedByDate = new Map();
    for (const row of payload) {
      const prev = dedupedByDate.get(row.date);
      if (
        !prev ||
        new Date(row.updated_at || 0) >= new Date(prev.updated_at || 0)
      ) {
        dedupedByDate.set(row.date, row);
      }
    }
    const cleanPayload = Array.from(dedupedByDate.values());

    const { data, error } = await supabase
      .from(tableName)
      .upsert(cleanPayload, { onConflict: 'date' })
      .select('id, date');

    if (error) {
      if (optional && isMissingSchemaError(error)) return 0;
      throw new Error(`Gagal kirim ${tableName}: ${error.message}`);
    }

    const cloudIdByDate = new Map(
      (data || []).map((row) => [row.date, row.id])
    );

    await db.transaction('rw', table, async () => {
      for (const record of pendingRecords) {
        const canonicalId = cloudIdByDate.get(record.date);
        if (canonicalId && canonicalId !== record.id) {
          await table.delete(record.id);
          await table.put({
            ...record,
            id: canonicalId,
            sync_status: SYNC_STATUS.SYNCED,
          });
        } else {
          await table.update(record.id, { sync_status: SYNC_STATUS.SYNCED });
        }
      }
    });

    return pendingRecords.length;
  }

  let { error } = await supabase
    .from(tableName)
    .upsert(payload, { onConflict });

  // Fallback halus bila migrasi Tahap 9 (kolom recipe_json) belum dijalankan di Supabase
  if (
    error &&
    (tableName === 'menus' || tableName === 'toppings') &&
    isMissingSchemaError(error)
  ) {
    const strippedPayload = payload.map(({ recipe_json: _ignored, ...rest }) => rest);
    const retry = await supabase
      .from(tableName)
      .upsert(strippedPayload, { onConflict });
    error = retry.error;
  }

  if (error) {
    if (optional && isMissingSchemaError(error)) return 0;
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
 * Helper aman untuk menggabungkan data cloud ke tabel Dexie tanpa menimpa
 * record lokal yang masih berstatus 'pending' atau sedang dalam antrean hapus.
 */
async function mergeCloudRowsIntoTable(
  tableName,
  cloudRows,
  { replaceSynced = false, preserveMenuStock = false, dedupeKeyFn = null } = {}
) {
  if (!Array.isArray(cloudRows)) return 0;

  const table = db.table(tableName);
  const deletedIds = getPendingDeleteIdSet(tableName);
  const localRows = await table.toArray();

  const localPendingMap = new Map();
  const localMenuStockMap = new Map();

  for (const row of localRows) {
    if (row.sync_status === SYNC_STATUS.PENDING) {
      localPendingMap.set(row.id, row);
    }
    if (preserveMenuStock && typeof row.daily_stock === 'number') {
      localMenuStockMap.set(row.id, {
        daily_stock: row.daily_stock,
        updated_at: new Date(row.updated_at || 0).getTime(),
      });
    }
  }

  // Jika ada dedupeKeyFn (mis. date pada warung_holidays/daily_closings, atau employee_id+date pada attendances),
  // pertahankan hanya 1 baris terbaru per kunci logis dari cloud.
  let filteredCloud = cloudRows.filter((row) => !deletedIds.has(row.id));
  if (dedupeKeyFn) {
    const byKey = new Map();
    for (const row of filteredCloud) {
      const key = dedupeKeyFn(row);
      const prev = byKey.get(key);
      if (
        !prev ||
        new Date(row.updated_at || row.created_at || 0) >=
          new Date(prev.updated_at || prev.created_at || 0)
      ) {
        byKey.set(key, row);
      }
    }
    filteredCloud = Array.from(byKey.values());
  }

  const normalizedCloud = filteredCloud
    .filter((row) => !localPendingMap.has(row.id))
    .map((row) => {
      const mapped = fromSupabaseRow(tableName, row);
      // Pada perangkat Kasir, pertahankan stok lokal hanya jika perubahan lokal (penjualan/set stok)
      // lebih baru dibanding pembaruan terakhir menu di cloud (sehingga reset stok pagi dari Pemilik tetap masuk).
      if (preserveMenuStock && localMenuStockMap.has(mapped.id)) {
        const localStockInfo = localMenuStockMap.get(mapped.id);
        const cloudUpdatedMs = new Date(mapped.updated_at || 0).getTime();
        if (localStockInfo.updated_at > cloudUpdatedMs) {
          mapped.daily_stock = localStockInfo.daily_stock;
        }
      }
      return mapped;
    });

  if (replaceSynced) {
    const syncedIdsToRemove = localRows
      .filter((row) => row.sync_status !== SYNC_STATUS.PENDING)
      .map((row) => row.id);
    if (syncedIdsToRemove.length > 0) {
      await table.bulkDelete(syncedIdsToRemove);
    }
  } else if (dedupeKeyFn && normalizedCloud.length > 0) {
    // Hapus duplikat lokal dengan kunci logis yang sama tapi UUID berbeda (jika bukan pending)
    const cloudKeyToId = new Map(
      normalizedCloud.map((row) => [dedupeKeyFn(row), row.id])
    );
    const staleDupIds = localRows
      .filter((row) => {
        if (row.sync_status === SYNC_STATUS.PENDING) return false;
        const key = dedupeKeyFn(row);
        const canonicalId = cloudKeyToId.get(key);
        return canonicalId && canonicalId !== row.id;
      })
      .map((row) => row.id);
    if (staleDupIds.length > 0) {
      await table.bulkDelete(staleDupIds);
    }
  }

  if (normalizedCloud.length > 0) {
    await table.bulkPut(normalizedCloud);
  }

  return normalizedCloud.length;
}

/**
 * Khusus peran Kasir: kirim perubahan jumlah stok bahan (current_stock) memakai UPDATE
 * (bukan UPSERT) agar selalu lolos kebijakan RLS yang membatasi Kasir hanya boleh UPDATE stok.
 */
async function pushPendingIngredientStockForKasir() {
  const pending = await db.ingredients
    .where('sync_status')
    .equals(SYNC_STATUS.PENDING)
    .toArray();

  if (pending.length === 0) return 0;

  let pushed = 0;
  for (const record of pending) {
    const { error } = await supabase
      .from('ingredients')
      .update({
        current_stock: Math.max(0, Math.round(Number(record.current_stock) || 0)),
      })
      .eq('id', record.id);

    if (error) {
      if (isMissingSchemaError(error)) return pushed;
      throw new Error(`Gagal kirim stok bahan: ${error.message}`);
    }

    await db.ingredients.update(record.id, {
      sync_status: SYNC_STATUS.SYNCED,
    });
    pushed += 1;
  }

  return pushed;
}

/**
 * Menarik pembaruan master menu, topping, bahan stok, template belanja, karyawan, kasbon,
 * dan jadwal libur terbaru dari Supabase ke Dexie.js.
 */
export async function pullMasterDataFromCloud({
  replaceLocal = true,
  preserveKasirStock = false,
} = {}) {
  if (!isSupabaseConfigured || !supabase) return 0;

  const [
    menusRes,
    toppingsRes,
    ingredientsRes,
    templatesRes,
    employeesRes,
    kasbonsRes,
    holidaysRes,
  ] = await Promise.all([
    supabase.from('menus').select('*').order('sort_order', { ascending: true }),
    supabase
      .from('toppings')
      .select('*')
      .order('sort_order', { ascending: true }),
    supabase
      .from('ingredients')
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
      .limit(200),
    supabase
      .from('warung_holidays')
      .select('*')
      .order('date', { ascending: false })
      .limit(180),
  ]);

  if (menusRes.error) {
    throw new Error(`Gagal tarik menu: ${menusRes.error.message}`);
  }
  if (toppingsRes.error) {
    throw new Error(`Gagal tarik topping: ${toppingsRes.error.message}`);
  }
  if (templatesRes.error) {
    throw new Error(
      `Gagal tarik template belanja: ${templatesRes.error.message}`
    );
  }

  // Tabel Tahap 5–9 opsional bila migrasi SQL belum dijalankan di Supabase
  const hasIngredientsData =
    !ingredientsRes.error && Array.isArray(ingredientsRes.data);
  const hasEmployeesData =
    !employeesRes.error && Array.isArray(employeesRes.data);
  const hasKasbonsData = !kasbonsRes.error && Array.isArray(kasbonsRes.data);
  const hasHolidaysData = !holidaysRes.error && Array.isArray(holidaysRes.data);

  let pulled = 0;

  await db.transaction(
    'rw',
    [
      db.menus,
      db.toppings,
      db.ingredients,
      db.expense_templates,
      db.employees,
      db.kasbons,
      db.warung_holidays,
    ],
    async () => {
      if (Array.isArray(menusRes.data)) {
        pulled += await mergeCloudRowsIntoTable('menus', menusRes.data, {
          replaceSynced: replaceLocal,
          preserveMenuStock: preserveKasirStock,
        });
      }

      if (Array.isArray(toppingsRes.data)) {
        pulled += await mergeCloudRowsIntoTable('toppings', toppingsRes.data, {
          replaceSynced: replaceLocal,
        });
      }

      if (hasIngredientsData) {
        pulled += await mergeCloudRowsIntoTable(
          'ingredients',
          ingredientsRes.data,
          { replaceSynced: replaceLocal }
        );
      }

      if (Array.isArray(templatesRes.data)) {
        pulled += await mergeCloudRowsIntoTable(
          'expense_templates',
          templatesRes.data,
          { replaceSynced: replaceLocal }
        );
      }

      if (hasEmployeesData) {
        pulled += await mergeCloudRowsIntoTable(
          'employees',
          employeesRes.data,
          { replaceSynced: replaceLocal }
        );
      }

      if (hasKasbonsData && kasbonsRes.data.length > 0) {
        pulled += await mergeCloudRowsIntoTable('kasbons', kasbonsRes.data);
      }

      if (hasHolidaysData && holidaysRes.data.length > 0) {
        pulled += await mergeCloudRowsIntoTable(
          'warung_holidays',
          holidaysRes.data,
          { dedupeKeyFn: (row) => String(row.date || '') }
        );
      }
    }
  );

  return pulled;
}

/**
 * Menarik data operasional (120 hari terakhir) dari Supabase ke Dexie lokal khusus Pemilik,
 * sehingga Kalender, Rekap, Dompet, Absensi, Gajian & Tagihan di HP Pemilik selalu sinkron
 * dengan input dari HP Kasir.
 */
export async function pullOperationalDataForOwner() {
  if (!isSupabaseConfigured || !supabase) return 0;

  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - 120);
  const sinceIso = sinceDate.toISOString();
  const sinceDateKey = sinceIso.slice(0, 10);

  const [
    txRes,
    txItemsRes,
    expRes,
    closingsRes,
    attRes,
    payrollsRes,
    incomesRes,
    transfersRes,
    billsRes,
  ] = await Promise.all([
    supabase
      .from('transactions')
      .select('*')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(2000),
    supabase
      .from('transaction_items')
      .select('*')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(5000),
    supabase
      .from('expenses')
      .select('*')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(1500),
    supabase
      .from('daily_closings')
      .select('*')
      .gte('date', sinceDateKey)
      .order('date', { ascending: false })
      .limit(150),
    supabase
      .from('attendances')
      .select('*')
      .gte('date', sinceDateKey)
      .order('date', { ascending: false })
      .limit(1500),
    supabase
      .from('payrolls')
      .select('*')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('other_incomes')
      .select('*')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('wallet_transfers')
      .select('*')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('recurring_bills')
      .select('*')
      .order('due_day', { ascending: true })
      .limit(100),
  ]);

  let pulled = 0;

  await db.transaction(
    'rw',
    [
      db.transactions,
      db.transaction_items,
      db.expenses,
      db.daily_closings,
      db.attendances,
      db.payrolls,
      db.other_incomes,
      db.wallet_transfers,
      db.recurring_bills,
    ],
    async () => {
      if (!txRes.error && Array.isArray(txRes.data)) {
        pulled += await mergeCloudRowsIntoTable('transactions', txRes.data);
      }
      if (!txItemsRes.error && Array.isArray(txItemsRes.data)) {
        pulled += await mergeCloudRowsIntoTable(
          'transaction_items',
          txItemsRes.data
        );
      }
      if (!expRes.error && Array.isArray(expRes.data)) {
        pulled += await mergeCloudRowsIntoTable('expenses', expRes.data);
      }
      if (!closingsRes.error && Array.isArray(closingsRes.data)) {
        pulled += await mergeCloudRowsIntoTable(
          'daily_closings',
          closingsRes.data,
          { dedupeKeyFn: (row) => String(row.date || '') }
        );
      }
      if (!attRes.error && Array.isArray(attRes.data)) {
        pulled += await mergeCloudRowsIntoTable('attendances', attRes.data, {
          dedupeKeyFn: (row) => `${row.employee_id}_${row.date}`,
        });
      }
      if (!payrollsRes.error && Array.isArray(payrollsRes.data)) {
        pulled += await mergeCloudRowsIntoTable('payrolls', payrollsRes.data);
      }
      if (!incomesRes.error && Array.isArray(incomesRes.data)) {
        pulled += await mergeCloudRowsIntoTable(
          'other_incomes',
          incomesRes.data
        );
      }
      if (!transfersRes.error && Array.isArray(transfersRes.data)) {
        pulled += await mergeCloudRowsIntoTable(
          'wallet_transfers',
          transfersRes.data
        );
      }
      if (!billsRes.error && Array.isArray(billsRes.data)) {
        pulled += await mergeCloudRowsIntoTable(
          'recurring_bills',
          billsRes.data
        );
      }
    }
  );

  return pulled;
}

/**
 * Mengirim data pending dari Dexie.js ke Supabase (upsert berdasarkan UUID),
 * menandai lokal menjadi 'synced', lalu menarik pembaruan dari Supabase.
 */
export async function syncNow({ role = 'kasir' } = {}) {
  if (syncState.isSyncing) {
    return {
      ok: false,
      reason: 'busy',
      message: 'Sinkronisasi sedang berjalan...',
    };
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

    // 0. Jika Pemilik sempat menghapus data saat offline, eksekusi penghapusan di cloud dulu
    if (role === 'pemilik') {
      await flushPendingCloudDeletes();
    }

    // 1. Pemilik boleh push perubahan master data & karyawan
    if (role === 'pemilik') {
      pushedCount += await pushPendingTable('ingredients', { optional: true });
      pushedCount += await pushPendingTable('menus');
      pushedCount += await pushPendingTable('toppings');
      pushedCount += await pushPendingTable('expense_templates');
      pushedCount += await pushPendingTable('employees', { optional: true });
    } else {
      // Kasir hanya kirim pembaruan angka stok bahan (UPDATE, bukan UPSERT)
      pushedCount += await pushPendingIngredientStockForKasir();
    }

    // 2. Semua peran push data operasional (urut sesuai foreign key)
    pushedCount += await pushPendingTable('transactions');
    pushedCount += await pushPendingTable('transaction_items');
    pushedCount += await pushPendingTable('expenses');
    pushedCount += await pushPendingTable('daily_closings');
    pushedCount += await pushPendingTable('attendances', { optional: true });
    pushedCount += await pushPendingTable('kasbons', { optional: true });
    pushedCount += await pushPendingTable('other_incomes', { optional: true });
    pushedCount += await pushPendingTable('warung_holidays', {
      onConflict: 'date',
      optional: true,
    });

    if (role === 'pemilik') {
      pushedCount += await pushPendingTable('payrolls', { optional: true });
      pushedCount += await pushPendingTable('wallet_transfers', {
        optional: true,
      });
      pushedCount += await pushPendingTable('recurring_bills', {
        optional: true,
      });
    }

    // 3. Tarik daftar master terbaru dari cloud ke Dexie.js (termasuk penyelarasan penghapusan antar-HP Pemilik)
    let pulledCount = await pullMasterDataFromCloud({
      replaceLocal: true,
      preserveKasirStock: role !== 'pemilik',
    });

    // 4. Khusus Pemilik: tarik juga data operasional terbaru dari HP kasir agar Kalender/Rekap/Dompet/Gajian sinkron
    if (role === 'pemilik') {
      pulledCount += await pullOperationalDataForOwner();
    }

    const nowIso = new Date().toISOString();
    writeLastSyncedAt(nowIso);

    const message =
      pushedCount > 0
        ? `Sinkron selesai: ${pushedCount} data terkirim & catatan terbaru diperbarui.`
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
 * Menghapus 1 record di cloud Supabase (dipakai saat Pemilik menghapus menu/topping/belanja/libur).
 * Jika sedang offline atau gagal jaringan, otomatis masuk antrean hapus offline agar
 * record tidak muncul kembali saat sinkronisasi berikutnya.
 */
export async function deleteCloudRecord(tableName, id) {
  if (!tableName || !id) return false;
  if (!isSupabaseConfigured || !supabase) return true;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueuePendingDelete(tableName, id);
    return false;
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return false;

    const { error } = await supabase.from(tableName).delete().eq('id', id);
    if (error) {
      enqueuePendingDelete(tableName, id);
      return false;
    }
    return true;
  } catch {
    enqueuePendingDelete(tableName, id);
    return false;
  }
}

/**
 * Mengosongkan seluruh isi satu tabel master di Supabase (khusus Pemilik: menus / toppings / expense_templates).
 * Tidak mempengaruhi riwayat transaksi maupun catatan pengeluaran yang sudah tersimpan.
 */
export async function clearCloudTable(tableName) {
  const allowed = ['menus', 'toppings', 'ingredients', 'expense_templates'];
  if (!allowed.includes(tableName)) return false;
  if (!isSupabaseConfigured || !supabase) return true;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return false;

    const { error } = await supabase
      .from(tableName)
      .delete()
      .not('id', 'is', null);

    if (error) return false;

    // Bersihkan juga antrean hapus offline untuk tabel ini karena sudah kosong di cloud
    const remaining = readPendingDeletes().filter(
      (entry) => entry.tableName !== tableName
    );
    writePendingDeletes(remaining);
    return true;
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

  const [txRes, expRes, otherIncRes, ingRes] = await Promise.all([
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
    supabase
      .from('other_incomes')
      .select('*')
      .gte('created_at', startOfDay)
      .lte('created_at', endOfDay),
    supabase
      .from('ingredients')
      .select('*')
      .order('sort_order', { ascending: true }),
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
  const otherIncomes =
    !otherIncRes.error && Array.isArray(otherIncRes.data)
      ? otherIncRes.data
      : [];
  const ingredients =
    !ingRes.error && Array.isArray(ingRes.data) ? ingRes.data : [];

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

  let otherIncomeRevenueToday = 0;
  for (const inc of otherIncomes) {
    if (inc.category !== 'modal') {
      otherIncomeRevenueToday += Number(inc.amount) || 0;
    }
  }

  const netCash =
    totalSales + otherIncomeRevenueToday - (totalExpenses - priveExpenses);
  const fetchedAt = new Date().toISOString();

  return {
    ok: true,
    fetchedAt,
    transactions,
    expenses,
    ingredients,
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
      otherIncomeRevenueToday,
      netCash,
    },
  };
}
