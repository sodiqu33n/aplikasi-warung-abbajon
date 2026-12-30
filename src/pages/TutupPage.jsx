import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  ArrowUpCircle,
  Banknote,
  CalendarCheck2,
  CalendarOff,
  Check,
  CheckCircle2,
  Copy,
  MessageCircle,
  Pencil,
  Save,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ATTENDANCE_STATUS, db } from '../db/db';
import {
  DAY_NAMES_ID,
  deleteHolidayRecord,
  getAllHolidayRecords,
  getHolidayMap,
  getWeeklyOffDays,
  resolveDayHolidayStatus,
  setDateHolidayStatus,
  setHolidayDateRange,
  setWeeklyOffDays,
} from '../db/holidayOps';
import { deleteCloudRecord } from '../lib/sync';
import {
  getLocalDateKey,
  getRecentDailyClosings,
  getTodayDailyClosing,
  getTodaySummary,
  saveDailyClosing,
} from '../db/operations';
import {
  getAttendanceMapByDate,
  setEmployeeAttendance,
} from '../db/payrollOps';
import { useSync } from '../hooks/useSync';
import { formatJam, formatRupiah, formatTanggalHariIni } from '../utils/format';
import {
  buildWhatsAppClosingReport,
  buildWhatsAppUrl,
  getDrawerStatusMeta,
} from '../utils/whatsapp';

const QUICK_OPENING_AMOUNTS = [
  { label: 'Rp 100rb', value: 100000 },
  { label: 'Rp 200rb', value: 200000 },
  { label: 'Rp 300rb', value: 300000 },
  { label: 'Rp 500rb', value: 500000 },
];

function getOpeningCashStorageKey(dateKey) {
  return `abbajon_opening_cash_${dateKey}`;
}

function readStoredOpeningCash(dateKey) {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(getOpeningCashStorageKey(dateKey)) || '';
  } catch {
    return '';
  }
}

function writeStoredOpeningCash(dateKey, digitsValue) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getOpeningCashStorageKey(dateKey), digitsValue);
  } catch {
    // Abaikan jika penyimpanan browser terbatas
  }
}

export function TutupPage() {
  const { isOwner } = useAuth();
  const { triggerSync } = useSync();
  const todayDateKey = getLocalDateKey();
  const [weeklyOffDays, setWeeklyOffDaysState] = useState(() =>
    getWeeklyOffDays()
  );
  const [rangeStartDate, setRangeStartDate] = useState(() => getLocalDateKey());
  const [rangeDurationDays, setRangeDurationDays] = useState('1');
  const [rangeReason, setRangeReason] = useState('');
  const [savingRange, setSavingRange] = useState(false);
  const [openingInput, setOpeningInput] = useState(() =>
    readStoredOpeningCash(todayDateKey)
  );
  const [actualInput, setActualInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const hydratedDateRef = useRef('');

  const summary = useLiveQuery(() => getTodaySummary(), [], {
    transactionCount: 0,
    voidedCount: 0,
    totalSales: 0,
    cashSales: 0,
    qrisSales: 0,
    ojolSales: 0,
    nonCashSales: 0,
    totalExpenses: 0,
    laciExpenses: 0,
    transferExpenses: 0,
    priveExpenses: 0,
    kasbonExpenses: 0,
    laciKasbonRepayments: 0,
    laciOtherIncomes: 0,
    laciTransferDelta: 0,
    netCash: 0,
  });

  const todayClosing = useLiveQuery(() => getTodayDailyClosing(), [], null);
  const recentClosings = useLiveQuery(() => getRecentDailyClosings(5), [], []);
  const employees = useLiveQuery(
    () => db.employees.orderBy('name').toArray(),
    [],
    []
  );
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.is_active !== false),
    [employees]
  );
  const todayAttendanceMap = useLiveQuery(
    () => getAttendanceMapByDate(todayDateKey),
    [todayDateKey],
    {}
  );
  const holidayMap = useLiveQuery(() => getHolidayMap(), [], {});
  const allHolidayRecords = useLiveQuery(() => getAllHolidayRecords(), [], []);
  const todayHoliday = useMemo(
    () => resolveDayHolidayStatus(todayDateKey, holidayMap, weeklyOffDays),
    [todayDateKey, holidayMap, weeklyOffDays]
  );

  const toggleRoutineOffDay = (dayNum) => {
    const exists = weeklyOffDays.includes(dayNum);
    const next = exists
      ? weeklyOffDays.filter((d) => d !== dayNum)
      : [...weeklyOffDays, dayNum];
    const saved = setWeeklyOffDays(next);
    setWeeklyOffDaysState(saved);
  };

  // Jika hari ini sudah pernah simpan Tutup Warung di Dexie, muat angkanya sekali per tanggal
  useEffect(() => {
    if (!todayClosing || hydratedDateRef.current === todayDateKey) return;
    hydratedDateRef.current = todayDateKey;
    setOpeningInput(String(todayClosing.opening_cash ?? 0));
    setActualInput(String(todayClosing.actual_cash ?? 0));
    writeStoredOpeningCash(todayDateKey, String(todayClosing.opening_cash ?? 0));
  }, [todayClosing, todayDateKey]);

  const openingCash = Number(String(openingInput).replace(/\D/g, '')) || 0;
  const hasActualInput = actualInput.trim() !== '';
  const actualCash = hasActualInput
    ? Number(String(actualInput).replace(/\D/g, '')) || 0
    : null;

  // Rumus Laci: Modal Awal + Penjualan Tunai + Pelunasan Kasbon + Pemasukan Lain Laci + Pindah Saldo Laci - Pengeluaran Laci
  const laciKasbonIn = Number(summary.laciKasbonRepayments) || 0;
  const laciOtherIn = Number(summary.laciOtherIncomes) || 0;
  const laciTransferNet = Number(summary.laciTransferDelta) || 0;
  const expectedCash =
    openingCash +
    summary.cashSales +
    laciKasbonIn +
    laciOtherIn +
    laciTransferNet -
    summary.laciExpenses;
  const discrepancy = hasActualInput ? actualCash - expectedCash : null;
  const statusMeta = hasActualInput ? getDrawerStatusMeta(discrepancy) : null;

  const reportText = useMemo(
    () =>
      buildWhatsAppClosingReport({
        date: new Date(),
        summary,
        openingCash,
        expectedCash,
        actualCash,
      }),
    [summary, openingCash, expectedCash, actualCash]
  );

  const whatsAppUrl = useMemo(() => buildWhatsAppUrl(reportText), [reportText]);

  const handleOpeningChange = (digitsOnly) => {
    setOpeningInput(digitsOnly);
    writeStoredOpeningCash(todayDateKey, digitsOnly);
    setErrorMsg('');
  };

  const handleActualChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '');
    setActualInput(digitsOnly);
    setErrorMsg('');
  };

  const handleSaveClosing = async () => {
    if (!hasActualInput) {
      setErrorMsg('Masukkan jumlah uang fisik di laci terlebih dahulu.');
      return;
    }

    try {
      setIsSaving(true);
      setErrorMsg('');
      const saved = await saveDailyClosing({
        dateKey: todayDateKey,
        openingCash,
        expectedCash,
        actualCash,
        totalSales: summary.totalSales,
        totalExpenses: summary.totalExpenses,
        netCash: summary.netCash,
      });

      const savedStatus = getDrawerStatusMeta(saved.discrepancy);
      setSuccessMsg(
        `Catatan Tutup Warung hari ini tersimpan! Status laci: ${savedStatus.label}.`
      );
      triggerSync();
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal menyimpan Tutup Warung.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyReport = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
      } else {
        const temp = document.createElement('textarea');
        temp.value = reportText;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMsg('Gagal menyalin teks. Silakan salin manual dari kotak pratinjau.');
    }
  };

  const statusCardStyles = {
    klop: {
      box: 'border-emerald-300 bg-emerald-50 text-emerald-950',
      badge: 'bg-emerald-600 text-white',
      Icon: CheckCircle2,
    },
    lebih: {
      box: 'border-sky-300 bg-sky-50 text-sky-950',
      badge: 'bg-sky-600 text-white',
      Icon: ArrowUpCircle,
    },
    kurang: {
      box: 'border-rose-300 bg-rose-50 text-rose-950',
      badge: 'bg-rose-600 text-white',
      Icon: AlertCircle,
    },
  };

  const activeStatusStyle = statusMeta
    ? statusCardStyles[statusMeta.type]
    : null;
  const ActiveStatusIcon = activeStatusStyle?.Icon;

  return (
    <div className="space-y-4">
      {/* Notifikasi tersimpan */}
      {successMsg && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-emerald-950 shadow-xs"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <p className="text-xs font-bold leading-relaxed">{successMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            aria-label="Tutup pemberitahuan tutup warung"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header Tutup Warung */}
      <section className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-stone-900">
              Tutup Warung
            </h2>
            <p className="mt-0.5 text-xs text-stone-600">
              {formatTanggalHariIni()}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
              todayClosing
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-900'
            }`}
          >
            {todayClosing ? 'Sudah Tutup' : 'Belum Tutup'}
          </span>
        </div>

        {/* Input Modal Awal Laci */}
        <div className="mt-3.5 border-t border-stone-100 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="opening-cash-input"
              className="text-xs font-bold text-stone-800"
            >
              Modal Awal Laci Hari Ini (Rp)
            </label>
            <span className="text-[11px] text-stone-500">
              Bisa diisi pagi / saat tutup
            </span>
          </div>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-stone-400">
              Rp
            </span>
            <input
              id="opening-cash-input"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={
                openingInput !== ''
                  ? new Intl.NumberFormat('id-ID').format(openingCash)
                  : ''
              }
              onChange={(e) =>
                handleOpeningChange(e.target.value.replace(/\D/g, ''))
              }
              className="min-h-[52px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-10 pr-3.5 text-lg font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
            />
          </div>

          {/* Tombol cepat modal awal */}
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {QUICK_OPENING_AMOUNTS.map(({ label, value }) => (
              <button
                key={value}
                type="button"
                onClick={() => handleOpeningChange(String(value))}
                className={`min-h-[48px] rounded-xl border text-xs font-bold transition active:scale-95 ${
                  openingCash === value && openingInput !== ''
                    ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Hitung Otomatis Uang Tunai Seharusnya */}
      <section
        aria-label="Hitungan uang di laci"
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-[#9A3412]" />
          <h3 className="text-sm font-extrabold text-stone-900">
            Hitungan Uang Laci Hari Ini
          </h3>
        </div>

        <div className="mt-3 space-y-2.5 text-sm">
          <div className="flex items-center justify-between text-stone-600">
            <span>Modal Awal Laci</span>
            <span className="font-bold text-stone-900">
              {formatRupiah(openingCash)}
            </span>
          </div>
          <div className="flex items-center justify-between text-stone-600">
            <span>Penjualan Tunai Hari Ini</span>
            <span className="font-bold text-emerald-700">
              +{formatRupiah(summary.cashSales)}
            </span>
          </div>
          {laciKasbonIn > 0 && (
            <div className="flex items-center justify-between text-stone-600">
              <span>Pelunasan Kasbon ke Laci</span>
              <span className="font-bold text-emerald-700">
                +{formatRupiah(laciKasbonIn)}
              </span>
            </div>
          )}
          {laciOtherIn > 0 && (
            <div className="flex items-center justify-between text-stone-600">
              <span>Pemasukan Lain ke Laci</span>
              <span className="font-bold text-emerald-700">
                +{formatRupiah(laciOtherIn)}
              </span>
            </div>
          )}
          {laciTransferNet !== 0 && (
            <div className="flex items-center justify-between text-stone-600">
              <span>Pindah Saldo Laci / Bank</span>
              <span
                className={`font-bold ${
                  laciTransferNet >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {laciTransferNet >= 0 ? '+' : '-'}
                {formatRupiah(Math.abs(laciTransferNet))}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between text-stone-600">
            <span>Pengeluaran dari Uang Laci</span>
            <span className="font-bold text-rose-700">
              -{formatRupiah(summary.laciExpenses)}
            </span>
          </div>

          <div className="rounded-xl border border-orange-200 bg-orange-50/80 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-stone-800">
                Uang Tunai Seharusnya
              </span>
              <span
                data-testid="expected-cash-value"
                className="text-lg font-extrabold text-[#9A3412]"
              >
                {formatRupiah(expectedCash)}
              </span>
            </div>
          </div>
        </div>

        {/* Input Uang Fisik di Laci */}
        <div className="mt-4 border-t border-stone-100 pt-4">
          <label
            htmlFor="actual-cash-input"
            className="flex items-center gap-1.5 text-xs font-extrabold text-stone-800"
          >
            <Banknote className="h-4 w-4 text-[#9A3412]" />
            <span>Uang Fisik di Laci (Rp)</span>
          </label>
          <p className="mt-0.5 text-[11px] text-stone-500">
            Hitung seluruh uang kertas &amp; koin yang ada di laci saat tutup.
          </p>

          <div className="relative mt-2">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-stone-400">
              Rp
            </span>
            <input
              id="actual-cash-input"
              type="text"
              inputMode="numeric"
              placeholder="Masukkan hasil hitung uang di laci"
              value={
                hasActualInput
                  ? new Intl.NumberFormat('id-ID').format(actualCash)
                  : ''
              }
              onChange={handleActualChange}
              className="min-h-[54px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-10 pr-3.5 text-lg font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
            />
          </div>

          {/* Deteksi Selisih Real-Time */}
          {statusMeta && activeStatusStyle && ActiveStatusIcon && (
            <div
              role="status"
              data-testid="drawer-status-card"
              className={`mt-3 rounded-2xl border p-3.5 ${activeStatusStyle.box}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ActiveStatusIcon className="h-5 w-5 shrink-0" />
                  <span className="text-xs font-bold">Status Laci</span>
                </div>
                <span
                  data-testid="drawer-status-label"
                  className={`rounded-full px-3 py-1 text-xs font-extrabold ${activeStatusStyle.badge}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <p className="mt-1.5 text-xs opacity-90">{statusMeta.detail}</p>
            </div>
          )}
        </div>

        {errorMsg && (
          <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
            {errorMsg}
          </p>
        )}

        {/* Tombol Simpan Tutup Warung */}
        <button
          type="button"
          disabled={isSaving}
          onClick={handleSaveClosing}
          className="mt-4 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md shadow-orange-950/15 transition hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
        >
          <Save className="h-5 w-5" />
          <span>
            {isSaving
              ? 'Menyimpan...'
              : todayClosing
                ? 'Perbarui Tutup Warung'
                : 'Simpan Tutup Warung'}
          </span>
        </button>
      </section>

      {/* Absensi Cepat Karyawan Hari Ini (jika ada karyawan aktif) */}
      {activeEmployees.length > 0 && (
        <section
          aria-label="Absensi cepat karyawan hari ini"
          className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
        >
          <h3 className="text-sm font-extrabold text-stone-900">
            Absensi Karyawan Hari Ini
          </h3>
          <p className="mt-0.5 text-[11px] text-stone-500">
            Pastikan kehadiran hari ini sudah dicentang sebelum tutup warung.
          </p>
          <div className="mt-3 space-y-2">
            {activeEmployees.map((emp) => {
              const status = todayAttendanceMap[emp.id]?.status || '';
              return (
                <div
                  key={emp.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50/70 p-2.5"
                >
                  <span className="truncate text-xs font-extrabold text-stone-900">
                    {emp.name}
                  </span>
                  <div className="flex shrink-0 gap-1">
                    {[
                      { id: ATTENDANCE_STATUS.HADIR, label: 'Hadir' },
                      { id: ATTENDANCE_STATUS.SETENGAH, label: '½' },
                      { id: ATTENDANCE_STATUS.LIBUR, label: 'Libur' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={async () => {
                          await setEmployeeAttendance({
                            employeeId: emp.id,
                            dateKey: todayDateKey,
                            status: opt.id,
                          });
                          triggerSync();
                        }}
                        className={`min-h-[40px] rounded-lg border px-2.5 text-[11px] font-bold ${
                          status === opt.id
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-stone-200 bg-white text-stone-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Pengaturan Warung Libur (Default Senin) */}
      <section
        aria-label="Pengaturan warung libur"
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarOff className="h-5 w-5 text-[#9A3412]" />
            <div>
              <h3 className="text-sm font-extrabold text-stone-900">
                Status Buka &amp; Warung Libur
              </h3>
              <p className="text-[11px] text-stone-500">
                {todayHoliday.isClosed
                  ? `Hari ini Libur (${todayHoliday.reason})`
                  : 'Hari ini Warung Buka'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await setDateHolidayStatus({
                dateKey: todayDateKey,
                isClosed: !todayHoliday.isClosed,
                reason: todayHoliday.isClosed
                  ? 'Buka khusus hari ini'
                  : 'Warung libur hari ini',
                markEmployeesOff: !todayHoliday.isClosed,
              });
              triggerSync();
            }}
            className={`min-h-[40px] shrink-0 rounded-xl px-3 text-xs font-extrabold transition active:scale-95 ${
              todayHoliday.isClosed
                ? 'bg-emerald-600 text-white'
                : 'border border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            {todayHoliday.isClosed ? 'Buka Hari Ini' : 'Liburkan Hari Ini'}
          </button>
        </div>

        {isOwner && (
          <div className="mt-3 space-y-3 border-t border-stone-100 pt-3">
            <div>
              <p className="text-[11px] font-bold text-stone-700">
                Jadwal Libur Rutin Mingguan (Default: Senin)
              </p>
              <div className="mt-2 grid grid-cols-7 gap-1">
                {DAY_NAMES_ID.map((dayName, idx) => {
                  const selected = weeklyOffDays.includes(idx);
                  return (
                    <button
                      key={dayName}
                      type="button"
                      onClick={() => toggleRoutineOffDay(idx)}
                      className={`min-h-[40px] rounded-lg border text-[10px] font-extrabold transition ${
                        selected
                          ? 'border-[#9A3412] bg-[#9A3412] text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700'
                      }`}
                    >
                      {dayName.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Jadwalkan Libur Khusus (Kapan & Berapa Lama) */}
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <p className="text-xs font-extrabold text-amber-950">
                Atur Jadwal Libur (Kapan &amp; Berapa Lama)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-stone-700">
                    Mulai Tanggal
                  </label>
                  <input
                    type="date"
                    value={rangeStartDate}
                    onChange={(e) => setRangeStartDate(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-2 text-xs font-bold text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-stone-700">
                    Berapa Hari?
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={rangeDurationDays}
                    onChange={(e) => setRangeDurationDays(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-extrabold text-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-5 gap-1">
                {[1, 2, 3, 5, 7].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRangeDurationDays(String(d))}
                    className={`min-h-[36px] rounded-lg border text-[11px] font-bold ${
                      Number(rangeDurationDays) === d
                        ? 'border-[#9A3412] bg-[#9A3412] text-white'
                        : 'border-amber-200 bg-white text-amber-950'
                    }`}
                  >
                    {d} hr
                  </button>
                ))}
              </div>

              <input
                type="text"
                placeholder="Alasan libur (mis. Libur Lebaran / Pulang Kampung)"
                value={rangeReason}
                onChange={(e) => setRangeReason(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 outline-none focus:border-[#9A3412]"
              />

              <button
                type="button"
                disabled={savingRange}
                onClick={async () => {
                  setSavingRange(true);
                  try {
                    const savedList = await setHolidayDateRange({
                      startDateKey: rangeStartDate,
                      durationDays: Number(rangeDurationDays) || 1,
                      reason: rangeReason.trim() || 'Warung libur',
                      markEmployeesOff: true,
                    });
                    setSuccessMsg(
                      `Jadwal libur ${savedList.length} hari (mulai ${rangeStartDate}) tersimpan.`
                    );
                    setRangeReason('');
                    triggerSync();
                  } finally {
                    setSavingRange(false);
                  }
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#9A3412] text-xs font-extrabold text-white active:scale-[0.98] disabled:opacity-50"
              >
                <CalendarOff className="h-4 w-4" />
                <span>
                  {savingRange
                    ? 'Menyimpan...'
                    : `Simpan Libur (${Number(rangeDurationDays) || 1} Hari)`}
                </span>
              </button>
            </div>

            {/* Daftar Jadwal Libur Tersimpan (Bisa Edit / Hapus) */}
            {allHolidayRecords.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-stone-600">
                  Catatan Jadwal Libur / Buka Khusus ({allHolidayRecords.length})
                </p>
                {allHolidayRecords.slice(0, 10).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-extrabold text-stone-900">
                        {rec.date}{' '}
                        <span
                          className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            rec.is_closed
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {rec.is_closed ? 'Libur' : 'Buka Khusus'}
                        </span>
                      </p>
                      {rec.reason && (
                        <p className="truncate text-[11px] text-stone-500">
                          {rec.reason}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Ubah jadwal ${rec.date}`}
                        onClick={() => {
                          setRangeStartDate(rec.date);
                          setRangeDurationDays('1');
                          setRangeReason(rec.reason || '');
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus jadwal ${rec.date}`}
                        onClick={async () => {
                          await deleteHolidayRecord(rec.id);
                          await deleteCloudRecord('warung_holidays', rec.id);
                          setSuccessMsg(`Catatan jadwal ${rec.date} dihapus.`);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Kirim Laporan ke WhatsApp + Pratinjau Teks */}
      <section
        aria-label="Kirim laporan WhatsApp"
        className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-emerald-600" />
          <h3 className="text-sm font-extrabold text-stone-900">
            Kirim Laporan ke WhatsApp
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-stone-600">
          Kirim ringkasan omzet, belanja, uang bersih, dan status laci langsung
          ke WhatsApp Pemilik.
        </p>

        <div className="mt-3 flex flex-col gap-2">
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-extrabold text-white shadow-md shadow-emerald-900/15 transition hover:bg-emerald-700 active:scale-[0.98]"
          >
            <MessageCircle className="h-5 w-5" />
            <span>Kirim Laporan ke WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={handleCopyReport}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-stone-50 px-4 text-xs font-extrabold text-stone-800 transition hover:bg-stone-100 active:scale-[0.98]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-700">Teks Laporan Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Salin Teks Laporan</span>
              </>
            )}
          </button>
        </div>

        {/* Pratinjau Format Pesan WhatsApp */}
        <div className="mt-3.5">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-stone-500">
            Pratinjau Pesan WhatsApp
          </p>
          <pre
            data-testid="whatsapp-preview"
            className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-emerald-200/80 bg-[#ECFDF5] p-3.5 font-sans text-xs leading-relaxed text-stone-800"
          >
            {reportText}
          </pre>
        </div>
      </section>

      {/* Riwayat Tutup Warung Tersimpan */}
      {recentClosings.length > 0 && (
        <section aria-label="Riwayat tutup warung" className="space-y-2">
          <div className="flex items-center gap-1.5">
            <CalendarCheck2 className="h-4 w-4 text-[#9A3412]" />
            <h3 className="text-sm font-bold text-stone-800">
              Riwayat Tutup Warung ({recentClosings.length})
            </h3>
          </div>
          {recentClosings.map((item) => {
            const meta = getDrawerStatusMeta(item.discrepancy);
            const badgeColor =
              meta.type === 'klop'
                ? 'bg-emerald-100 text-emerald-800'
                : meta.type === 'lebih'
                  ? 'bg-sky-100 text-sky-800'
                  : 'bg-rose-100 text-rose-800';
            return (
              <article
                key={item.id}
                className="rounded-2xl border border-stone-200 bg-white p-3.5 text-xs shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-stone-900">
                      {item.date}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Disimpan pukul {formatJam(item.updated_at)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${badgeColor}`}
                  >
                    {meta.label}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-stone-100 pt-2">
                  <div>
                    <p className="text-[10px] text-stone-500">Omzet</p>
                    <p className="font-bold text-stone-900">
                      {formatRupiah(item.total_sales)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">Seharusnya</p>
                    <p className="font-bold text-stone-900">
                      {formatRupiah(item.expected_cash)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-stone-500">Fisik Laci</p>
                    <p className="font-bold text-[#9A3412]">
                      {formatRupiah(item.actual_cash)}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
