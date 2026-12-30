import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Banknote,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  HandCoins,
  MessageCircle,
  Pencil,
  Plus,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ATTENDANCE_STATUS,
  db,
  EXPENSE_SOURCES,
  KASBON_BORROWER_TYPES,
  KASBON_STATUS,
  PAY_TYPES,
} from '../db/db';
import { getLocalDateKey } from '../db/operations';
import {
  calculatePayrollPreview,
  getAllKasbons,
  getAttendanceMapByDate,
  getRecentPayrolls,
  markKasbonPaid,
  payEmployeeSalary,
  setEmployeeAttendance,
  upsertEmployee,
} from '../db/payrollOps';
import { useSync } from '../hooks/useSync';
import { formatJam, formatRupiah } from '../utils/format';
import { buildWhatsAppPayslip, buildWhatsAppUrl } from '../utils/whatsapp';

const SUB_SECTIONS = [
  { id: 'absensi', label: 'Absensi', Icon: CalendarCheck2 },
  { id: 'gajian', label: 'Gajian', Icon: Wallet },
  { id: 'kasbon', label: 'Kasbon', Icon: HandCoins },
  { id: 'karyawan', label: 'Karyawan', Icon: Users },
];

const ATTENDANCE_OPTIONS = [
  {
    id: ATTENDANCE_STATUS.HADIR,
    label: 'Hadir',
    activeClass: 'border-emerald-600 bg-emerald-600 text-white',
  },
  {
    id: ATTENDANCE_STATUS.SETENGAH,
    label: '½ Hari',
    activeClass: 'border-amber-500 bg-amber-500 text-white',
  },
  {
    id: ATTENDANCE_STATUS.IZIN,
    label: 'Izin',
    activeClass: 'border-sky-600 bg-sky-600 text-white',
  },
  {
    id: ATTENDANCE_STATUS.LIBUR,
    label: 'Libur',
    activeClass: 'border-stone-600 bg-stone-600 text-white',
  },
];

const PAY_TYPE_LABELS = {
  [PAY_TYPES.HARIAN]: 'Harian',
  [PAY_TYPES.MINGGUAN]: 'Mingguan',
  [PAY_TYPES.BULANAN]: 'Bulanan',
};

function getDateOffsetKey(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return getLocalDateKey(d);
}

function getMonthStartKey() {
  const d = new Date();
  return getLocalDateKey(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function EmployeePayrollPanel() {
  const { triggerSync } = useSync();
  const [subTab, setSubTab] = useState('absensi');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // State Absensi
  const [attendanceDate, setAttendanceDate] = useState(() => getLocalDateKey());

  // State Kelola Karyawan
  const [editingEmpId, setEditingEmpId] = useState(null);
  const [empName, setEmpName] = useState('');
  const [empPosition, setEmpPosition] = useState('Kasir');
  const [empPhone, setEmpPhone] = useState('');
  const [empPayType, setEmpPayType] = useState(PAY_TYPES.HARIAN);
  const [empBaseSalary, setEmpBaseSalary] = useState('');
  const [empMealAllowance, setEmpMealAllowance] = useState('');
  const [empIsActive, setEmpIsActive] = useState(true);
  const [savingEmp, setSavingEmp] = useState(false);

  // State Hitung & Bayar Gaji
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [periodStart, setPeriodStart] = useState(() => getDateOffsetKey(6));
  const [periodEnd, setPeriodEnd] = useState(() => getLocalDateKey());
  const [bonusInput, setBonusInput] = useState('');
  const [deductKasbon, setDeductKasbon] = useState(true);
  const [paySource, setPaySource] = useState(EXPENSE_SOURCES.LACI);
  const [payNotes, setPayNotes] = useState('');
  const [payingSalary, setPayingSalary] = useState(false);
  const [lastPaidSlip, setLastPaidSlip] = useState(null);

  const employees = useLiveQuery(
    () => db.employees.orderBy('name').toArray(),
    [],
    []
  );
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.is_active !== false),
    [employees]
  );

  const attendanceMap = useLiveQuery(
    () => getAttendanceMapByDate(attendanceDate),
    [attendanceDate],
    {}
  );

  const kasbons = useLiveQuery(() => getAllKasbons(), [], []);
  const recentPayrolls = useLiveQuery(() => getRecentPayrolls(10), [], []);

  // Otomatis pilih karyawan aktif pertama jika belum dipilih atau karyawan terpilih dinonaktifkan
  useEffect(() => {
    if (activeEmployees.length === 0) {
      if (selectedEmpId) setSelectedEmpId('');
      return;
    }
    const stillActive = activeEmployees.some((e) => e.id === selectedEmpId);
    if (!stillActive) {
      setSelectedEmpId(activeEmployees[0].id);
    }
  }, [activeEmployees, selectedEmpId]);

  const selectedEmployee = useMemo(
    () => activeEmployees.find((e) => e.id === selectedEmpId) || null,
    [activeEmployees, selectedEmpId]
  );

  const bonusNumber = Number(String(bonusInput).replace(/\D/g, '')) || 0;
  const isPeriodReversed = Boolean(periodStart && periodEnd && periodStart > periodEnd);

  // Hitung pratinjau gaji secara live-reactive dari Dexie (otomatis update bila absensi/kasbon berubah di mana pun)
  const payrollPreview = useLiveQuery(
    () => {
      if (!selectedEmployee || isPeriodReversed) return null;
      return calculatePayrollPreview({
        employee: selectedEmployee,
        periodStart,
        periodEnd,
        bonus: bonusNumber,
        deductKasbon,
      });
    },
    [selectedEmployee, periodStart, periodEnd, bonusNumber, deductKasbon, isPeriodReversed],
    null
  );

  const resetEmpForm = () => {
    setEditingEmpId(null);
    setEmpName('');
    setEmpPosition('Kasir');
    setEmpPhone('');
    setEmpPayType(PAY_TYPES.HARIAN);
    setEmpBaseSalary('');
    setEmpMealAllowance('');
    setEmpIsActive(true);
    setErrorMsg('');
  };

  const handleSaveEmployee = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setFeedback('');
    try {
      setSavingEmp(true);
      const saved = await upsertEmployee({
        id: editingEmpId,
        name: empName,
        position: empPosition,
        phone: empPhone,
        pay_type: empPayType,
        base_salary: Number(String(empBaseSalary).replace(/\D/g, '')) || 0,
        meal_allowance: Number(String(empMealAllowance).replace(/\D/g, '')) || 0,
        is_active: editingEmpId ? empIsActive : true,
      });
      setFeedback(
        editingEmpId
          ? `Data karyawan "${saved.name}" diperbarui.`
          : `Karyawan baru "${saved.name}" ditambahkan.`
      );
      resetEmpForm();
      triggerSync();
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal menyimpan data karyawan.');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleQuickAttendance = async (employeeId, status) => {
    setErrorMsg('');
    await setEmployeeAttendance({
      employeeId,
      dateKey: attendanceDate,
      status,
    });
    triggerSync();
  };

  const handlePaySalary = async () => {
    if (!selectedEmployee || !payrollPreview) return;
    setErrorMsg('');
    setFeedback('');
    try {
      setPayingSalary(true);
      const { payroll } = await payEmployeeSalary({
        employee: selectedEmployee,
        periodStart,
        periodEnd,
        daysPresent: payrollPreview.daysPresent,
        daysHalf: payrollPreview.daysHalf,
        grossSalary: payrollPreview.grossSalary,
        bonus: payrollPreview.bonus,
        kasbonDeduction: payrollPreview.kasbonDeduction,
        netSalary: payrollPreview.netSalary,
        source: paySource,
        notes: payNotes,
      });

      setLastPaidSlip({
        payroll,
        phone: selectedEmployee.phone || '',
      });
      setBonusInput('');
      setPayNotes('');
      setFeedback(
        `Gaji ${selectedEmployee.name} sebesar ${formatRupiah(payroll.net_salary)} berhasil dibayar & dicatat.`
      );
      triggerSync();
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal memproses pembayaran gaji.');
    } finally {
      setPayingSalary(false);
    }
  };

  const handleMarkKasbonPaid = async (kasbonId, repaymentSource) => {
    setErrorMsg('');
    const updated = await markKasbonPaid({ kasbonId, repaymentSource });
    setFeedback(
      `Kasbon ${updated.borrower_name} (${formatRupiah(updated.amount)}) ditandai Lunas.`
    );
    triggerSync();
  };

  const kasbonSummary = useMemo(() => {
    let unpaidKaryawan = 0;
    let unpaidPelanggan = 0;
    for (const k of kasbons) {
      if (k.status !== KASBON_STATUS.BELUM_LUNAS) continue;
      const sisa = Math.max(0, (Number(k.amount) || 0) - (Number(k.paid_amount) || 0));
      if (k.borrower_type === KASBON_BORROWER_TYPES.KARYAWAN) {
        unpaidKaryawan += sisa;
      } else {
        unpaidPelanggan += sisa;
      }
    }
    return {
      unpaidKaryawan,
      unpaidPelanggan,
      totalUnpaid: unpaidKaryawan + unpaidPelanggan,
    };
  }, [kasbons]);

  return (
    <div className="space-y-4">
      {/* Sub-Navigasi 4 Bagian Karyawan & Gaji */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs">
        {SUB_SECTIONS.map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
                setErrorMsg('');
              }}
              className={`flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-extrabold transition active:scale-95 ${
                active
                  ? 'bg-[#9A3412] text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p className="text-xs font-bold leading-relaxed">{feedback}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback('')}
            aria-label="Tutup pesan"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800">
          {errorMsg}
        </p>
      )}

      {/* ==================== 1. ABSENSI 1-KETUK ==================== */}
      {subTab === 'absensi' && (
        <section className="space-y-3">
          <div className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-stone-900">
                  Absensi Harian 1-Ketuk
                </h3>
                <p className="text-[11px] text-stone-500">
                  Centang kehadiran karyawan untuk hitungan gaji otomatis
                </p>
              </div>
              <input
                type="date"
                aria-label="Tanggal absensi"
                value={attendanceDate}
                onChange={(e) => setAttendanceDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs font-bold text-stone-800"
              />
            </div>
          </div>

          {activeEmployees.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-5 text-center">
              <p className="text-xs font-semibold text-stone-600">
                Belum ada karyawan terdaftar. Tambahkan data karyawan dulu agar
                bisa absen dan hitung gaji otomatis.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('karyawan')}
                className="mt-3 inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-[#9A3412] px-4 text-xs font-extrabold text-white"
              >
                <UserPlus className="h-4 w-4" />
                <span>Tambah Karyawan</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeEmployees.map((emp) => {
                const currentStatus = attendanceMap[emp.id]?.status || '';
                return (
                  <div
                    key={emp.id}
                    className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-stone-900">
                          {emp.name}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {emp.position} • {PAY_TYPE_LABELS[emp.pay_type]}{' '}
                          {formatRupiah(emp.base_salary)}
                        </p>
                      </div>
                      {currentStatus && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Tercatat
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                      {ATTENDANCE_OPTIONS.map((opt) => {
                        const isSelected = currentStatus === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleQuickAttendance(emp.id, opt.id)}
                            className={`min-h-[48px] rounded-xl border text-xs font-extrabold transition active:scale-95 ${
                              isSelected
                                ? opt.activeClass
                                : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== 2. HITUNG & BAYAR GAJI ==================== */}
      {subTab === 'gajian' && (
        <section className="space-y-4">
          {lastPaidSlip && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-emerald-950">
                    Slip Gaji Siap Dikirim!
                  </p>
                  <p className="text-xs text-emerald-800">
                    {lastPaidSlip.payroll.employee_name} • Diterima{' '}
                    <strong>
                      {formatRupiah(lastPaidSlip.payroll.net_salary)}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLastPaidSlip(null)}
                  aria-label="Tutup slip"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <a
                href={buildWhatsAppUrl(
                  buildWhatsAppPayslip(lastPaidSlip.payroll),
                  lastPaidSlip.phone
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Kirim Slip Gaji ke WhatsApp</span>
              </a>
            </div>
          )}

          {activeEmployees.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-5 text-center">
              <p className="text-xs font-semibold text-stone-600">
                Tambahkan karyawan terlebih dahulu untuk menghitung dan membayar
                gaji.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('karyawan')}
                className="mt-3 inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-[#9A3412] px-4 text-xs font-extrabold text-white"
              >
                <UserPlus className="h-4 w-4" />
                <span>Tambah Karyawan</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3.5 rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
              <h3 className="text-sm font-extrabold text-stone-900">
                Hitung &amp; Bayar Gaji Karyawan
              </h3>

              {/* Pilih Karyawan */}
              <div>
                <label
                  htmlFor="payroll-emp-select"
                  className="block text-xs font-bold text-stone-700"
                >
                  Pilih Karyawan
                </label>
                <select
                  id="payroll-emp-select"
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412]"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.position} — {PAY_TYPE_LABELS[emp.pay_type]})
                    </option>
                  ))}
                </select>
              </div>

              {/* Pilih Periode */}
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-stone-700">Periode Gaji</p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPeriodStart(getDateOffsetKey(6));
                        setPeriodEnd(getLocalDateKey());
                      }}
                      className="rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-orange-100 hover:text-[#9A3412]"
                    >
                      7 Hari
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPeriodStart(getMonthStartKey());
                        setPeriodEnd(getLocalDateKey());
                      }}
                      className="rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-orange-100 hover:text-[#9A3412]"
                    >
                      Bulan Ini
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    aria-label="Mulai periode"
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className="min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs font-bold text-stone-800"
                  />
                  <input
                    type="date"
                    aria-label="Akhir periode"
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className="min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs font-bold text-stone-800"
                  />
                </div>
                {isPeriodReversed && (
                  <p className="mt-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-800">
                    Tanggal mulai tidak boleh lebih besar dari tanggal akhir.
                  </p>
                )}
              </div>

              {/* Bonus / Lembur */}
              <div>
                <label
                  htmlFor="payroll-bonus"
                  className="block text-xs font-bold text-stone-700"
                >
                  Bonus / Lembur (Opsional)
                </label>
                <div className="relative mt-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-stone-400">
                    Rp
                  </span>
                  <input
                    id="payroll-bonus"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={
                      bonusNumber > 0
                        ? new Intl.NumberFormat('id-ID').format(bonusNumber)
                        : ''
                    }
                    onChange={(e) =>
                      setBonusInput(e.target.value.replace(/\D/g, ''))
                    }
                    className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-9 pr-3 text-sm font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
                  />
                </div>
              </div>

              {/* Rincian Hitungan Otomatis */}
              {payrollPreview && (
                <div className="space-y-2 rounded-2xl border border-orange-200 bg-orange-50/75 p-3.5 text-xs">
                  <div className="flex justify-between text-stone-700">
                    <span>
                      Absensi ({payrollPreview.daysPresent} hadir
                      {payrollPreview.daysHalf > 0
                        ? `, ${payrollPreview.daysHalf} ½ hari`
                        : ''}
                      )
                    </span>
                    <span className="font-bold text-stone-900">
                      {formatRupiah(payrollPreview.baseTotal)}
                    </span>
                  </div>
                  {payrollPreview.mealTotal > 0 && (
                    <div className="flex justify-between text-stone-700">
                      <span>Uang Makan</span>
                      <span className="font-bold text-stone-900">
                        +{formatRupiah(payrollPreview.mealTotal)}
                      </span>
                    </div>
                  )}
                  {payrollPreview.bonus > 0 && (
                    <div className="flex justify-between text-emerald-800">
                      <span>Bonus / Lembur</span>
                      <span className="font-bold">
                        +{formatRupiah(payrollPreview.bonus)}
                      </span>
                    </div>
                  )}

                  {payrollPreview.unpaidKasbonTotal > 0 && (
                    <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-violet-950">
                      <span className="font-bold">
                        Potong Kasbon ({formatRupiah(payrollPreview.unpaidKasbonTotal)})
                      </span>
                      <input
                        type="checkbox"
                        checked={deductKasbon}
                        onChange={(e) => setDeductKasbon(e.target.checked)}
                        className="h-5 w-5 accent-violet-700"
                      />
                    </label>
                  )}

                  {payrollPreview.kasbonDeduction > 0 && (
                    <div className="flex justify-between font-bold text-rose-700">
                      <span>Potongan Kasbon</span>
                      <span>-{formatRupiah(payrollPreview.kasbonDeduction)}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-orange-200 pt-2">
                    <span className="text-sm font-extrabold text-stone-900">
                      Gaji Dibayarkan
                    </span>
                    <span className="text-lg font-extrabold text-[#9A3412]">
                      {formatRupiah(payrollPreview.netSalary)}
                    </span>
                  </div>
                </div>
              )}

              {/* Sumber Dana Pembayaran Gaji */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaySource(EXPENSE_SOURCES.LACI)}
                  className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold ${
                    paySource === EXPENSE_SOURCES.LACI
                      ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                      : 'border-stone-200 bg-stone-50 text-stone-700'
                  }`}
                >
                  <Banknote className="h-4 w-4" />
                  <span>Uang Laci</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaySource(EXPENSE_SOURCES.TRANSFER)}
                  className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold ${
                    paySource === EXPENSE_SOURCES.TRANSFER
                      ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                      : 'border-stone-200 bg-stone-50 text-stone-700'
                  }`}
                >
                  <Building2 className="h-4 w-4" />
                  <span>Transfer</span>
                </button>
              </div>

              <input
                type="text"
                placeholder="Catatan gaji (opsional)"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-xs text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
              />

              <button
                type="button"
                disabled={
                  payingSalary ||
                  isPeriodReversed ||
                  !payrollPreview ||
                  payrollPreview.grossSalary + payrollPreview.bonus <= 0
                }
                onClick={handlePaySalary}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md transition hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
              >
                <UserCheck className="h-5 w-5" />
                <span>
                  {payingSalary
                    ? 'Memproses Gaji...'
                    : 'Bayar Gaji & Catat Pengeluaran'}
                </span>
              </button>
            </div>
          )}

          {/* Riwayat Pembayaran Gaji */}
          {recentPayrolls.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-stone-500">
                Riwayat Gajian ({recentPayrolls.length})
              </h4>
              {recentPayrolls.map((p) => {
                const emp = employees.find((e) => e.id === p.employee_id);
                return (
                  <article
                    key={p.id}
                    className="rounded-2xl border border-stone-200 bg-white p-3.5 text-xs shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-stone-900">
                          {p.employee_name}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {p.period_start} s/d {p.period_end} •{' '}
                          {p.source === EXPENSE_SOURCES.TRANSFER
                            ? 'Transfer'
                            : 'Uang Laci'}
                        </p>
                      </div>
                      <p className="text-sm font-extrabold text-[#9A3412]">
                        {formatRupiah(p.net_salary)}
                      </p>
                    </div>
                    {p.kasbon_deduction > 0 && (
                      <p className="mt-1 text-[11px] text-violet-800">
                        Potong kasbon: -{formatRupiah(p.kasbon_deduction)}
                      </p>
                    )}
                    <a
                      href={buildWhatsAppUrl(
                        buildWhatsAppPayslip(p),
                        emp?.phone || ''
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Kirim Ulang Slip WA</span>
                    </a>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== 3. BUKU KASBON ==================== */}
      {subTab === 'kasbon' && (
        <section className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-violet-200 bg-violet-50/80 p-3.5">
              <p className="text-[11px] font-bold text-violet-900">
                Kasbon Karyawan
              </p>
              <p className="mt-1 text-base font-extrabold text-violet-950">
                {formatRupiah(kasbonSummary.unpaidKaryawan)}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5">
              <p className="text-[11px] font-bold text-amber-900">
                Kasbon Pelanggan
              </p>
              <p className="mt-1 text-base font-extrabold text-amber-950">
                {formatRupiah(kasbonSummary.unpaidPelanggan)}
              </p>
            </div>
          </div>

          {kasbons.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-5 text-center text-xs text-stone-500">
              Belum ada catatan kasbon. Catat kasbon baru dari Tab{' '}
              <strong>Belanja → Kasbon</strong>.
            </div>
          ) : (
            <div className="space-y-2.5">
              {kasbons.map((k) => {
                const isPaid = k.status === KASBON_STATUS.LUNAS;
                const isCancelled =
                  isPaid &&
                  (Number(k.paid_amount) || 0) === 0 &&
                  !k.repayment_source;
                const sisa = Math.max(
                  0,
                  (Number(k.amount) || 0) - (Number(k.paid_amount) || 0)
                );
                return (
                  <article
                    key={k.id}
                    className={`rounded-2xl border p-3.5 text-xs shadow-xs ${
                      isPaid
                        ? 'border-stone-200 bg-stone-50/80 opacity-75'
                        : 'border-violet-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p
                          className={`text-sm font-extrabold ${
                            isCancelled
                              ? 'text-stone-400 line-through'
                              : 'text-stone-900'
                          }`}
                        >
                          {k.borrower_name}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-900">
                            {k.borrower_type === KASBON_BORROWER_TYPES.KARYAWAN
                              ? 'Karyawan'
                              : 'Pelanggan'}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isCancelled
                                ? 'bg-stone-200 text-stone-700'
                                : isPaid
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {isCancelled
                              ? 'Dibatalkan'
                              : isPaid
                                ? 'Lunas'
                                : 'Belum Lunas'}
                          </span>
                          <span className="text-[10px] text-stone-500">
                            {formatJam(k.created_at)}
                          </span>
                        </div>
                        {k.notes && (
                          <p className="mt-1 text-stone-600">{k.notes}</p>
                        )}
                      </div>

                      <div className="text-right">
                        <p className="text-sm font-extrabold text-stone-900">
                          {formatRupiah(isPaid ? k.amount : sisa)}
                        </p>
                        {!isPaid && k.paid_amount > 0 && (
                          <p className="text-[10px] text-stone-500">
                            Dari {formatRupiah(k.amount)}
                          </p>
                        )}
                      </div>
                    </div>

                    {!isPaid && (
                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-stone-100 pt-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleMarkKasbonPaid(k.id, EXPENSE_SOURCES.LACI)
                          }
                          className="min-h-[44px] rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-100 active:scale-95"
                        >
                          Lunas (Masuk Laci)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleMarkKasbonPaid(k.id, EXPENSE_SOURCES.TRANSFER)
                          }
                          className="min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-2 text-[11px] font-extrabold text-stone-700 hover:bg-stone-100 active:scale-95"
                        >
                          Lunas (Transfer)
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== 4. KELOLA DATA KARYAWAN ==================== */}
      {subTab === 'karyawan' && (
        <section className="space-y-4">
          <form
            onSubmit={handleSaveEmployee}
            className="space-y-3 rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-stone-900">
                {editingEmpId ? 'Ubah Data Karyawan' : 'Tambah Karyawan Baru'}
              </h3>
              {editingEmpId && (
                <button
                  type="button"
                  onClick={resetEmpForm}
                  className="text-xs font-bold text-stone-500"
                >
                  Batal
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="emp-name"
                  className="block text-xs font-bold text-stone-700"
                >
                  Nama Karyawan
                </label>
                <input
                  id="emp-name"
                  type="text"
                  placeholder="Mis. Mas Andi"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="emp-position"
                  className="block text-xs font-bold text-stone-700"
                >
                  Posisi
                </label>
                <input
                  id="emp-position"
                  type="text"
                  placeholder="Kasir / Racik Mie"
                  value={empPosition}
                  onChange={(e) => setEmpPosition(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="emp-phone"
                className="block text-xs font-bold text-stone-700"
              >
                Nomor WhatsApp (Opsional — untuk kirim slip gaji)
              </label>
              <input
                id="emp-phone"
                type="tel"
                placeholder="08123456789"
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
              />
            </div>

            <div>
              <p className="text-xs font-bold text-stone-700">Skema Gaji</p>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {Object.entries(PAY_TYPE_LABELS).map(([typeId, label]) => (
                  <button
                    key={typeId}
                    type="button"
                    onClick={() => setEmpPayType(typeId)}
                    className={`min-h-[48px] rounded-xl border text-xs font-extrabold ${
                      empPayType === typeId
                        ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                        : 'border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="emp-salary"
                  className="block text-xs font-bold text-stone-700"
                >
                  Gaji ({PAY_TYPE_LABELS[empPayType]})
                </label>
                <input
                  id="emp-salary"
                  type="text"
                  inputMode="numeric"
                  placeholder="75.000"
                  value={
                    empBaseSalary
                      ? new Intl.NumberFormat('id-ID').format(
                          Number(String(empBaseSalary).replace(/\D/g, '')) || 0
                        )
                      : ''
                  }
                  onChange={(e) =>
                    setEmpBaseSalary(e.target.value.replace(/\D/g, ''))
                  }
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="emp-meal"
                  className="block text-xs font-bold text-stone-700"
                >
                  Uang Makan / Hari
                </label>
                <input
                  id="emp-meal"
                  type="text"
                  inputMode="numeric"
                  placeholder="0 (opsional)"
                  value={
                    empMealAllowance
                      ? new Intl.NumberFormat('id-ID').format(
                          Number(String(empMealAllowance).replace(/\D/g, '')) || 0
                        )
                      : ''
                  }
                  onChange={(e) =>
                    setEmpMealAllowance(e.target.value.replace(/\D/g, ''))
                  }
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingEmp}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-xs hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>
                {savingEmp
                  ? 'Menyimpan...'
                  : editingEmpId
                    ? 'Simpan Perubahan Karyawan'
                    : 'Tambah Karyawan'}
              </span>
            </button>
          </form>

          {/* Daftar Karyawan */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-stone-600">
              Daftar Karyawan ({employees.length})
            </p>
            {employees.map((emp) => {
              const isActive = emp.is_active !== false;
              return (
                <div
                  key={emp.id}
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-3.5 shadow-xs ${
                    isActive
                      ? 'border-stone-200 bg-white'
                      : 'border-stone-200 bg-stone-100 opacity-70'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-stone-900">
                      {emp.name}
                    </p>
                    <p className="text-xs text-stone-600">
                      {emp.position} • {PAY_TYPE_LABELS[emp.pay_type]}{' '}
                      <strong>{formatRupiah(emp.base_salary)}</strong>
                    </p>
                    {emp.meal_allowance > 0 && (
                      <p className="text-[11px] text-stone-500">
                        + Uang makan {formatRupiah(emp.meal_allowance)}/hari
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await upsertEmployee({ ...emp, is_active: !isActive });
                        triggerSync();
                      }}
                      className={`min-h-[44px] rounded-xl border px-2.5 text-[11px] font-bold ${
                        isActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-stone-300 bg-white text-stone-600'
                      }`}
                    >
                      {isActive ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Ubah ${emp.name}`}
                      onClick={() => {
                        setEditingEmpId(emp.id);
                        setEmpName(emp.name);
                        setEmpPosition(emp.position || 'Karyawan');
                        setEmpPhone(emp.phone || '');
                        setEmpPayType(emp.pay_type || PAY_TYPES.HARIAN);
                        setEmpBaseSalary(String(emp.base_salary || ''));
                        setEmpMealAllowance(String(emp.meal_allowance || ''));
                        setEmpIsActive(emp.is_active !== false);
                      }}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:text-[#9A3412]"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
