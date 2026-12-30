import {
  ATTENDANCE_STATUS,
  createOperationalRecord,
  db,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  KASBON_BORROWER_TYPES,
  KASBON_STATUS,
  PAY_TYPES,
  SYNC_STATUS,
  TRANSACTION_STATUS,
} from './db';
import { getLocalDateKey, isSameLocalDay } from './operations';

/**
 * Tambah atau ubah data karyawan (khusus Pemilik).
 */
export async function upsertEmployee({
  id,
  name,
  position = 'Karyawan',
  phone = '',
  pay_type = PAY_TYPES.HARIAN,
  base_salary = 0,
  meal_allowance = 0,
  is_active = true,
}) {
  const cleanName = String(name || '').trim();
  const cleanPosition = String(position || '').trim() || 'Karyawan';
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '').trim();
  const cleanSalary = Math.max(0, Math.round(Number(base_salary) || 0));
  const cleanMeal = Math.max(0, Math.round(Number(meal_allowance) || 0));

  if (!cleanName) throw new Error('Nama karyawan wajib diisi.');
  if (cleanSalary <= 0) throw new Error('Nominal gaji harus lebih dari Rp 0.');

  if (id) {
    await db.employees.update(id, {
      name: cleanName,
      position: cleanPosition,
      phone: cleanPhone,
      pay_type,
      base_salary: cleanSalary,
      meal_allowance: cleanMeal,
      is_active: Boolean(is_active),
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    return db.employees.get(id);
  }

  const record = createOperationalRecord({
    name: cleanName,
    position: cleanPosition,
    phone: cleanPhone,
    pay_type,
    base_salary: cleanSalary,
    meal_allowance: cleanMeal,
    is_active: Boolean(is_active),
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.employees.add(record);
  return record;
}

/**
 * Simpan atau perbarui absensi 1-ketuk untuk karyawan pada tanggal tertentu.
 */
export async function setEmployeeAttendance({
  employeeId,
  dateKey = getLocalDateKey(),
  status = ATTENDANCE_STATUS.HADIR,
  notes = '',
}) {
  if (!employeeId) throw new Error('Karyawan tidak ditemukan.');

  const existing = await db.attendances
    .where('[employee_id+date]')
    .equals([employeeId, dateKey])
    .first();

  if (existing) {
    await db.attendances.update(existing.id, {
      status,
      notes: String(notes || '').trim(),
      updated_at: new Date().toISOString(),
      sync_status: SYNC_STATUS.PENDING,
    });
    return db.attendances.get(existing.id);
  }

  const record = createOperationalRecord({
    employee_id: employeeId,
    date: dateKey,
    status,
    notes: String(notes || '').trim(),
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.attendances.add(record);
  return record;
}

/**
 * Mengambil peta absensi per karyawan untuk tanggal tertentu: { [employeeId]: record }.
 */
export async function getAttendanceMapByDate(dateKey = getLocalDateKey()) {
  const rows = await db.attendances.where('date').equals(dateKey).toArray();
  const map = {};
  for (const row of rows) {
    map[row.employee_id] = row;
  }
  return map;
}

/**
 * Mencatat kasbon baru langsung (sekaligus mencatat uang keluar di tabel expenses).
 */
export async function createStandaloneKasbon({
  borrowerType = KASBON_BORROWER_TYPES.PELANGGAN,
  employeeId = null,
  borrowerName,
  amount,
  source = EXPENSE_SOURCES.LACI,
  notes = '',
}) {
  const cleanName = String(borrowerName || '').trim();
  const cleanAmount = Math.round(Number(amount) || 0);
  const cleanNotes = String(notes || '').trim();

  if (!cleanName) throw new Error('Nama peminjam kasbon wajib diisi.');
  if (cleanAmount <= 0) throw new Error('Nominal kasbon harus lebih dari Rp 0.');

  const expenseRecord = createOperationalRecord({
    item_name: `Kasbon ${cleanName}`,
    category: EXPENSE_CATEGORIES.KASBON,
    amount: cleanAmount,
    source,
    qty_note: '',
    receipt_photo: '',
    status: TRANSACTION_STATUS.COMPLETED,
    void_reason: null,
    notes: cleanNotes ? `Kasbon: ${cleanName} — ${cleanNotes}` : `Kasbon: ${cleanName}`,
    sync_status: SYNC_STATUS.PENDING,
  });

  const kasbonRecord = createOperationalRecord({
    borrower_type: borrowerType,
    employee_id:
      borrowerType === KASBON_BORROWER_TYPES.KARYAWAN ? employeeId || null : null,
    borrower_name: cleanName,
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

  return { kasbon: kasbonRecord, expense: expenseRecord };
}

/**
 * Menandai kasbon sebagai lunas (mis. pelanggan membayar utang ke Uang Laci / Transfer).
 */
export async function markKasbonPaid({
  kasbonId,
  repaymentSource = EXPENSE_SOURCES.LACI,
}) {
  const existing = await db.kasbons.get(kasbonId);
  if (!existing) throw new Error('Data kasbon tidak ditemukan.');
  if (existing.status === KASBON_STATUS.LUNAS) return existing;

  const now = new Date().toISOString();
  await db.kasbons.update(kasbonId, {
    paid_amount: existing.amount,
    status: KASBON_STATUS.LUNAS,
    repayment_source: repaymentSource,
    paid_at: now,
    updated_at: now,
    sync_status: SYNC_STATUS.PENDING,
  });

  return db.kasbons.get(kasbonId);
}

/**
 * Mengambil seluruh daftar kasbon urut belum lunas dulu lalu terbaru.
 */
export async function getAllKasbons() {
  const rows = await db.kasbons.toArray();
  return rows.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === KASBON_STATUS.BELUM_LUNAS ? -1 : 1;
    }
    return new Date(b.created_at) - new Date(a.created_at);
  });
}

/**
 * Menghitung total pelunasan kasbon tunai yang masuk ke Uang Laci hari ini.
 */
export async function getTodayKasbonRepaymentsToLaci(referenceDate = new Date()) {
  const paidRows = await db.kasbons
    .where('status')
    .equals(KASBON_STATUS.LUNAS)
    .toArray();

  return paidRows
    .filter(
      (row) =>
        row.repayment_source === EXPENSE_SOURCES.LACI &&
        isSameLocalDay(row.paid_at, referenceDate)
    )
    .reduce((sum, row) => sum + (Number(row.paid_amount ?? row.amount) || 0), 0);
}

/**
 * Menghitung pratinjau gaji seorang karyawan berdasarkan absensi periode & kasbon belum lunas.
 */
export async function calculatePayrollPreview({
  employee,
  periodStart,
  periodEnd,
  bonus = 0,
  deductKasbon = true,
}) {
  if (!employee) return null;

  const [allAttendances, employeeKasbons] = await Promise.all([
    db.attendances.where('employee_id').equals(employee.id).toArray(),
    db.kasbons.where('employee_id').equals(employee.id).toArray(),
  ]);

  const inRange = allAttendances.filter(
    (att) => att.date >= periodStart && att.date <= periodEnd
  );

  let daysPresent = 0;
  let daysHalf = 0;
  let daysOff = 0;

  for (const att of inRange) {
    if (att.status === ATTENDANCE_STATUS.HADIR) daysPresent += 1;
    else if (att.status === ATTENDANCE_STATUS.SETENGAH) daysHalf += 1;
    else daysOff += 1;
  }

  const effectiveDays = daysPresent + daysHalf * 0.5;
  const baseSalaryUnit = Number(employee.base_salary) || 0;
  const mealPerDay = Number(employee.meal_allowance) || 0;

  let baseTotal = baseSalaryUnit;
  if (employee.pay_type === PAY_TYPES.HARIAN) {
    baseTotal = Math.round(effectiveDays * baseSalaryUnit);
  }
  const mealTotal = Math.round(effectiveDays * mealPerDay);
  const grossSalary = baseTotal + mealTotal;

  const unpaidKasbons = employeeKasbons
    .filter((k) => k.status === KASBON_STATUS.BELUM_LUNAS)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

  const unpaidKasbonTotal = unpaidKasbons.reduce(
    (sum, k) => sum + Math.max(0, (Number(k.amount) || 0) - (Number(k.paid_amount) || 0)),
    0
  );

  const cleanBonus = Math.max(0, Math.round(Number(bonus) || 0));
  const maxDeductible = grossSalary + cleanBonus;
  const kasbonDeduction = deductKasbon
    ? Math.min(unpaidKasbonTotal, maxDeductible)
    : 0;
  const netSalary = Math.max(0, grossSalary + cleanBonus - kasbonDeduction);

  return {
    daysPresent,
    daysHalf,
    daysOff,
    effectiveDays,
    baseTotal,
    mealTotal,
    grossSalary,
    bonus: cleanBonus,
    unpaidKasbonTotal,
    unpaidKasbonCount: unpaidKasbons.length,
    kasbonDeduction,
    remainingKasbonAfterPay: Math.max(0, unpaidKasbonTotal - kasbonDeduction),
    netSalary,
  };
}

/**
 * Membayar gaji karyawan secara atomik:
 * 1. Mencatat pembayaran ke tabel payrolls.
 * 2. Mencatat uang keluar ke tabel expenses (kategori operasional) jika netSalary > 0.
 * 3. Memotong/melunasi kasbon karyawan secara otomatis (FIFO) jika ada potongan kasbon.
 */
export async function payEmployeeSalary({
  employee,
  periodStart,
  periodEnd,
  daysPresent = 0,
  daysHalf = 0,
  grossSalary = 0,
  bonus = 0,
  kasbonDeduction = 0,
  netSalary = 0,
  source = EXPENSE_SOURCES.LACI,
  notes = '',
}) {
  if (!employee) throw new Error('Pilih karyawan terlebih dahulu.');
  const cleanGross = Math.max(0, Math.round(Number(grossSalary) || 0));
  const cleanBonus = Math.max(0, Math.round(Number(bonus) || 0));
  const cleanDeduction = Math.max(0, Math.round(Number(kasbonDeduction) || 0));
  const cleanNet = Math.max(0, Math.round(Number(netSalary) || 0));

  if (cleanGross + cleanBonus <= 0) {
    throw new Error('Total gaji belum ada. Isi absensi atau nominal gaji terlebih dahulu.');
  }

  let expenseRecord = null;
  if (cleanNet > 0) {
    const expenseNote = cleanDeduction > 0
      ? `Periode ${periodStart} s/d ${periodEnd} (potong kasbon Rp ${new Intl.NumberFormat('id-ID').format(cleanDeduction)})`
      : `Periode ${periodStart} s/d ${periodEnd}`;

    expenseRecord = createOperationalRecord({
      item_name: `Gaji ${employee.name}`,
      category: EXPENSE_CATEGORIES.OPERASIONAL,
      amount: cleanNet,
      source,
      qty_note: '',
      receipt_photo: '',
      status: TRANSACTION_STATUS.COMPLETED,
      void_reason: null,
      notes: notes.trim() ? `${expenseNote} — ${notes.trim()}` : expenseNote,
      sync_status: SYNC_STATUS.PENDING,
    });
  }

  const payrollRecord = createOperationalRecord({
    employee_id: employee.id,
    employee_name: employee.name,
    period_start: periodStart,
    period_end: periodEnd,
    days_present: daysPresent,
    days_half: daysHalf,
    gross_salary: cleanGross,
    bonus: cleanBonus,
    kasbon_deduction: cleanDeduction,
    net_salary: cleanNet,
    source,
    expense_id: expenseRecord?.id || null,
    notes: String(notes || '').trim(),
    sync_status: SYNC_STATUS.PENDING,
  });

  await db.transaction('rw', [db.payrolls, db.expenses, db.kasbons], async () => {
    if (expenseRecord) {
      await db.expenses.add(expenseRecord);
    }
    await db.payrolls.add(payrollRecord);

    // Potong kasbon karyawan secara FIFO
    if (cleanDeduction > 0) {
      const unpaidKasbons = (
        await db.kasbons.where('employee_id').equals(employee.id).toArray()
      )
        .filter((k) => k.status === KASBON_STATUS.BELUM_LUNAS)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

      let remainingToDeduct = cleanDeduction;
      const now = new Date().toISOString();

      for (const k of unpaidKasbons) {
        if (remainingToDeduct <= 0) break;
        const alreadyPaid = Number(k.paid_amount) || 0;
        const remainingDebt = Math.max(0, (Number(k.amount) || 0) - alreadyPaid);
        const applied = Math.min(remainingDebt, remainingToDeduct);
        const nextPaid = alreadyPaid + applied;
        const isFullyPaid = nextPaid >= (Number(k.amount) || 0);

        await db.kasbons.update(k.id, {
          paid_amount: nextPaid,
          status: isFullyPaid ? KASBON_STATUS.LUNAS : KASBON_STATUS.BELUM_LUNAS,
          repayment_source: 'potong_gaji',
          paid_at: isFullyPaid ? now : k.paid_at,
          updated_at: now,
          sync_status: SYNC_STATUS.PENDING,
        });

        remainingToDeduct -= applied;
      }
    }
  });

  return { payroll: payrollRecord, expense: expenseRecord };
}

/**
 * Mengambil riwayat pembayaran gaji terbaru.
 */
export async function getRecentPayrolls(limit = 15) {
  const rows = await db.payrolls.toArray();
  return rows
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);
}
