import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Flame,
  Store,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { db } from '../db/db';
import {
  getMonthlyProfitCalendar,
  parseDateKeyLocal,
  setDateHolidayStatus,
} from '../db/holidayOps';
import { getLocalDateKey } from '../db/operations';
import { useSync } from '../hooks/useSync';
import { formatRupiah, formatTanggalHariIni } from '../utils/format';

const WEEKDAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function formatShortCompactRp(value) {
  const abs = Math.abs(Math.round(Number(value) || 0));
  const sign = value < 0 ? '-' : value > 0 ? '+' : '';
  if (abs >= 1000000) {
    return `${sign}${(abs / 1000000).toFixed(1).replace('.0', '')}jt`;
  }
  if (abs >= 1000) {
    return `${sign}${Math.round(abs / 1000)}rb`;
  }
  return `${sign}${abs}`;
}

function getMonthTitle(year, monthIndex) {
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, monthIndex, 1));
}

export function ProfitCalendarPanel({ ojolPct }) {
  const { triggerSync } = useSync();
  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [calendarData, setCalendarData] = useState(null);

  // Trigger re-query live setiap ada perubahan tabel utama di Dexie
  const liveVersion = useLiveQuery(
    async () => {
      const [t, e, h, o] = await Promise.all([
        db.transactions.count(),
        db.expenses.count(),
        db.warung_holidays.count(),
        db.other_incomes.count(),
      ]);
      const hUpdated = (await db.warung_holidays.toArray())
        .map((r) => `${r.date}:${r.is_closed}`)
        .join('|');
      return `${t}-${e}-${h}-${o}-${hUpdated}`;
    },
    [],
    ''
  );

  useEffect(() => {
    let active = true;
    getMonthlyProfitCalendar({
      year: viewYear,
      monthIndex: viewMonth,
      ojolCommissionPct: ojolPct,
    }).then((res) => {
      if (active) setCalendarData(res);
    });
    return () => {
      active = false;
    };
  }, [viewYear, viewMonth, ojolPct, liveVersion]);

  const shiftMonth = (delta) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    setSelectedDateKey(
      getLocalDateKey(new Date(next.getFullYear(), next.getMonth(), 1))
    );
  };

  // Offset kolom awal agar kalender mulai hari Senin (0=Sen .. 6=Min)
  const leadingBlanks = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    return firstDow === 0 ? 6 : firstDow - 1;
  }, [viewYear, viewMonth]);

  const selectedDay = useMemo(() => {
    if (!calendarData?.days?.length) return null;
    return (
      calendarData.days.find((d) => d.dateKey === selectedDateKey) ||
      calendarData.days[0]
    );
  }, [calendarData, selectedDateKey]);

  // Data grafik batang untung/rugi harian (hanya hari yang ada aktivitas atau maks 14 hari terakhir aktif)
  const activeProfitDays = useMemo(() => {
    if (!calendarData?.days?.length) return [];
    const withData = calendarData.days.filter((d) => d.hasActivity);
    return withData.slice(-12);
  }, [calendarData]);

  const maxAbsProfit = useMemo(() => {
    if (activeProfitDays.length === 0) return 1;
    return Math.max(1, ...activeProfitDays.map((d) => Math.abs(d.profit)));
  }, [activeProfitDays]);

  return (
    <section className="space-y-4">
      {/* Header Navigasi Bulan & Ringkasan */}
      <div className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Bulan sebelumnya"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 active:scale-95"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div className="text-center">
            <h3 className="text-sm font-extrabold capitalize text-stone-900">
              {getMonthTitle(viewYear, viewMonth)}
            </h3>
            <p className="text-[11px] text-stone-500">
              Ketuk tanggal untuk lihat rincian hari itu
            </p>
          </div>

          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Bulan berikutnya"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 active:scale-95"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* Ringkasan Angka Bulan Ini */}
        {calendarData && (
          <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3">
              <p className="text-[11px] font-bold text-emerald-900">
                Untung Bersih Bulan Ini
              </p>
              <p
                className={`mt-1 text-base font-extrabold ${
                  calendarData.totalProfit >= 0
                    ? 'text-emerald-900'
                    : 'text-rose-700'
                }`}
              >
                {formatRupiah(calendarData.totalProfit)}
              </p>
            </div>
            <div className="rounded-xl border border-orange-200 bg-orange-50/80 p-3">
              <p className="text-[11px] font-bold text-[#9A3412]">
                Rata-rata / Hari Buka
              </p>
              <p className="mt-1 text-base font-extrabold text-stone-900">
                {formatRupiah(calendarData.avgProfitPerOpenDay)}
              </p>
              <p className="mt-0.5 text-[10px] text-stone-500">
                {calendarData.openDaysWithActivity} buka •{' '}
                {calendarData.holidayDaysCount} libur
              </p>
            </div>
          </div>
        )}

        {/* Grid Kalender Bulanan */}
        <div className="mt-3.5">
          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[10px] font-extrabold text-stone-500">
            {WEEKDAY_HEADERS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leadingBlanks }).map((_, idx) => (
              <div key={`blank-${idx}`} className="h-12" />
            ))}

            {(calendarData?.days || []).map((dayObj) => {
              const isSelected = selectedDay?.dateKey === dayObj.dateKey;
              const isToday = dayObj.dateKey === todayKey;

              let cellTone = 'border-stone-200 bg-stone-50/70 text-stone-700';
              if (dayObj.holiday.isClosed) {
                cellTone = 'border-stone-200 bg-stone-100 text-stone-500';
              } else if (dayObj.hasActivity && dayObj.profit > 0) {
                cellTone =
                  'border-emerald-200 bg-emerald-50 text-emerald-950';
              } else if (dayObj.hasActivity && dayObj.profit < 0) {
                cellTone = 'border-rose-200 bg-rose-50 text-rose-950';
              }

              return (
                <button
                  key={dayObj.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(dayObj.dateKey)}
                  className={`flex h-12 flex-col items-center justify-between rounded-xl border p-1 text-center transition active:scale-95 ${cellTone} ${
                    isSelected
                      ? 'ring-2 ring-[#9A3412]'
                      : isToday
                        ? 'ring-1 ring-amber-500'
                        : ''
                  }`}
                >
                  <span className="text-[11px] font-extrabold leading-none">
                    {dayObj.day}
                  </span>
                  {dayObj.holiday.isClosed ? (
                    <span className="text-[8px] font-bold uppercase opacity-75">
                      Libur
                    </span>
                  ) : dayObj.hasActivity ? (
                    <span
                      className={`max-w-full truncate text-[8.5px] font-extrabold leading-none ${
                        dayObj.profit >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {formatShortCompactRp(dayObj.profit)}
                    </span>
                  ) : (
                    <span className="text-[8px] opacity-30">•</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Legenda Warna */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3 text-[10px] font-bold text-stone-500">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs border border-emerald-300 bg-emerald-100" />
              Untung
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs border border-rose-300 bg-rose-100" />
              Rugi / Stok Besar
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs border border-stone-300 bg-stone-200" />
              Libur
            </span>
          </div>
        </div>
      </div>

      {/* Kartu Rincian Tanggal Terpilih */}
      {selectedDay && (
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-stone-900">
                <CalendarDays className="h-4 w-4 text-[#9A3412]" />
                <span>
                  {formatTanggalHariIni(parseDateKeyLocal(selectedDay.dateKey))}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-stone-500">
                {selectedDay.holiday.isClosed
                  ? `Status: Libur (${selectedDay.holiday.reason})`
                  : `${selectedDay.transactionCount} transaksi • ${selectedDay.portionsSold} porsi terjual`}
              </p>
            </div>

            <button
              type="button"
              onClick={async () => {
                await setDateHolidayStatus({
                  dateKey: selectedDay.dateKey,
                  isClosed: !selectedDay.holiday.isClosed,
                  reason: selectedDay.holiday.isClosed
                    ? 'Buka khusus'
                    : 'Warung libur',
                  markEmployeesOff: !selectedDay.holiday.isClosed,
                });
                triggerSync();
              }}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-extrabold ${
                selectedDay.holiday.isClosed
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-950'
              }`}
            >
              {selectedDay.holiday.isClosed ? (
                <>
                  <Store className="h-3.5 w-3.5" />
                  <span>Set Buka</span>
                </>
              ) : (
                <>
                  <CalendarOff className="h-3.5 w-3.5" />
                  <span>Set Libur</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-3 space-y-1.5 border-t border-stone-100 pt-3 text-xs">
            <div className="flex justify-between text-stone-600">
              <span>Uang Masuk Bersih (Omzet + Lain)</span>
              <span className="font-bold text-emerald-700">
                +{formatRupiah(selectedDay.salesNet + selectedDay.otherRevenue)}
              </span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Belanja Bahan &amp; Operasional</span>
              <span className="font-bold text-rose-700">
                -{formatRupiah(selectedDay.totalWarungExpense)}
              </span>
            </div>
            {selectedDay.expensePrive > 0 && (
              <div className="flex justify-between text-stone-500">
                <span>Ambil Pribadi (Prive — di luar laba)</span>
                <span className="font-semibold">
                  {formatRupiah(selectedDay.expensePrive)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-dashed border-stone-200 pt-2">
              <span className="font-extrabold text-stone-900">
                Untung / Rugi Bersih
              </span>
              <span
                className={`text-base font-extrabold ${
                  selectedDay.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatRupiah(selectedDay.profit)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Grafik Batang Untung / Rugi per Hari (Diverging Bar Chart) */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-extrabold text-stone-900">
            Grafik Untung / Rugi Harian
          </h4>
          <div className="flex items-center gap-2 text-[10px] font-bold">
            <span className="flex items-center gap-1 text-emerald-700">
              <TrendingUp className="h-3 w-3" /> Untung
            </span>
            <span className="flex items-center gap-1 text-rose-700">
              <TrendingDown className="h-3 w-3" /> Rugi
            </span>
          </div>
        </div>

        {activeProfitDays.length === 0 ? (
          <p className="mt-3 text-center text-xs text-stone-500">
            Belum ada catatan transaksi atau belanja pada bulan ini.
          </p>
        ) : (
          <div className="mt-4">
            <div className="relative flex h-40 items-center justify-between gap-1.5">
              {/* Garis 0 horizontal */}
              <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-stone-300" />

              {activeProfitDays.map((dayObj) => {
                const ratio = Math.max(
                  10,
                  Math.round((Math.abs(dayObj.profit) / maxAbsProfit) * 100)
                );
                const isPositive = dayObj.profit >= 0;
                return (
                  <button
                    key={dayObj.dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(dayObj.dateKey)}
                    title={`Tgl ${dayObj.day}: ${formatRupiah(dayObj.profit)}`}
                    className="flex h-full flex-1 flex-col items-center"
                  >
                    {/* Separuh atas (Untung) */}
                    <div className="flex h-1/2 w-full items-end justify-center pb-0.5">
                      {isPositive && (
                        <div
                          style={{ height: `${ratio}%` }}
                          className="w-3.5 rounded-t-md bg-emerald-500 transition-all"
                        />
                      )}
                    </div>
                    {/* Separuh bawah (Rugi) */}
                    <div className="flex h-1/2 w-full items-start justify-center pt-0.5">
                      {!isPositive && (
                        <div
                          style={{ height: `${ratio}%` }}
                          className="w-3.5 rounded-b-md bg-rose-500 transition-all"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-1 flex justify-between gap-1.5 text-center">
              {activeProfitDays.map((dayObj) => (
                <span
                  key={dayObj.dateKey}
                  className="flex-1 text-[9px] font-bold text-stone-500"
                >
                  {dayObj.day}
                </span>
              ))}
            </div>
          </div>
        )}

        {calendarData?.bestDay && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
            <Flame className="h-4 w-4 shrink-0 text-orange-600" />
            <span>
              Hari paling ramai bulan ini: tanggal{' '}
              <strong>{calendarData.bestDay.day}</strong> (Omzet{' '}
              <strong>
                {formatRupiah(
                  calendarData.bestDay.salesNet +
                    calendarData.bestDay.otherRevenue
                )}
              </strong>
              ).
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
