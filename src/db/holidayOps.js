import {
  ATTENDANCE_STATUS,
  createOperationalRecord,
  db,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  SYNC_STATUS,
  TRANSACTION_STATUS,
} from './db';
import { getOjolCommissionPercent } from './financeOps';
import { getLocalDateKey } from './operations';
import { setEmployeeAttendance } from './payrollOps';

const WEEKLY_OFF_DAYS_KEY = 'abbajon_weekly_off_days_v1';

export const DAY_NAMES_ID = Object.freeze([
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
]);

/**
 * Membaca jadwal hari libur rutin mingguan warung (default: [1] = Senin).
 */
export function getWeeklyOffDays() {
  if (typeof window === 'undefined') return [1];
  try {
    const raw = window.localStorage.getItem(WEEKLY_OFF_DAYS_KEY);
    if (!raw) return [1];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    }
    return [1];
  } catch {
    return [1];
  }
}

export function setWeeklyOffDays(daysArray) {
  const clean = [...new Set(daysArray)]
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    .sort((a, b) => a - b);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WEEKLY_OFF_DAYS_KEY, JSON.stringify(clean));
    } catch {
      // Abaikan jika localStorage terbatas
    }
  }
  return clean;
}

/**
 * Parse YYYY-MM-DD ke Date lokal tengah hari (bebas geser timezone).
 */
export function parseDateKeyLocal(dateKey) {
  const [y, m, d] = String(dateKey || '')
    .split('-')
    .map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

/**
 * Mengambil peta override libur warung: { [dateKey]: record }.
 */
export async function getHolidayMap() {
  const rows = await db.warung_holidays.toArray();
  const map = {};
  for (const row of rows) {
    map[row.date] = row;
  }
  return map;
}

/**
 * Menentukan apakah tanggal tertentu berstatus Libur atau Buka berdasarkan:
 * 1. Override manual di tabel warung_holidays (jika ada)
 * 2. Jadwal libur rutin mingguan (default: Senin)
 */
export function resolveDayHolidayStatus(
  dateKey,
  holidayMap = {},
  weeklyOffDays = getWeeklyOffDays()
) {
  const override = holidayMap[dateKey];
  const dateObj = parseDateKeyLocal(dateKey);
  const dow = dateObj.getDay();
  const isRoutineDay = weeklyOffDays.includes(dow);

  if (override) {
    return {
      isClosed: Boolean(override.is_closed),
      isRoutine: false,
      isOverride: true,
      isOverrideOpen: isRoutineDay && !override.is_closed,
      reason:
        override.reason ||
        (override.is_closed ? 'Warung libur' : 'Buka khusus hari ini'),
    };
  }

  if (isRoutineDay) {
    return {
      isClosed: true,
      isRoutine: true,
      isOverride: false,
      isOverrideOpen: false,
      reason: `Libur rutin (${DAY_NAMES_ID[dow]})`,
    };
  }

  return {
    isClosed: false,
    isRoutine: false,
    isOverride: false,
    isOverrideOpen: false,
    reason: '',
  };
}

/**
 * Mengubah status Libur / Buka Khusus untuk sebuah tanggal.
 * Jika ditandai libur & markEmployeesOff aktif, otomatis menandai karyawan aktif yang belum diabsen menjadi 'libur'.
 */
export async function setDateHolidayStatus({
  dateKey = getLocalDateKey(),
  isClosed = true,
  reason = '',
  markEmployeesOff = true,
}) {
  const cleanReason = String(reason || '').trim();
  const existing = await db.warung_holidays
    .where('date')
    .equals(dateKey)
    .first();

  let saved;
  if (existing) {
    await db.warung_holidays.update(existing.id, {
      is_closed: Boolean(isClosed),
      reason: cleanReason,
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    saved = await db.warung_holidays.get(existing.id);
  } else {
    const record = createOperationalRecord({
      date: dateKey,
      is_closed: Boolean(isClosed),
      reason: cleanReason,
      sync_status: SYNC_STATUS.PENDING,
    });
    await db.warung_holidays.add(record);
    saved = record;
  }

  if (isClosed && markEmployeesOff) {
    const activeEmployees = (await db.employees.toArray()).filter(
      (e) => e.is_active !== false
    );
    const existingAtt = await db.attendances
      .where('date')
      .equals(dateKey)
      .toArray();
    const alreadyMarked = new Set(existingAtt.map((a) => a.employee_id));

    for (const emp of activeEmployees) {
      if (!alreadyMarked.has(emp.id)) {
        await setEmployeeAttendance({
          employeeId: emp.id,
          dateKey,
          status: ATTENDANCE_STATUS.LIBUR,
          notes: cleanReason || 'Warung libur',
        });
      }
    }
  }

  return saved;
}

/**
 * Menjadwalkan libur warung untuk rentang beberapa hari sekaligus (mulai startDateKey selama durationDays hari).
 */
export async function setHolidayDateRange({
  startDateKey = getLocalDateKey(),
  durationDays = 1,
  reason = 'Warung libur',
  markEmployeesOff = true,
}) {
  const days = Math.min(30, Math.max(1, Math.round(Number(durationDays) || 1)));
  const startDate = parseDateKeyLocal(startDateKey);
  const savedList = [];

  for (let i = 0; i < days; i += 1) {
    const target = new Date(startDate);
    target.setDate(startDate.getDate() + i);
    const dk = getLocalDateKey(target);
    const record = await setDateHolidayStatus({
      dateKey: dk,
      isClosed: true,
      reason: String(reason || '').trim() || 'Warung libur',
      markEmployeesOff,
    });
    savedList.push(record);
  }

  return savedList;
}

/**
 * Mengambil seluruh daftar catatan libur/buka khusus yang tersimpan (urut terbaru di atas).
 */
export async function getAllHolidayRecords() {
  const rows = await db.warung_holidays.toArray();
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/**
 * Menghapus catatan libur/buka khusus tertentu (kembali mengikuti jadwal rutin mingguan).
 */
export async function deleteHolidayRecord(id) {
  if (!id) return;
  await db.warung_holidays.delete(id);
}

/**
 * Menghitung data Kalender Bulanan & Grafik Untung-Rugi per hari untuk bulan (year, monthIndex 0..11).
 */
export async function getMonthlyProfitCalendar({
  year,
  monthIndex,
  ojolCommissionPct = getOjolCommissionPercent(),
}) {
  const [
    allTx,
    allItems,
    allExpenses,
    allOtherIncomes,
    holidayMap,
  ] = await Promise.all([
    db.transactions.toArray(),
    db.transaction_items.toArray(),
    db.expenses.toArray(),
    db.other_incomes.toArray(),
    getHolidayMap(),
  ]);

  const weeklyOffDays = getWeeklyOffDays();
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const daysMap = new Map();
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${monthPrefix}-${String(day).padStart(2, '0')}`;
    const holiday = resolveDayHolidayStatus(dateKey, holidayMap, weeklyOffDays);
    daysMap.set(dateKey, {
      dateKey,
      day,
      dayOfWeek: new Date(year, monthIndex, day).getDay(),
      holiday,
      salesNet: 0,
      salesGross: 0,
      otherRevenue: 0,
      expenseBahan: 0,
      expenseOperasional: 0,
      expenseKasbon: 0,
      expensePrive: 0,
      totalWarungExpense: 0,
      profit: 0,
      transactionCount: 0,
      portionsSold: 0,
      hasActivity: false,
    });
  }

  const completedTxIdsByDate = new Map();
  const completedTxDateLookup = new Map();

  for (const tx of allTx) {
    if (tx.status === TRANSACTION_STATUS.VOIDED) continue;
    const d = new Date(tx.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const dk = getLocalDateKey(d);
    const bucket = daysMap.get(dk);
    if (!bucket) continue;

    const amt = Number(tx.total_amount) || 0;
    const netAmt =
      tx.payment_method === PAYMENT_METHODS.OJOL
        ? Math.round(amt * (1 - ojolCommissionPct / 100))
        : amt;

    bucket.salesGross += amt;
    bucket.salesNet += netAmt;
    bucket.transactionCount += 1;
    bucket.hasActivity = true;

    completedTxDateLookup.set(tx.id, dk);
    if (!completedTxIdsByDate.has(dk)) completedTxIdsByDate.set(dk, 0);
  }

  for (const item of allItems) {
    const dk = completedTxDateLookup.get(item.transaction_id);
    if (!dk) continue;
    const bucket = daysMap.get(dk);
    if (bucket) {
      bucket.portionsSold += Number(item.qty) || 0;
    }
  }

  for (const inc of allOtherIncomes) {
    if (inc.category === 'modal') continue;
    const d = new Date(inc.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const dk = getLocalDateKey(d);
    const bucket = daysMap.get(dk);
    if (!bucket) continue;
    bucket.otherRevenue += Number(inc.amount) || 0;
    bucket.hasActivity = true;
  }

  for (const exp of allExpenses) {
    if (exp.status === TRANSACTION_STATUS.VOIDED) continue;
    const d = new Date(exp.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const dk = getLocalDateKey(d);
    const bucket = daysMap.get(dk);
    if (!bucket) continue;

    const amt = Number(exp.amount) || 0;
    if (exp.category === EXPENSE_CATEGORIES.BAHAN) bucket.expenseBahan += amt;
    else if (exp.category === EXPENSE_CATEGORIES.OPERASIONAL)
      bucket.expenseOperasional += amt;
    else if (exp.category === EXPENSE_CATEGORIES.KASBON)
      bucket.expenseKasbon += amt;
    else if (exp.category === EXPENSE_CATEGORIES.PRIVE)
      bucket.expensePrive += amt;

    if (exp.category !== EXPENSE_CATEGORIES.PRIVE) {
      bucket.totalWarungExpense += amt;
      bucket.hasActivity = true;
    }
  }

  let totalProfit = 0;
  let totalRevenue = 0;
  let totalWarungExpense = 0;
  let openDaysWithActivity = 0;
  let holidayDaysCount = 0;
  let bestDay = null;

  const days = [];
  for (const bucket of daysMap.values()) {
    const dayRevenue = bucket.salesNet + bucket.otherRevenue;
    bucket.profit = dayRevenue - bucket.totalWarungExpense;

    totalRevenue += dayRevenue;
    totalWarungExpense += bucket.totalWarungExpense;
    totalProfit += bucket.profit;

    if (bucket.holiday.isClosed) {
      holidayDaysCount += 1;
    } else if (bucket.hasActivity) {
      openDaysWithActivity += 1;
      if (!bestDay || dayRevenue > bestDay.salesNet + bestDay.otherRevenue) {
        bestDay = bucket;
      }
    }

    days.push(bucket);
  }

  const avgProfitPerOpenDay =
    openDaysWithActivity > 0 ? Math.round(totalProfit / openDaysWithActivity) : 0;

  return {
    year,
    monthIndex,
    monthPrefix,
    days,
    totalRevenue,
    totalWarungExpense,
    totalProfit,
    openDaysWithActivity,
    holidayDaysCount,
    avgProfitPerOpenDay,
    bestDay,
  };
}
