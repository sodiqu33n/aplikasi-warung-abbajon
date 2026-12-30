import { v4 as uuidv4 } from 'uuid';
import {
  createOperationalRecord,
  db,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  KASBON_STATUS,
  OTHER_INCOME_CATEGORIES,
  PAYMENT_METHODS,
  SYNC_STATUS,
  TRANSACTION_STATUS,
  WALLET_TYPES,
} from './db';
import { getLocalDateKey } from './operations';

const OJOL_COMMISSION_KEY = 'abbajon_ojol_commission_pct';

export function getOjolCommissionPercent() {
  if (typeof window === 'undefined') return 20;
  try {
    const raw = window.localStorage.getItem(OJOL_COMMISSION_KEY);
    if (raw === null) return 20;
    const num = Number(raw);
    if (Number.isNaN(num)) return 20;
    return Math.min(50, Math.max(0, Math.round(num)));
  } catch {
    return 20;
  }
}

export function setOjolCommissionPercent(pct) {
  const clean = Math.min(50, Math.max(0, Math.round(Number(pct) || 0)));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(OJOL_COMMISSION_KEY, String(clean));
    } catch {
      // Abaikan jika localStorage terbatas
    }
  }
  return clean;
}

export function getLocalMonthKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function getRecordLocalDateKey(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return getLocalDateKey(d);
}

// ============================================================================
// 1. OPEN BILL / BAYAR NANTI (CATAT MEJA / NAMA PEMBELI)
// ============================================================================
export async function saveOpenBill({
  id = null,
  label,
  orderType,
  includeTakeawayFee = false,
  items = [],
  totalAmount = 0,
}) {
  const cleanLabel = String(label || '').trim() || 'Meja Tanpa Nama';
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Pesanan masih kosong.');
  }

  const now = new Date().toISOString();
  const existing = id ? await db.open_bills.get(id) : null;
  const record = {
    id: id || uuidv4(),
    label: cleanLabel,
    order_type: orderType,
    include_takeaway_fee: Boolean(includeTakeawayFee),
    items_json: JSON.stringify(items),
    total_amount: Math.round(Number(totalAmount) || 0),
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await db.open_bills.put(record);
  return record;
}

export async function getAllOpenBills() {
  const rows = await db.open_bills.toArray();
  return rows
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
    .map((row) => {
      let items = [];
      try {
        const parsed = JSON.parse(row.items_json);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
      return { ...row, items };
    });
}

export async function deleteOpenBill(billId) {
  if (!billId) return;
  await db.open_bills.delete(billId);
}

// ============================================================================
// 2. PEMASUKAN LAIN (BORONGAN / MODAL / LAINNYA)
// ============================================================================
export async function saveOtherIncome({
  title,
  category = OTHER_INCOME_CATEGORIES.BORONGAN,
  amount,
  source = EXPENSE_SOURCES.LACI,
  notes = '',
}) {
  const cleanTitle = String(title || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);
  if (!cleanTitle) throw new Error('Keterangan pemasukan wajib diisi.');
  if (cleanAmount <= 0) throw new Error('Nominal pemasukan harus lebih dari Rp 0.');

  const record = createOperationalRecord({
    title: cleanTitle,
    category,
    amount: cleanAmount,
    source,
    notes: String(notes || '').trim(),
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.other_incomes.add(record);
  return record;
}

export async function getRecentOtherIncomes(limit = 15) {
  const rows = await db.other_incomes.toArray();
  return rows
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);
}

// ============================================================================
// 3. PINDAH SALDO ANTAR KANTONG (SETOR TUNAI / TARIK BANK / CAIR QRIS-OJOL)
// ============================================================================
export async function saveWalletTransfer({
  fromWallet = WALLET_TYPES.LACI,
  toWallet = WALLET_TYPES.TRANSFER,
  amount,
  notes = '',
}) {
  const cleanAmount = Math.round(Number(amount) || 0);
  if (fromWallet === toWallet) {
    throw new Error('Kantong asal dan tujuan tidak boleh sama.');
  }
  if (cleanAmount <= 0) {
    throw new Error('Nominal pindah saldo harus lebih dari Rp 0.');
  }

  const record = createOperationalRecord({
    from_wallet: fromWallet,
    to_wallet: toWallet,
    amount: cleanAmount,
    notes: String(notes || '').trim(),
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.wallet_transfers.add(record);
  return record;
}

export async function getRecentWalletTransfers(limit = 10) {
  const rows = await db.wallet_transfers.toArray();
  return rows
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);
}

// ============================================================================
// 4. TAGIHAN RUTIN BULANAN (SEWA, LISTRIK, AIR, SAMPAH)
// ============================================================================
export async function upsertRecurringBill({
  id = null,
  name,
  amount,
  due_day = 1,
  is_active = true,
}) {
  const cleanName = String(name || '').trim();
  const cleanAmount = Math.max(0, Math.round(Number(amount) || 0));
  const cleanDay = Math.min(31, Math.max(1, Math.round(Number(due_day) || 1)));

  if (!cleanName) throw new Error('Nama tagihan wajib diisi.');

  if (id) {
    await db.recurring_bills.update(id, {
      name: cleanName,
      amount: cleanAmount,
      due_day: cleanDay,
      is_active: Boolean(is_active),
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    return db.recurring_bills.get(id);
  }

  const record = createOperationalRecord({
    name: cleanName,
    amount: cleanAmount,
    due_day: cleanDay,
    last_paid_month: '',
    is_active: Boolean(is_active),
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.recurring_bills.add(record);
  return record;
}

export async function payRecurringBillNow({
  bill,
  amountOverride = null,
  source = EXPENSE_SOURCES.TRANSFER,
}) {
  if (!bill) throw new Error('Tagihan tidak ditemukan.');
  const payAmount = Math.round(
    Number(amountOverride !== null ? amountOverride : bill.amount) || 0
  );
  if (payAmount <= 0) throw new Error('Nominal tagihan harus lebih dari Rp 0.');

  const monthKey = getLocalMonthKey();
  const expenseRecord = createOperationalRecord({
    item_name: `Tagihan ${bill.name}`,
    category: EXPENSE_CATEGORIES.OPERASIONAL,
    amount: payAmount,
    source,
    qty_note: '',
    receipt_photo: '',
    status: TRANSACTION_STATUS.COMPLETED,
    void_reason: null,
    notes: `Tagihan rutin bulan ${monthKey}`,
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.transaction('rw', [db.expenses, db.recurring_bills], async () => {
    await db.expenses.add(expenseRecord);
    await db.recurring_bills.update(bill.id, {
      last_paid_month: monthKey,
      amount: payAmount,
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
  });

  return { expense: expenseRecord, monthKey };
}

export async function getRecurringBills() {
  const rows = await db.recurring_bills.toArray();
  return rows.sort((a, b) => (Number(a.due_day) || 1) - (Number(b.due_day) || 1));
}

// ============================================================================
// 5. SALDO BERJALAN 3 KANTONG DOMPET WARUNG
// ============================================================================
export async function getWalletBalances(ojolCommissionPct = getOjolCommissionPercent()) {
  const [transactions, expenses, kasbons, otherIncomes, transfers] =
    await Promise.all([
      db.transactions.toArray(),
      db.expenses.toArray(),
      db.kasbons.toArray(),
      db.other_incomes.toArray(),
      db.wallet_transfers.toArray(),
    ]);

  let laci = 0;
  let bank = 0;
  let qrisOjol = 0;

  for (const tx of transactions) {
    if (tx.status === TRANSACTION_STATUS.VOIDED) continue;
    const amt = Number(tx.total_amount) || 0;
    if (tx.payment_method === PAYMENT_METHODS.CASH) {
      laci += amt;
    } else if (tx.payment_method === PAYMENT_METHODS.QRIS) {
      qrisOjol += amt;
    } else if (tx.payment_method === PAYMENT_METHODS.OJOL) {
      const netOjol = Math.round(amt * (1 - ojolCommissionPct / 100));
      qrisOjol += netOjol;
    }
  }

  for (const inc of otherIncomes) {
    const amt = Number(inc.amount) || 0;
    if (inc.source === EXPENSE_SOURCES.LACI) laci += amt;
    else bank += amt;
  }

  for (const k of kasbons) {
    if (k.status !== KASBON_STATUS.LUNAS) continue;
    const paid = Number(k.paid_amount ?? k.amount) || 0;
    if (k.repayment_source === EXPENSE_SOURCES.LACI) laci += paid;
    else if (k.repayment_source === EXPENSE_SOURCES.TRANSFER) bank += paid;
  }

  for (const exp of expenses) {
    if (exp.status === TRANSACTION_STATUS.VOIDED) continue;
    const amt = Number(exp.amount) || 0;
    if (exp.source === EXPENSE_SOURCES.LACI) laci -= amt;
    else bank -= amt;
  }

  for (const tr of transfers) {
    const amt = Number(tr.amount) || 0;
    if (tr.from_wallet === WALLET_TYPES.LACI) laci -= amt;
    else if (tr.from_wallet === WALLET_TYPES.TRANSFER) bank -= amt;
    else if (tr.from_wallet === WALLET_TYPES.QRIS_OJOL) qrisOjol -= amt;

    if (tr.to_wallet === WALLET_TYPES.LACI) laci += amt;
    else if (tr.to_wallet === WALLET_TYPES.TRANSFER) bank += amt;
    else if (tr.to_wallet === WALLET_TYPES.QRIS_OJOL) qrisOjol += amt;
  }

  return {
    laci,
    bank,
    qrisOjol,
    totalSaldo: laci + bank + qrisOjol,
  };
}

// ============================================================================
// 6. ANALITIK LAPORAN PERIODE (MINGGUAN / BULANAN / PILIH TANGGAL + GRAFIK + TOP MENU)
// ============================================================================
export async function getPeriodAnalytics({
  startDateKey,
  endDateKey,
  ojolCommissionPct = getOjolCommissionPercent(),
}) {
  const [safeStartKey, safeEndKey] =
    startDateKey && endDateKey && startDateKey > endDateKey
      ? [endDateKey, startDateKey]
      : [startDateKey, endDateKey];

  const [allTx, allItems, allExpenses, allOtherIncomes] = await Promise.all([
    db.transactions.toArray(),
    db.transaction_items.toArray(),
    db.expenses.toArray(),
    db.other_incomes.toArray(),
  ]);

  const txInRange = allTx.filter((tx) => {
    const dk = getRecordLocalDateKey(tx.created_at);
    return dk >= safeStartKey && dk <= safeEndKey;
  });

  const completedTx = txInRange.filter(
    (tx) => tx.status !== TRANSACTION_STATUS.VOIDED
  );
  const completedTxIds = new Set(completedTx.map((tx) => tx.id));

  const expInRange = allExpenses.filter((exp) => {
    if (exp.status === TRANSACTION_STATUS.VOIDED) return false;
    const dk = getRecordLocalDateKey(exp.created_at);
    return dk >= safeStartKey && dk <= safeEndKey;
  });

  const otherInRange = allOtherIncomes.filter((inc) => {
    const dk = getRecordLocalDateKey(inc.created_at);
    return dk >= safeStartKey && dk <= safeEndKey;
  });

  let cashSales = 0;
  let qrisSales = 0;
  let ojolGross = 0;
  const dailyMap = new Map();

  const ensureDay = (dateKey) => {
    if (!dailyMap.has(dateKey)) {
      dailyMap.set(dateKey, { dateKey, sales: 0, expenses: 0 });
    }
    return dailyMap.get(dateKey);
  };

  for (const tx of completedTx) {
    const amt = Number(tx.total_amount) || 0;
    let netAmt = amt;
    if (tx.payment_method === PAYMENT_METHODS.CASH) {
      cashSales += amt;
    } else if (tx.payment_method === PAYMENT_METHODS.QRIS) {
      qrisSales += amt;
    } else if (tx.payment_method === PAYMENT_METHODS.OJOL) {
      ojolGross += amt;
      netAmt = Math.round(amt * (1 - ojolCommissionPct / 100));
    }

    const dk = getRecordLocalDateKey(tx.created_at);
    if (dk) ensureDay(dk).sales += netAmt;
  }

  const ojolCommission = Math.round((ojolGross * ojolCommissionPct) / 100);
  const ojolNet = Math.max(0, ojolGross - ojolCommission);
  const salesGross = cashSales + qrisSales + ojolGross;
  const salesNetAfterOjol = cashSales + qrisSales + ojolNet;

  let otherRevenue = 0;
  let modalAdded = 0;
  for (const inc of otherInRange) {
    const amt = Number(inc.amount) || 0;
    if (inc.category === OTHER_INCOME_CATEGORIES.MODAL) {
      modalAdded += amt;
    } else {
      otherRevenue += amt;
      const dk = getRecordLocalDateKey(inc.created_at);
      if (dk) ensureDay(dk).sales += amt;
    }
  }

  let expenseBahan = 0;
  let expenseOperasional = 0;
  let expensePrive = 0;
  let expenseKasbon = 0;

  for (const exp of expInRange) {
    const amt = Number(exp.amount) || 0;
    if (exp.category === EXPENSE_CATEGORIES.BAHAN) expenseBahan += amt;
    else if (exp.category === EXPENSE_CATEGORIES.OPERASIONAL)
      expenseOperasional += amt;
    else if (exp.category === EXPENSE_CATEGORIES.PRIVE) expensePrive += amt;
    else if (exp.category === EXPENSE_CATEGORIES.KASBON) expenseKasbon += amt;

    if (exp.category !== EXPENSE_CATEGORIES.PRIVE) {
      const dk = getRecordLocalDateKey(exp.created_at);
      if (dk) ensureDay(dk).expenses += amt;
    }
  }

  const totalAllExpenses =
    expenseBahan + expenseOperasional + expensePrive + expenseKasbon;
  const totalWarungExpenses = totalAllExpenses - expensePrive;
  const totalRevenueNet = salesNetAfterOjol + otherRevenue;
  const netProfit = totalRevenueNet - totalWarungExpenses;

  // Hitung Top 5 Menu Terlaris
  const menuAgg = new Map();
  for (const item of allItems) {
    if (!completedTxIds.has(item.transaction_id)) continue;
    const key = item.menu_name || 'Menu';
    const current = menuAgg.get(key) || { name: key, qty: 0, revenue: 0 };
    current.qty += Number(item.qty) || 0;
    current.revenue += Number(item.subtotal) || 0;
    menuAgg.set(key, current);
  }

  const topMenus = Array.from(menuAgg.values())
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 5);

  // Susun tren harian terurut (maks 14 hari terakhir dari rentang agar grafik tetap lega)
  const dailyTrend = Array.from(dailyMap.values())
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-10)
    .map((entry) => ({
      ...entry,
      shortLabel: entry.dateKey.slice(5).split('-').reverse().join('/'),
    }));

  return {
    startDateKey: safeStartKey,
    endDateKey: safeEndKey,
    ojolCommissionPct,
    transactionCount: completedTx.length,
    voidedCount: txInRange.length - completedTx.length,
    expenseCount: expInRange.length,
    salesGross,
    salesNetAfterOjol,
    cashSales,
    qrisSales,
    ojolGross,
    ojolCommission,
    ojolNet,
    otherRevenue,
    modalAdded,
    totalRevenueNet,
    expenseBahan,
    expenseOperasional,
    expensePrive,
    expenseKasbon,
    totalWarungExpenses,
    totalAllExpenses,
    netProfit,
    topMenus,
    dailyTrend,
    transactions: txInRange.sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    ),
    expenses: expInRange.sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    ),
    otherIncomes: otherInRange,
  };
}

// ============================================================================
// 7. EXPORT REKAP KE EXCEL (.CSV DENGAN UTF-8 BOM)
// ============================================================================
function escapeCsvCell(value) {
  if (typeof value === 'number') return String(value);
  let str = String(value ?? '');
  // Cegah Excel formula injection untuk sel teks yang diawali =, +, -, @, tab, atau CR
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportPeriodToCsv(analytics) {
  if (!analytics) return;
  const rows = [
    ['LAPORAN KEUANGAN WARUNG ABBAJON'],
    ['Periode', `${analytics.startDateKey} s/d ${analytics.endDateKey}`],
    [],
    ['RINGKASAN KEUANGAN', 'NOMINAL (Rp)'],
    ['Omzet Penjualan Kotor', analytics.salesGross],
    ['- Tunai', analytics.cashSales],
    ['- QRIS', analytics.qrisSales],
    ['- Ojol Kotor', analytics.ojolGross],
    [
      `- Potongan Komisi Ojol (${analytics.ojolCommissionPct}%)`,
      -analytics.ojolCommission,
    ],
    ['Pemasukan Lain (Borongan/Lainnya)', analytics.otherRevenue],
    ['Total Belanja Bahan', analytics.expenseBahan],
    ['Total Operasional & Gaji', analytics.expenseOperasional],
    ['Total Kasbon Keluar', analytics.expenseKasbon],
    ['Ambil Pribadi (Prive)', analytics.expensePrive],
    ['ESTIMASI UNTUNG BERSIH (di luar Prive)', analytics.netProfit],
    [],
    ['MENU TERLARIS', 'PORSI TERJUAL', 'OMZET (Rp)'],
    ...analytics.topMenus.map((m) => [m.name, m.qty, m.revenue]),
    [],
    ['RINCIAN PENGELUARAN & BELANJA'],
    ['Tanggal', 'Barang / Keperluan', 'Kategori', 'Sumber Dana', 'Nominal (Rp)', 'Catatan'],
    ...analytics.expenses.map((e) => [
      getRecordLocalDateKey(e.created_at),
      e.item_name,
      e.category,
      e.source === EXPENSE_SOURCES.LACI ? 'Uang Laci' : 'Transfer',
      e.amount,
      e.notes || '',
    ]),
    [],
    ['RINCIAN TRANSAKSI PENJUALAN'],
    ['Tanggal', 'Tipe', 'Cara Bayar', 'Status', 'Total (Rp)', 'Alasan Batal'],
    ...analytics.transactions.map((t) => [
      getRecordLocalDateKey(t.created_at),
      t.order_type === 'takeaway' ? 'Bungkus' : 'Makan di Tempat',
      t.payment_method,
      t.status === TRANSACTION_STATUS.VOIDED ? 'Dibatalkan' : 'Selesai',
      t.total_amount,
      t.void_reason || '',
    ]),
  ];

  const csvBody = rows
    .map((line) => line.map(escapeCsvCell).join(','))
    .join('\r\n');

  const blob = new Blob([`\uFEFF${csvBody}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `laporan-warung-abbajon_${analytics.startDateKey}_sd_${analytics.endDateKey}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Memantau perbandingan harga belanja bahan pasar (terbaru vs belanja sebelumnya).
 * Mendukung deteksi harga per satuan bila qty_note berisi angka (mis. "3 kg" -> Rp/kg).
 */
function parseQtyForUnitPrice(qtyNote = '') {
  const match = String(qtyNote || '')
    .trim()
    .match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)?/);
  if (!match) return null;
  const qty = Number(match[1].replace(',', '.'));
  if (!qty || qty <= 0) return null;
  return { qty, unit: (match[2] || 'unit').toLowerCase() };
}

export async function getIngredientPriceTrends() {
  const all = await db.expenses.toArray();
  const bahanOnly = all
    .filter(
      (e) =>
        e.category === EXPENSE_CATEGORIES.BAHAN &&
        e.status !== TRANSACTION_STATUS.VOIDED
    )
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const grouped = new Map();
  for (const exp of bahanOnly) {
    const key = String(exp.item_name || '').trim().toLowerCase();
    if (!key) continue;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(exp);
  }

  const results = [];
  for (const list of grouped.values()) {
    const latest = list[0];
    const prev = list[1] || null;
    const latestQty = parseQtyForUnitPrice(latest.qty_note);
    const prevQty = prev ? parseQtyForUnitPrice(prev.qty_note) : null;

    const latestUnitPrice = latestQty
      ? Math.round(latest.amount / latestQty.qty)
      : latest.amount;
    const unitLabel = latestQty ? `/${latestQty.unit}` : '';

    let delta = null;
    if (prev) {
      if (latestQty && prevQty && latestQty.unit === prevQty.unit) {
        delta = latestUnitPrice - Math.round(prev.amount / prevQty.qty);
      } else if (!latestQty && !prevQty) {
        delta = latest.amount - prev.amount;
      }
    }

    results.push({
      id: latest.id,
      name: latest.item_name,
      latestAmount: latest.amount,
      latestQtyNote: latest.qty_note || '',
      latestUnitPrice,
      unitLabel,
      latestDate: getRecordLocalDateKey(latest.created_at),
      delta,
      buyCount: list.length,
    });
  }

  return results.sort((a, b) => b.buyCount - a.buyCount).slice(0, 8);
}
