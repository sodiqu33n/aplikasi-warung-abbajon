import {
  db,
  createOperationalRecord,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  KASBON_BORROWER_TYPES,
  KASBON_STATUS,
  ORDER_TYPES,
  PAYMENT_METHODS,
  SYNC_STATUS,
  TRANSACTION_STATUS,
  WALLET_TYPES,
} from './db';

export const TAKEAWAY_FEE_AMOUNT = 1000;

/**
 * Mengembalikan string tanggal lokal format YYYY-MM-DD (aman untuk WIB/WITA/WIT).
 */
export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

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

  await db.transaction(
    'rw',
    [db.transactions, db.transaction_items, db.menus],
    async () => {
      await db.transactions.add(txRecord);
      await db.transaction_items.bulkAdd(itemRecords);

      // Kurangi stok porsi harian otomatis bila menu menggunakan stok harian (daily_stock != null).
      // Pertahankan sync_status lama agar HP Kasir tidak macet di status "Menunggu Sinkron"
      // karena kebijakan keamanan melarang Kasir mengubah tabel master menus di cloud.
      for (const item of itemRecords) {
        if (!item.menu_id) continue;
        const menu = await db.menus.get(item.menu_id);
        if (menu && typeof menu.daily_stock === 'number') {
          const nextStock = Math.max(0, menu.daily_stock - item.qty);
          await db.menus.update(menu.id, {
            daily_stock: nextStock,
            updated_at: new Date().toISOString(),
            sync_status: menu.sync_status || SYNC_STATUS.SYNCED,
          });
        }
      }
    }
  );

  return {
    transaction: txRecord,
    items: itemRecords,
  };
}

/**
 * Menyimpan catatan belanja pasar / pengeluaran warung ke tabel expenses di Dexie.js.
 * Jika kategori 'kasbon', otomatis juga membuat entri di Buku Kasbon (tabel kasbons).
 */
export async function saveExpense({
  itemName,
  category = EXPENSE_CATEGORIES.BAHAN,
  amount,
  source = EXPENSE_SOURCES.LACI,
  kasbonName = '',
  kasbonBorrowerType = KASBON_BORROWER_TYPES.PELANGGAN,
  kasbonEmployeeId = null,
  qtyNote = '',
  receiptPhoto = '',
  notes = '',
}) {
  const cleanName = String(itemName || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);
  const cleanKasbonName = String(kasbonName || '').trim();
  const cleanQtyNote = String(qtyNote || '').trim();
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

  let combinedNotes = [cleanQtyNote, cleanNotes].filter(Boolean).join(' — ');
  if (category === EXPENSE_CATEGORIES.KASBON) {
    combinedNotes = combinedNotes
      ? `Kasbon: ${cleanKasbonName} — ${combinedNotes}`
      : `Kasbon: ${cleanKasbonName}`;
  }

  const expenseRecord = createOperationalRecord({
    item_name: cleanName,
    category,
    amount: cleanAmount,
    source,
    qty_note: cleanQtyNote,
    receipt_photo: receiptPhoto || '',
    status: TRANSACTION_STATUS.COMPLETED,
    void_reason: null,
    notes: combinedNotes,
    sync_status: SYNC_STATUS.PENDING,
  });

  if (category === EXPENSE_CATEGORIES.KASBON) {
    const kasbonRecord = createOperationalRecord({
      borrower_type: kasbonBorrowerType,
      employee_id:
        kasbonBorrowerType === KASBON_BORROWER_TYPES.KARYAWAN
          ? kasbonEmployeeId || null
          : null,
      borrower_name: cleanKasbonName,
      amount: cleanAmount,
      paid_amount: 0,
      status: KASBON_STATUS.BELUM_LUNAS,
      source,
      repayment_source: null,
      expense_id: expenseRecord.id,
      notes: cleanNotes,
      paid_at: null,
      sync_status: SYNC_STATUS.PENDING,
    });

    await db.transaction('rw', [db.expenses, db.kasbons], async () => {
      await db.expenses.add(expenseRecord);
      await db.kasbons.add(kasbonRecord);
    });
    return expenseRecord;
  }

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
  const [
    allTransactions,
    allExpenses,
    allKasbons,
    allOtherIncomes,
    allTransfers,
  ] = await Promise.all([
    db.transactions.toArray(),
    db.expenses.toArray(),
    db.kasbons.toArray(),
    db.other_incomes.toArray(),
    db.wallet_transfers.toArray(),
  ]);

  const todayAllTx = allTransactions.filter((tx) =>
    isSameLocalDay(tx.created_at, referenceDate)
  );

  const todayCompletedTx = todayAllTx.filter(
    (tx) => tx.status !== TRANSACTION_STATUS.VOIDED
  );

  const todayVoidedTx = todayAllTx.filter(
    (tx) => tx.status === TRANSACTION_STATUS.VOIDED
  );

  const todayExpenses = allExpenses.filter(
    (exp) =>
      isSameLocalDay(exp.created_at, referenceDate) &&
      exp.status !== TRANSACTION_STATUS.VOIDED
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

  const voidedTotal = todayVoidedTx.reduce(
    (sum, tx) => sum + (Number(tx.total_amount) || 0),
    0
  );

  let totalExpenses = 0;
  let laciExpenses = 0;
  let transferExpenses = 0;
  let bahanExpenses = 0;
  let operasionalExpenses = 0;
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
    if (exp.category === EXPENSE_CATEGORIES.BAHAN) {
      bahanExpenses += amount;
    } else if (exp.category === EXPENSE_CATEGORIES.OPERASIONAL) {
      operasionalExpenses += amount;
    } else if (exp.category === EXPENSE_CATEGORIES.PRIVE) {
      priveExpenses += amount;
    } else if (exp.category === EXPENSE_CATEGORIES.KASBON) {
      kasbonExpenses += amount;
    }
  }

  const nonCashSales = qrisSales + ojolSales;
  const warungExpenses = totalExpenses - priveExpenses;
  const netCash = totalSales - warungExpenses;

  const laciKasbonRepayments = allKasbons
    .filter(
      (k) =>
        k.status === KASBON_STATUS.LUNAS &&
        k.repayment_source === EXPENSE_SOURCES.LACI &&
        isSameLocalDay(k.paid_at, referenceDate)
    )
    .reduce((sum, k) => sum + (Number(k.paid_amount ?? k.amount) || 0), 0);

  let laciOtherIncomes = 0;
  let otherIncomeRevenueToday = 0;
  for (const inc of allOtherIncomes) {
    if (!isSameLocalDay(inc.created_at, referenceDate)) continue;
    const amt = Number(inc.amount) || 0;
    if (inc.source === EXPENSE_SOURCES.LACI) laciOtherIncomes += amt;
    if (inc.category !== 'modal') otherIncomeRevenueToday += amt;
  }

  let laciTransferDelta = 0;
  for (const tr of allTransfers) {
    if (!isSameLocalDay(tr.created_at, referenceDate)) continue;
    const amt = Number(tr.amount) || 0;
    if (tr.to_wallet === WALLET_TYPES.LACI) laciTransferDelta += amt;
    if (tr.from_wallet === WALLET_TYPES.LACI) laciTransferDelta -= amt;
  }

  return {
    transactionCount: todayCompletedTx.length,
    voidedCount: todayVoidedTx.length,
    voidedTotal,
    expenseCount: todayExpenses.length,
    totalSales,
    cashSales,
    qrisSales,
    ojolSales,
    nonCashSales,
    totalExpenses,
    laciExpenses,
    transferExpenses,
    bahanExpenses,
    operasionalExpenses,
    priveExpenses,
    kasbonExpenses,
    laciKasbonRepayments,
    laciOtherIncomes,
    otherIncomeRevenueToday,
    laciTransferDelta,
    warungExpenses,
    netCash: netCash + otherIncomeRevenueToday,
  };
}

/**
 * Membatalkan transaksi tanpa menghapus data (status menjadi 'voided' dengan alasan wajib).
 */
export async function voidTransaction({ transactionId, reason }) {
  const cleanReason = String(reason || '').trim();
  if (!transactionId) {
    throw new Error('Transaksi tidak ditemukan.');
  }
  if (!cleanReason) {
    throw new Error('Alasan pembatalan wajib diisi.');
  }

  const existing = await db.transactions.get(transactionId);
  if (!existing) {
    throw new Error('Data transaksi tidak ditemukan di HP ini.');
  }
  if (existing.status === TRANSACTION_STATUS.VOIDED) {
    throw new Error('Transaksi ini sudah pernah dibatalkan.');
  }

  await db.transaction(
    'rw',
    [db.transactions, db.transaction_items, db.menus],
    async () => {
      await db.transactions.update(transactionId, {
        status: TRANSACTION_STATUS.VOIDED,
        void_reason: cleanReason,
        updated_at: new Date().toISOString(),
        sync_status: SYNC_STATUS.PENDING,
      });

      // Kembalikan stok porsi harian otomatis bila menu memakai daily_stock
      const items = await db.transaction_items
        .where('transaction_id')
        .equals(transactionId)
        .toArray();
      for (const item of items) {
        if (!item.menu_id) continue;
        const menu = await db.menus.get(item.menu_id);
        if (menu && typeof menu.daily_stock === 'number') {
          await db.menus.update(menu.id, {
            daily_stock: menu.daily_stock + (Number(item.qty) || 0),
            updated_at: new Date().toISOString(),
            sync_status: menu.sync_status || SYNC_STATUS.SYNCED,
          });
        }
      }
    }
  );

  return db.transactions.get(transactionId);
}

/**
 * Membatalkan catatan belanja tanpa menghapus data (status menjadi 'voided' dengan alasan wajib).
 * Jika pengeluaran adalah Kasbon, otomatis menutup catatan kasbon terkait agar tidak menjadi utang hantu.
 */
export async function voidExpense({ expenseId, reason }) {
  const cleanReason = String(reason || '').trim();
  if (!expenseId) throw new Error('Catatan belanja tidak ditemukan.');
  if (!cleanReason) throw new Error('Alasan pembatalan wajib diisi.');

  const existing = await db.expenses.get(expenseId);
  if (!existing) throw new Error('Data belanja tidak ditemukan di HP ini.');
  if (existing.status === TRANSACTION_STATUS.VOIDED) {
    throw new Error('Catatan belanja ini sudah pernah dibatalkan.');
  }

  const now = new Date().toISOString();

  await db.transaction('rw', [db.expenses, db.kasbons], async () => {
    await db.expenses.update(expenseId, {
      status: TRANSACTION_STATUS.VOIDED,
      void_reason: cleanReason,
      updated_at: now,
      sync_status: SYNC_STATUS.PENDING,
    });

    // Tutup kasbon berpasangan (paid_amount: 0, repayment_source: null) agar tidak terhitung utang
    // maupun menambah kas laci/bank, dan tetap lolos izin RLS untuk peran Kasir.
    const linkedKasbons = (await db.kasbons.toArray()).filter(
      (k) => k.expense_id === expenseId
    );
    for (const k of linkedKasbons) {
      await db.kasbons.update(k.id, {
        status: KASBON_STATUS.LUNAS,
        paid_amount: 0,
        repayment_source: null,
        paid_at: null,
        notes: `[BATAL] ${cleanReason}${k.notes ? ` — ${k.notes}` : ''}`,
        updated_at: now,
        sync_status: SYNC_STATUS.PENDING,
      });
    }
  });

  return db.expenses.get(expenseId);
}

/**
 * Mengatur stok porsi harian sebuah menu (null/kosong = tanpa batas).
 * Pada perangkat Kasir, markPending diset false agar tidak memacetkan indikator sync.
 */
export async function setMenuDailyStock({
  menuId,
  dailyStock,
  markPending = true,
}) {
  if (!menuId) throw new Error('Menu tidak ditemukan.');
  const existing = await db.menus.get(menuId);
  if (!existing) throw new Error('Menu tidak ditemukan.');

  const value =
    dailyStock === '' || dailyStock === null || dailyStock === undefined
      ? null
      : Math.max(0, Math.round(Number(dailyStock) || 0));

  await db.menus.update(menuId, {
    daily_stock: value,
    updated_at: new Date().toISOString(),
    sync_status: markPending
      ? SYNC_STATUS.PENDING
      : existing.sync_status || SYNC_STATUS.SYNCED,
  });
  return db.menus.get(menuId);
}

/**
 * Menyimpan atau memperbarui catatan Tutup Warung hari ini ke tabel daily_closings.
 */
export async function saveDailyClosing({
  dateKey = getLocalDateKey(),
  openingCash = 0,
  expectedCash = 0,
  actualCash = 0,
  totalSales = 0,
  totalExpenses = 0,
  netCash = 0,
}) {
  const cleanOpening = Math.max(0, Math.round(Number(openingCash) || 0));
  const cleanExpected = Math.round(Number(expectedCash) || 0);
  const cleanActual = Math.max(0, Math.round(Number(actualCash) || 0));
  const discrepancy = cleanActual - cleanExpected;

  const existingForDate = await db.daily_closings
    .where('date')
    .equals(dateKey)
    .first();

  if (existingForDate) {
    await db.daily_closings.update(existingForDate.id, {
      opening_cash: cleanOpening,
      expected_cash: cleanExpected,
      actual_cash: cleanActual,
      discrepancy,
      total_sales: Math.round(Number(totalSales) || 0),
      total_expenses: Math.round(Number(totalExpenses) || 0),
      net_cash: Math.round(Number(netCash) || 0),
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    return db.daily_closings.get(existingForDate.id);
  }

  const record = createOperationalRecord({
    date: dateKey,
    opening_cash: cleanOpening,
    expected_cash: cleanExpected,
    actual_cash: cleanActual,
    discrepancy,
    total_sales: Math.round(Number(totalSales) || 0),
    total_expenses: Math.round(Number(totalExpenses) || 0),
    net_cash: Math.round(Number(netCash) || 0),
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.daily_closings.add(record);
  return record;
}

/**
 * Mengambil catatan Tutup Warung untuk hari ini (jika sudah pernah disimpan).
 */
export async function getTodayDailyClosing(referenceDate = new Date()) {
  const dateKey = getLocalDateKey(referenceDate);
  return (await db.daily_closings.where('date').equals(dateKey).first()) || null;
}

/**
 * Mengambil daftar riwayat Tutup Warung terbaru (terbaru di atas).
 */
export async function getRecentDailyClosings(limit = 7) {
  const all = await db.daily_closings.toArray();
  return all
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, limit);
}

/**
 * Tambah atau perbarui daftar menu (khusus Pemilik).
 */
export async function upsertMenuItem({
  id,
  name,
  category,
  price,
  icon = '',
  image_url = '',
  is_active = true,
}) {
  const cleanName = String(name || '').trim();
  const cleanPrice = Math.max(0, Math.round(Number(price) || 0));
  if (!cleanName) throw new Error('Nama menu wajib diisi.');

  if (id) {
    await db.menus.update(id, {
      name: cleanName,
      category,
      price: cleanPrice,
      icon: String(icon || ''),
      image_url: String(image_url || ''),
      is_active: Boolean(is_active),
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    return db.menus.get(id);
  }

  const all = await db.menus.toArray();
  const duplicate = all.find(
    (m) => String(m.name || '').trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Menu "${cleanName}" sudah ada di daftar.`);
  }
  const maxOrder = all.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0);
  const record = createOperationalRecord({
    name: cleanName,
    category,
    price: cleanPrice,
    icon: String(icon || ''),
    image_url: String(image_url || ''),
    is_active: Boolean(is_active),
    sort_order: maxOrder + 1,
    sync_status: SYNC_STATUS.PENDING,
  });
  await db.menus.add(record);
  return record;
}

export async function deleteMenuItem(id) {
  if (!id) return;
  await db.menus.delete(id);
}

/**
 * Tambah atau perbarui topping (khusus Pemilik).
 */
export async function upsertToppingItem({
  id,
  name,
  price,
  is_active = true,
}) {
  const cleanName = String(name || '').trim();
  const cleanPrice = Math.max(0, Math.round(Number(price) || 0));
  if (!cleanName) throw new Error('Nama topping wajib diisi.');

  if (id) {
    await db.toppings.update(id, {
      name: cleanName,
      price: cleanPrice,
      is_active: Boolean(is_active),
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    return db.toppings.get(id);
  }

  const all = await db.toppings.toArray();
  const duplicate = all.find(
    (t) => String(t.name || '').trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Topping "${cleanName}" sudah ada di daftar.`);
  }
  const maxOrder = all.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0);
  const record = createOperationalRecord({
    name: cleanName,
    price: cleanPrice,
    is_active: Boolean(is_active),
    sort_order: maxOrder + 1,
    sync_status: SYNC_STATUS.PENDING,
  });
  await db.toppings.add(record);
  return record;
}

export async function deleteToppingItem(id) {
  if (!id) return;
  await db.toppings.delete(id);
}

/**
 * Tambah atau perbarui template belanja pasar (khusus Pemilik).
 */
export async function upsertExpenseTemplateItem({
  id,
  name,
  default_category = EXPENSE_CATEGORIES.BAHAN,
  icon = '',
  image_url = '',
  is_active = true,
}) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Nama item belanja wajib diisi.');

  if (id) {
    await db.expense_templates.update(id, {
      name: cleanName,
      default_category,
      icon: String(icon || ''),
      image_url: String(image_url || ''),
      is_active: Boolean(is_active),
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    return db.expense_templates.get(id);
  }

  const all = await db.expense_templates.toArray();
  const duplicate = all.find(
    (t) => String(t.name || '').trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Item belanja "${cleanName}" sudah ada di daftar.`);
  }
  const maxOrder = all.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0);
  const record = createOperationalRecord({
    name: cleanName,
    default_category,
    icon: String(icon || ''),
    image_url: String(image_url || ''),
    is_active: Boolean(is_active),
    sort_order: maxOrder + 1,
    sync_status: SYNC_STATUS.PENDING,
  });
  await db.expense_templates.add(record);
  return record;
}

export async function deleteExpenseTemplateItem(id) {
  if (!id) return;
  await db.expense_templates.delete(id);
}

/**
 * Mengosongkan seluruh isi satu tabel master di Dexie lokal (menus / toppings / expense_templates).
 */
export async function clearMasterTable(tableName) {
  const allowed = ['menus', 'toppings', 'expense_templates'];
  if (!allowed.includes(tableName)) return;
  await db.table(tableName).clear();
}

/**
 * Menukar urutan tampil dua item pada tabel master (menus / toppings / expense_templates).
 */
export async function swapMasterSortOrder(tableName, itemA, itemB) {
  if (!itemA || !itemB) return;
  const table = db.table(tableName);
  const orderA = Number(itemA.sort_order) || 0;
  const orderB = Number(itemB.sort_order) || 0;
  const finalA = orderA === orderB ? orderB + 1 : orderB;
  const finalB = orderA === orderB ? orderA : orderA;
  const now = new Date().toISOString();

  await db.transaction('rw', table, async () => {
    await table.update(itemA.id, {
      sort_order: finalA,
      updated_at: now,
      sync_status: SYNC_STATUS.PENDING,
    });
    await table.update(itemB.id, {
      sort_order: finalB,
      updated_at: now,
      sync_status: SYNC_STATUS.PENDING,
    });
  });
}

/**
 * Mengubah catatan belanja (khusus Pemilik) sekaligus menyelaraskan kasbon terkait jika ada.
 */
export async function updateExpenseItem({
  id,
  itemName,
  category,
  amount,
  source,
  kasbonName = '',
  kasbonBorrowerType = KASBON_BORROWER_TYPES.PELANGGAN,
  kasbonEmployeeId = null,
  qtyNote = '',
  receiptPhoto = '',
  notes = '',
}) {
  const cleanName = String(itemName || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);
  const cleanKasbonName = String(kasbonName || '').trim();
  if (!id) throw new Error('Catatan belanja tidak ditemukan.');
  if (!cleanName) throw new Error('Nama barang wajib diisi.');
  if (cleanAmount <= 0) throw new Error('Nominal belanja harus lebih dari Rp 0.');
  if (category === EXPENSE_CATEGORIES.KASBON && !cleanKasbonName) {
    throw new Error('Nama orang yang kasbon wajib diisi.');
  }

  const cleanQtyNote = String(qtyNote || '').trim();
  const cleanNotes = String(notes || '').trim();

  let combinedNotes = [cleanQtyNote, cleanNotes].filter(Boolean).join(' — ');
  if (category === EXPENSE_CATEGORIES.KASBON) {
    combinedNotes = combinedNotes
      ? `Kasbon: ${cleanKasbonName} — ${combinedNotes}`
      : `Kasbon: ${cleanKasbonName}`;
  }

  const now = new Date().toISOString();
  const removedKasbonIds = [];

  await db.transaction('rw', [db.expenses, db.kasbons], async () => {
    await db.expenses.update(id, {
      item_name: cleanName,
      category,
      amount: cleanAmount,
      source,
      qty_note: cleanQtyNote,
      receipt_photo: receiptPhoto || '',
      notes: combinedNotes,
      updated_at: now,
      sync_status: SYNC_STATUS.PENDING,
    });

    const linkedKasbons = (await db.kasbons.toArray()).filter(
      (k) => k.expense_id === id
    );

    if (category === EXPENSE_CATEGORIES.KASBON) {
      if (linkedKasbons.length > 0) {
        const primary = linkedKasbons[0];
        const nextPaid = Math.min(
          Number(primary.paid_amount) || 0,
          cleanAmount
        );
        await db.kasbons.update(primary.id, {
          borrower_type: kasbonBorrowerType,
          employee_id:
            kasbonBorrowerType === KASBON_BORROWER_TYPES.KARYAWAN
              ? kasbonEmployeeId || null
              : null,
          borrower_name: cleanKasbonName,
          amount: cleanAmount,
          paid_amount: nextPaid,
          status:
            nextPaid >= cleanAmount && primary.status === KASBON_STATUS.LUNAS
              ? KASBON_STATUS.LUNAS
              : KASBON_STATUS.BELUM_LUNAS,
          source,
          notes: cleanNotes,
          updated_at: now,
          sync_status: SYNC_STATUS.PENDING,
        });
      } else {
        await db.kasbons.add(
          createOperationalRecord({
            borrower_type: kasbonBorrowerType,
            employee_id:
              kasbonBorrowerType === KASBON_BORROWER_TYPES.KARYAWAN
                ? kasbonEmployeeId || null
                : null,
            borrower_name: cleanKasbonName,
            amount: cleanAmount,
            paid_amount: 0,
            status: KASBON_STATUS.BELUM_LUNAS,
            source,
            repayment_source: null,
            expense_id: id,
            notes: cleanNotes,
            paid_at: null,
            sync_status: SYNC_STATUS.PENDING,
          })
        );
      }
    } else if (linkedKasbons.length > 0) {
      // Kategori diubah dari kasbon ke kategori lain -> hapus catatan kasbon terkait
      for (const k of linkedKasbons) {
        await db.kasbons.delete(k.id);
        removedKasbonIds.push(k.id);
      }
    }
  });

  const updated = await db.expenses.get(id);
  return { ...updated, removedKasbonIds };
}

/**
 * Menghapus catatan belanja secara permanen (khusus Pemilik) beserta kasbon terkaitnya.
 * Mengembalikan daftar ID kasbon yang ikut terhapus agar juga dihapus di cloud.
 */
export async function deleteExpenseItem(id) {
  if (!id) return { removedKasbonIds: [] };
  const removedKasbonIds = [];

  await db.transaction('rw', [db.expenses, db.kasbons], async () => {
    await db.expenses.delete(id);
    const linkedKasbons = (await db.kasbons.toArray()).filter(
      (k) => k.expense_id === id
    );
    for (const k of linkedKasbons) {
      await db.kasbons.delete(k.id);
      removedKasbonIds.push(k.id);
    }
  });

  return { removedKasbonIds };
}

/**
 * Mengambil riwayat belanja berdasarkan filter periode ('today' | '7days' | 'month' | 'all').
 */
export async function getExpensesByPeriod(period = 'today', referenceDate = new Date()) {
  const all = await db.expenses.toArray();
  const sorted = all.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  if (period === 'all') return sorted;

  const todayKey = getLocalDateKey(referenceDate);
  if (period === 'today') {
    return sorted.filter((exp) => isSameLocalDay(exp.created_at, referenceDate));
  }

  let minKey = todayKey;
  if (period === '7days') {
    const d = new Date(referenceDate);
    d.setDate(d.getDate() - 6);
    minKey = getLocalDateKey(d);
  } else if (period === 'month') {
    minKey = getLocalDateKey(
      new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1)
    );
  }

  return sorted.filter((exp) => {
    const d = new Date(exp.created_at);
    if (Number.isNaN(d.getTime())) return false;
    return getLocalDateKey(d) >= minKey;
  });
}
