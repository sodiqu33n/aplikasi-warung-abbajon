import {
  db,
  createOperationalRecord,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  ORDER_TYPES,
  PAYMENT_METHODS,
  SYNC_STATUS,
  TRANSACTION_STATUS,
} from './db';

export const TAKEAWAY_FEE_AMOUNT = 1000;

/**
 * Mengecek apakah ISO timestamp berada pada hari lokal yang sama (aman untuk WIB/WITA/WIT).
 */
export function isSameLocalDay(isoString, referenceDate = new Date()) {
  if (!isoString) return false;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return false;
  return (
    date.getFullYear() === referenceDate.getFullYear() &&
    date.getMonth() === referenceDate.getMonth() &&
    date.getDate() === referenceDate.getDate()
  );
}

/**
 * Mengurai kolom toppings_json secara aman menjadi array topping.
 */
export function parseToppingsJson(toppingsJson) {
  if (!toppingsJson) return [];
  if (Array.isArray(toppingsJson)) return toppingsJson;
  try {
    const parsed = JSON.parse(toppingsJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Menyimpan transaksi penjualan dan seluruh baris itemnya secara atomik ke Dexie.js.
 * Semua record memakai UUID v4 dan sync_status: 'pending'.
 */
export async function saveTransaction({
  orderType = ORDER_TYPES.DINE_IN,
  includeTakeawayFee = false,
  paymentMethod = PAYMENT_METHODS.CASH,
  cashReceived = 0,
  items = [],
  cashierId = 'kasir_lokal',
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Keranjang pesanan masih kosong.');
  }

  const itemsTotal = items.reduce(
    (sum, item) => sum + Math.round(Number(item.subtotal) || 0),
    0
  );
  const takeawayFee =
    orderType === ORDER_TYPES.TAKEAWAY && includeTakeawayFee
      ? TAKEAWAY_FEE_AMOUNT
      : 0;
  const totalAmount = itemsTotal + takeawayFee;

  let finalCashReceived = totalAmount;
  let changeAmount = 0;

  if (paymentMethod === PAYMENT_METHODS.CASH) {
    finalCashReceived = Math.round(Number(cashReceived) || 0);
    if (finalCashReceived < totalAmount) {
      throw new Error('Uang yang diterima masih kurang dari total pesanan.');
    }
    changeAmount = finalCashReceived - totalAmount;
  }

  const txRecord = createOperationalRecord({
    order_type: orderType,
    payment_method: paymentMethod,
    total_amount: totalAmount,
    cash_received: finalCashReceived,
    change_amount: changeAmount,
    status: TRANSACTION_STATUS.COMPLETED,
    void_reason: null,
    cashier_id: cashierId,
    takeaway_fee: takeawayFee,
    sync_status: SYNC_STATUS.PENDING,
  });

  const itemRecords = items.map((item) =>
    createOperationalRecord({
      transaction_id: txRecord.id,
      menu_id: item.menuId,
      menu_name: item.menuName,
      base_price: Math.round(Number(item.basePrice) || 0),
      toppings_json: JSON.stringify(item.toppings || []),
      qty: Math.max(1, Math.round(Number(item.qty) || 1)),
      subtotal: Math.round(Number(item.subtotal) || 0),
      sync_status: SYNC_STATUS.PENDING,
    })
  );

  await db.transaction('rw', [db.transactions, db.transaction_items], async () => {
    await db.transactions.add(txRecord);
    await db.transaction_items.bulkAdd(itemRecords);
  });

  return {
    transaction: txRecord,
    items: itemRecords,
  };
}

/**
 * Menyimpan catatan belanja pasar / pengeluaran warung ke tabel expenses di Dexie.js.
 */
export async function saveExpense({
  itemName,
  category = EXPENSE_CATEGORIES.BAHAN,
  amount,
  source = EXPENSE_SOURCES.LACI,
  kasbonName = '',
  notes = '',
}) {
  const cleanName = String(itemName || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);
  const cleanKasbonName = String(kasbonName || '').trim();
  const cleanNotes = String(notes || '').trim();

  if (!cleanName) {
    throw new Error('Nama barang atau keperluan belum diisi.');
  }
  if (cleanAmount <= 0) {
    throw new Error('Nominal pengeluaran harus lebih dari Rp 0.');
  }
  if (category === EXPENSE_CATEGORIES.KASBON && !cleanKasbonName) {
    throw new Error('Nama orang yang kasbon wajib diisi.');
  }

  let combinedNotes = cleanNotes;
  if (category === EXPENSE_CATEGORIES.KASBON) {
    combinedNotes = cleanNotes
      ? `Kasbon: ${cleanKasbonName} — ${cleanNotes}`
      : `Kasbon: ${cleanKasbonName}`;
  }

  const expenseRecord = createOperationalRecord({
    item_name: cleanName,
    category,
    amount: cleanAmount,
    source,
    notes: combinedNotes,
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.expenses.add(expenseRecord);
  return expenseRecord;
}

/**
 * Mengambil daftar transaksi hari ini lengkap dengan item pesanannya (terbaru di atas).
 */
export async function getTodayTransactionsWithItems(referenceDate = new Date()) {
  const allTransactions = await db.transactions.toArray();
  const todayTransactions = allTransactions
    .filter((tx) => isSameLocalDay(tx.created_at, referenceDate))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  if (todayTransactions.length === 0) return [];

  const txIds = todayTransactions.map((tx) => tx.id);
  const allItems = await db.transaction_items
    .where('transaction_id')
    .anyOf(txIds)
    .toArray();

  const itemsByTx = new Map();
  for (const item of allItems) {
    const list = itemsByTx.get(item.transaction_id) || [];
    list.push({
      ...item,
      toppings: parseToppingsJson(item.toppings_json),
    });
    itemsByTx.set(item.transaction_id, list);
  }

  return todayTransactions.map((tx) => ({
    ...tx,
    items: itemsByTx.get(tx.id) || [],
  }));
}

/**
 * Mengambil daftar belanja & pengeluaran hari ini (terbaru di atas).
 */
export async function getTodayExpenses(referenceDate = new Date()) {
  const allExpenses = await db.expenses.toArray();
  return allExpenses
    .filter((exp) => isSameLocalDay(exp.created_at, referenceDate))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

/**
 * Menghitung ringkasan keuangan harian secara live dari IndexedDB.
 */
export async function getTodaySummary(referenceDate = new Date()) {
  const [allTransactions, allExpenses] = await Promise.all([
    db.transactions.toArray(),
    db.expenses.toArray(),
  ]);

  const todayCompletedTx = allTransactions.filter(
    (tx) =>
      isSameLocalDay(tx.created_at, referenceDate) &&
      tx.status !== TRANSACTION_STATUS.VOIDED
  );

  const todayExpenses = allExpenses.filter((exp) =>
    isSameLocalDay(exp.created_at, referenceDate)
  );

  let totalSales = 0;
  let cashSales = 0;
  let qrisSales = 0;
  let ojolSales = 0;

  for (const tx of todayCompletedTx) {
    const amount = Number(tx.total_amount) || 0;
    totalSales += amount;
    if (tx.payment_method === PAYMENT_METHODS.CASH) {
      cashSales += amount;
    } else if (tx.payment_method === PAYMENT_METHODS.QRIS) {
      qrisSales += amount;
    } else if (tx.payment_method === PAYMENT_METHODS.OJOL) {
      ojolSales += amount;
    }
  }

  let totalExpenses = 0;
  let laciExpenses = 0;
  let transferExpenses = 0;
  let priveExpenses = 0;
  let kasbonExpenses = 0;

  for (const exp of todayExpenses) {
    const amount = Number(exp.amount) || 0;
    totalExpenses += amount;
    if (exp.source === EXPENSE_SOURCES.LACI) {
      laciExpenses += amount;
    } else {
      transferExpenses += amount;
    }
    if (exp.category === EXPENSE_CATEGORIES.PRIVE) {
      priveExpenses += amount;
    } else if (exp.category === EXPENSE_CATEGORIES.KASBON) {
      kasbonExpenses += amount;
    }
  }

  const nonCashSales = qrisSales + ojolSales;
  const warungExpenses = totalExpenses - priveExpenses;
  const netCash = totalSales - warungExpenses;

  return {
    transactionCount: todayCompletedTx.length,
    expenseCount: todayExpenses.length,
    totalSales,
    cashSales,
    qrisSales,
    ojolSales,
    nonCashSales,
    totalExpenses,
    laciExpenses,
    transferExpenses,
    priveExpenses,
    kasbonExpenses,
    warungExpenses,
    netCash,
  };
}
