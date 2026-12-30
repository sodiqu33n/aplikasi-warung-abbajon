import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Ban,
  Banknote,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  HandCoins,
  Home,
  Image as ImageIcon,
  Pencil,
  Search,
  ShoppingBag,
  Trash2,
  UserRound,
  X,
  Zap,
} from 'lucide-react';
import { PhotoLightbox } from '../components/PhotoLightbox';
import { useAuth } from '../contexts/AuthContext';
import {
  db,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  KASBON_BORROWER_TYPES,
  KASBON_STATUS,
  TRANSACTION_STATUS,
} from '../db/db';
import {
  deleteExpenseItem,
  getExpensesByPeriod,
  saveExpense,
  updateExpenseItem,
  voidExpense,
} from '../db/operations';
import { getAllKasbons, markKasbonPaid } from '../db/payrollOps';
import { useSync } from '../hooks/useSync';
import { deleteCloudRecord } from '../lib/sync';
import { formatJam, formatRupiah } from '../utils/format';
import { getTemplateIcon } from '../utils/icons';
import { compressReceiptImage } from '../utils/imageCompress';

const CATEGORY_OPTIONS = [
  {
    id: EXPENSE_CATEGORIES.BAHAN,
    label: 'Belanja Bahan',
    hint: 'Rutin pasar',
    badgeClass: 'bg-amber-100 text-amber-900',
    Icon: ShoppingBag,
  },
  {
    id: EXPENSE_CATEGORIES.OPERASIONAL,
    label: 'Operasional',
    hint: 'Listrik, air, gaji',
    badgeClass: 'bg-sky-100 text-sky-900',
    Icon: Zap,
  },
  {
    id: EXPENSE_CATEGORIES.PRIVE,
    label: 'Ambil Pribadi',
    hint: 'Keperluan rumah',
    badgeClass: 'bg-rose-100 text-rose-900',
    Icon: Home,
  },
  {
    id: EXPENSE_CATEGORIES.KASBON,
    label: 'Kasbon',
    hint: 'Utang orang',
    badgeClass: 'bg-violet-100 text-violet-900',
    Icon: HandCoins,
  },
];

const QUICK_EXPENSE_AMOUNTS = [
  { label: '10rb', value: 10000 },
  { label: '20rb', value: 20000 },
  { label: '50rb', value: 50000 },
  { label: '100rb', value: 100000 },
];

export function BelanjaPage() {
  const { isOwner } = useAuth();
  const { triggerSync } = useSync();
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [expensePeriod, setExpensePeriod] = useState('today');
  const [expenseSearch, setExpenseSearch] = useState('');
  const [deleteConfirmExpId, setDeleteConfirmExpId] = useState(null);
  const [itemName, setItemName] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES.BAHAN);
  const [source, setSource] = useState(EXPENSE_SOURCES.LACI);
  const [kasbonName, setKasbonName] = useState('');
  const [kasbonBorrowerType, setKasbonBorrowerType] = useState(
    KASBON_BORROWER_TYPES.PELANGGAN
  );
  const [kasbonEmployeeId, setKasbonEmployeeId] = useState('');
  const [qtyUnit, setQtyUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptPhoto, setReceiptPhoto] = useState('');
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState(null);
  const [voidTargetExp, setVoidTargetExp] = useState(null);
  const [voidExpReason, setVoidExpReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const amountInputRef = useRef(null);

  const templates = useLiveQuery(
    () => db.expense_templates.orderBy('sort_order').toArray(),
    [],
    []
  );

  const periodExpenses = useLiveQuery(
    () => getExpensesByPeriod(expensePeriod),
    [expensePeriod],
    []
  );

  const todayExpenses = useMemo(() => {
    const q = expenseSearch.trim().toLowerCase();
    if (!q) return periodExpenses;
    return periodExpenses.filter(
      (exp) =>
        String(exp.item_name || '').toLowerCase().includes(q) ||
        String(exp.notes || '').toLowerCase().includes(q)
    );
  }, [periodExpenses, expenseSearch]);
  const employees = useLiveQuery(
    () => db.employees.orderBy('name').toArray(),
    [],
    []
  );
  const allKasbons = useLiveQuery(() => getAllKasbons(), [], []);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.is_active !== false),
    [employees]
  );

  const unpaidKasbons = useMemo(
    () => allKasbons.filter((k) => k.status === KASBON_STATUS.BELUM_LUNAS),
    [allKasbons]
  );

  const activeTemplates = useMemo(
    () => templates.filter((item) => item.is_active !== false),
    [templates]
  );

  const expenseTotals = useMemo(() => {
    let total = 0;
    let laci = 0;
    let transfer = 0;
    for (const exp of todayExpenses) {
      if (exp.status === TRANSACTION_STATUS.VOIDED) continue;
      const val = Number(exp.amount) || 0;
      total += val;
      if (exp.source === EXPENSE_SOURCES.LACI) {
        laci += val;
      } else {
        transfer += val;
      }
    }
    return { total, laci, transfer };
  }, [todayExpenses]);

  const numericAmount = Number(String(amountInput).replace(/\D/g, '')) || 0;

  const handleSelectTemplate = (template) => {
    setItemName(template.name);
    setCategory(template.default_category || EXPENSE_CATEGORIES.BAHAN);
    setErrorMsg('');
    setSuccessMsg('');
    // Arahkan fokus ke kolom nominal agar kasir tinggal ketik harga
    setTimeout(() => {
      amountInputRef.current?.focus();
    }, 50);
  };

  const handleAmountChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '');
    setAmountInput(digitsOnly);
    setErrorMsg('');
  };

  const handlePhotoPick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      setIsCompressingPhoto(true);
      const compressed = await compressReceiptImage(file);
      setReceiptPhoto(compressed);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses foto nota.');
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    try {
      setIsSaving(true);
      if (editingExpenseId && isOwner) {
        const updated = await updateExpenseItem({
          id: editingExpenseId,
          itemName:
            itemName.trim() ||
            (category === EXPENSE_CATEGORIES.KASBON && kasbonName.trim()
              ? `Kasbon ${kasbonName.trim()}`
              : ''),
          category,
          amount: numericAmount,
          source,
          kasbonName,
          kasbonBorrowerType,
          kasbonEmployeeId:
            kasbonBorrowerType === KASBON_BORROWER_TYPES.KARYAWAN
              ? kasbonEmployeeId || null
              : null,
          qtyNote: qtyUnit.trim(),
          receiptPhoto,
          notes: notes.trim(),
        });
        for (const kid of updated.removedKasbonIds || []) {
          await deleteCloudRecord('kasbons', kid);
        }
        setSuccessMsg(
          `Catatan belanja "${updated.item_name}" (${formatRupiah(updated.amount)}) diperbarui.`
        );
        setEditingExpenseId(null);
      } else {
        const saved = await saveExpense({
          itemName:
            itemName.trim() ||
            (category === EXPENSE_CATEGORIES.KASBON && kasbonName.trim()
              ? `Kasbon ${kasbonName.trim()}`
              : ''),
          category,
          amount: numericAmount,
          source,
          kasbonName,
          kasbonBorrowerType,
          kasbonEmployeeId:
            kasbonBorrowerType === KASBON_BORROWER_TYPES.KARYAWAN
              ? kasbonEmployeeId || null
              : null,
          qtyNote: qtyUnit.trim(),
          receiptPhoto,
          notes: notes.trim(),
        });

        const sourceLabel =
          saved.source === EXPENSE_SOURCES.LACI
            ? 'Uang Laci'
            : 'Transfer / Rekening';

        setSuccessMsg(
          `Tersimpan: ${saved.item_name} (${formatRupiah(saved.amount)}) dari ${sourceLabel}.`
        );
      }
      setItemName('');
      setAmountInput('');
      setKasbonName('');
      setKasbonEmployeeId('');
      setQtyUnit('');
      setNotes('');
      setReceiptPhoto('');
      triggerSync();
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal menyimpan catatan belanja.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmVoidExpense = async (event) => {
    event.preventDefault();
    if (!voidTargetExp || !voidExpReason.trim()) return;
    try {
      await voidExpense({
        expenseId: voidTargetExp.id,
        reason: voidExpReason.trim(),
      });
      setSuccessMsg(
        `Belanja "${voidTargetExp.item_name}" ditandai Batal (alasan: ${voidExpReason.trim()}).`
      );
      setVoidTargetExp(null);
      setVoidExpReason('');
      triggerSync();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membatalkan belanja.');
    }
  };

  const categoryMap = useMemo(() => {
    const map = {};
    for (const opt of CATEGORY_OPTIONS) {
      map[opt.id] = opt;
    }
    return map;
  }, []);

  return (
    <div className="space-y-4">
      {/* Notifikasi sukses */}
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
            aria-label="Tutup pemberitahuan belanja"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Grid Tombol Cepat Template Belanja Pasar */}
      <section className="rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-stone-900">
              Catat Belanja Pasar
            </h2>
            <p className="mt-0.5 text-xs text-stone-600">
              Ketuk barang belanjaan di bawah lalu langsung isi nominalnya.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-[#9A3412]">
            {activeTemplates.length} Cepat
          </span>
        </div>

        {activeTemplates.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-3.5 text-center text-xs leading-relaxed text-stone-600">
            Tombol cepat belanja bahan masih kosong. Anda tetap bisa ketik nama
            barang langsung di form bawah, atau tambah tombol cepat di{' '}
            <strong>Laporan → Menu → Belanja</strong>.
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {activeTemplates.map((item) => {
              const isSelected =
                itemName.trim().toLowerCase() === item.name.toLowerCase();
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTemplate(item)}
                  className={`flex min-h-[50px] items-center gap-2 rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                    isSelected
                      ? 'border-[#9A3412] bg-orange-50 text-[#9A3412] shadow-xs'
                      : 'border-stone-200 bg-stone-50/70 text-stone-800 hover:border-orange-300 hover:bg-orange-50/40'
                  }`}
                >
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="h-8 w-8 shrink-0 rounded-lg border border-stone-200 object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base ${
                        isSelected ? 'bg-[#9A3412] text-white' : 'bg-orange-100'
                      }`}
                    >
                      {getTemplateIcon(item)}
                    </span>
                  )}
                  <span className="text-xs font-bold leading-tight">
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Form Catat / Edit Belanja & Pengeluaran */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
      >
        {editingExpenseId && (
          <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs">
            <span className="font-extrabold text-amber-950">
              Mode Ubah Catatan Belanja (Pemilik)
            </span>
            <button
              type="button"
              onClick={() => {
                setEditingExpenseId(null);
                setItemName('');
                setAmountInput('');
                setCategory(EXPENSE_CATEGORIES.BAHAN);
                setSource(EXPENSE_SOURCES.LACI);
                setKasbonName('');
                setKasbonBorrowerType(KASBON_BORROWER_TYPES.PELANGGAN);
                setKasbonEmployeeId('');
                setQtyUnit('');
                setNotes('');
                setReceiptPhoto('');
                setErrorMsg('');
              }}
              className="font-bold text-[#9A3412]"
            >
              Batal
            </button>
          </div>
        )}
        {/* Nama Barang / Keperluan */}
        <div>
          <label
            htmlFor="expense-item-name"
            className="block text-xs font-bold text-stone-700"
          >
            Nama Barang / Keperluan
          </label>
          <input
            id="expense-item-name"
            type="text"
            placeholder="Ketuk tombol di atas atau ketik manual"
            value={itemName}
            onChange={(e) => {
              setItemName(e.target.value);
              setErrorMsg('');
            }}
            className="mt-1.5 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
          />
        </div>

        {/* Nominal Rupiah */}
        <div>
          <label
            htmlFor="expense-amount"
            className="block text-xs font-bold text-stone-700"
          >
            Nominal Belanja (Rp)
          </label>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-stone-400">
              Rp
            </span>
            <input
              ref={amountInputRef}
              id="expense-amount"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={
                numericAmount > 0
                  ? new Intl.NumberFormat('id-ID').format(numericAmount)
                  : ''
              }
              onChange={handleAmountChange}
              className="min-h-[52px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-10 pr-3.5 text-lg font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
            />
          </div>

          {/* Tombol cepat nominal belanja */}
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {QUICK_EXPENSE_AMOUNTS.map(({ label, value }) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setAmountInput(String(value));
                  setErrorMsg('');
                }}
                className="min-h-[48px] rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700 transition hover:bg-orange-50 hover:text-[#9A3412] active:scale-95"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Kategori Pengeluaran */}
        <div>
          <p className="text-xs font-bold text-stone-700">Jenis Pengeluaran</p>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {CATEGORY_OPTIONS.map(({ id, label, hint, Icon }) => {
              const active = category === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setCategory(id);
                    setErrorMsg('');
                  }}
                  aria-pressed={active}
                  className={`flex min-h-[52px] items-center gap-2 rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                    active
                      ? 'border-[#9A3412] bg-[#9A3412] text-white shadow-xs'
                      : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-extrabold leading-tight">
                      {label}
                    </span>
                    <span
                      className={`block truncate text-[10px] ${
                        active ? 'text-orange-100' : 'text-stone-500'
                      }`}
                    >
                      {hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Kolom Nama khusus Kasbon (Karyawan / Pelanggan) */}
        {category === EXPENSE_CATEGORIES.KASBON && (
          <div className="space-y-2.5 rounded-xl border border-violet-200 bg-violet-50/70 p-3">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setKasbonBorrowerType(KASBON_BORROWER_TYPES.KARYAWAN);
                  setErrorMsg('');
                }}
                className={`min-h-[44px] rounded-xl border text-xs font-extrabold ${
                  kasbonBorrowerType === KASBON_BORROWER_TYPES.KARYAWAN
                    ? 'border-violet-700 bg-violet-700 text-white'
                    : 'border-violet-200 bg-white text-violet-900'
                }`}
              >
                Kasbon Karyawan
              </button>
              <button
                type="button"
                onClick={() => {
                  setKasbonBorrowerType(KASBON_BORROWER_TYPES.PELANGGAN);
                  setKasbonEmployeeId('');
                  setErrorMsg('');
                }}
                className={`min-h-[44px] rounded-xl border text-xs font-extrabold ${
                  kasbonBorrowerType === KASBON_BORROWER_TYPES.PELANGGAN
                    ? 'border-violet-700 bg-violet-700 text-white'
                    : 'border-violet-200 bg-white text-violet-900'
                }`}
              >
                Kasbon Pelanggan
              </button>
            </div>

            {kasbonBorrowerType === KASBON_BORROWER_TYPES.KARYAWAN &&
              activeEmployees.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold text-violet-900">
                    Pilih Karyawan (otomatis potong gaji)
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeEmployees.map((emp) => {
                      const picked = kasbonEmployeeId === emp.id;
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => {
                            setKasbonEmployeeId(emp.id);
                            setKasbonName(emp.name);
                            if (!itemName.trim()) {
                              setItemName(`Kasbon ${emp.name}`);
                            }
                            setErrorMsg('');
                          }}
                          className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold ${
                            picked
                              ? 'border-violet-700 bg-violet-700 text-white'
                              : 'border-violet-200 bg-white text-violet-950'
                          }`}
                        >
                          {emp.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            <div>
              <label
                htmlFor="expense-kasbon-name"
                className="flex items-center gap-1.5 text-xs font-bold text-violet-950"
              >
                <UserRound className="h-4 w-4" />
                <span>Nama Orang yang Kasbon</span>
              </label>
              <input
                id="expense-kasbon-name"
                type="text"
                placeholder="Mis. Pak Budi atau Mas Andi"
                value={kasbonName}
                onChange={(e) => {
                  setKasbonName(e.target.value);
                  setErrorMsg('');
                }}
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-violet-300 bg-white px-3.5 text-sm font-semibold text-stone-900 outline-none focus:border-violet-600 focus:ring-2 focus:ring-violet-200"
              />
            </div>
          </div>
        )}

        {/* Sumber Dana */}
        <div>
          <p className="text-xs font-bold text-stone-700">Bayar Pakai Uang Dari</p>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSource(EXPENSE_SOURCES.LACI)}
              aria-pressed={source === EXPENSE_SOURCES.LACI}
              className={`flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-95 ${
                source === EXPENSE_SOURCES.LACI
                  ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
              }`}
            >
              <Banknote className="h-4 w-4 shrink-0" />
              <span>Uang Laci (Tunai)</span>
            </button>
            <button
              type="button"
              onClick={() => setSource(EXPENSE_SOURCES.TRANSFER)}
              aria-pressed={source === EXPENSE_SOURCES.TRANSFER}
              className={`flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition active:scale-95 ${
                source === EXPENSE_SOURCES.TRANSFER
                  ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
              }`}
            >
              <Building2 className="h-4 w-4 shrink-0" />
              <span>Transfer / Rekening</span>
            </button>
          </div>
        </div>

        {/* Jumlah/Satuan & Catatan Tambahan Opsional */}
        <div className="grid grid-cols-5 gap-2">
          <div className="col-span-2">
            <label
              htmlFor="expense-qty-unit"
              className="block text-xs font-bold text-stone-700"
            >
              Jumlah / Satuan
            </label>
            <input
              id="expense-qty-unit"
              type="text"
              placeholder="Mis. 3 kg"
              value={qtyUnit}
              onChange={(e) => setQtyUnit(e.target.value)}
              className="mt-1.5 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
            />
          </div>
          <div className="col-span-3">
            <label
              htmlFor="expense-notes"
              className="block text-xs font-bold text-stone-700"
            >
              Catatan (Opsional)
            </label>
            <input
              id="expense-notes"
              type="text"
              placeholder="Mis. di pasar pagi"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
            />
          </div>
        </div>

        {/* Foto Nota / Struk Belanja (Opsional) */}
        <div>
          <p className="text-xs font-bold text-stone-700">
            Foto Nota / Struk (Opsional)
          </p>
          {receiptPhoto ? (
            <div className="mt-1.5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
              <button
                type="button"
                onClick={() =>
                  setLightboxPhoto({
                    src: receiptPhoto,
                    title: itemName || 'Pratinjau Foto Nota',
                  })
                }
                className="flex min-w-0 items-center gap-2.5 text-left"
              >
                <img
                  src={receiptPhoto}
                  alt="Pratinjau nota"
                  className="h-12 w-12 shrink-0 rounded-lg border border-stone-200 object-cover"
                />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-emerald-900">
                    Foto nota siap disimpan
                  </p>
                  <p className="text-[11px] text-emerald-700">
                    Ketuk gambar untuk perbesar
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setReceiptPhoto('')}
                aria-label="Hapus foto nota"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-rose-600 shadow-xs hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label className="mt-1.5 flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3 text-xs font-bold text-stone-700 transition hover:border-[#9A3412] hover:bg-orange-50/40 hover:text-[#9A3412]">
              <Camera className="h-4 w-4" />
              <span>
                {isCompressingPhoto
                  ? 'Memproses foto nota...'
                  : 'Ambil / Pilih Foto Nota'}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoPick}
                className="hidden"
              />
            </label>
          )}
        </div>

        {errorMsg && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={isSaving}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-md shadow-orange-950/15 transition hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
        >
          <CheckCircle2 className="h-5 w-5" />
          <span>
            {isSaving
              ? 'Menyimpan...'
              : editingExpenseId
                ? 'Simpan Perubahan Belanja'
                : 'Simpan Catatan Belanja'}
          </span>
        </button>
      </form>

      {/* Daftar Pengeluaran (Bisa Filter Hari Ini / 7 Hari / Bulan / Semua + Cari) */}
      <section aria-label="Pengeluaran hari ini" className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-800">
            {expensePeriod === 'today'
              ? 'Pengeluaran Hari Ini'
              : expensePeriod === '7days'
                ? 'Pengeluaran 7 Hari'
                : expensePeriod === 'month'
                  ? 'Pengeluaran Bulan Ini'
                  : 'Semua Pengeluaran'}{' '}
            ({todayExpenses.length})
          </h3>
          <span className="text-sm font-extrabold text-rose-700">
            {formatRupiah(expenseTotals.total)}
          </span>
        </div>

        {/* Filter Periode & Pencarian */}
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'today', label: 'Hari Ini' },
            { id: '7days', label: '7 Hari' },
            { id: 'month', label: 'Bulan Ini' },
            { id: 'all', label: 'Semua' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setExpensePeriod(opt.id)}
              className={`min-h-[38px] rounded-xl border text-[11px] font-bold ${
                expensePeriod === opt.id
                  ? 'border-[#9A3412] bg-[#9A3412] text-white'
                  : 'border-stone-200 bg-white text-stone-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            placeholder="Cari barang belanja atau catatan..."
            value={expenseSearch}
            onChange={(e) => setExpenseSearch(e.target.value)}
            className="min-h-[42px] w-full rounded-xl border border-stone-200 bg-white pl-9 pr-3 text-xs font-semibold text-stone-900 outline-none focus:border-[#9A3412]"
          />
        </div>

        {todayExpenses.length > 0 && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-3 py-2">
              <p className="text-stone-600">Dari Uang Laci</p>
              <p className="font-extrabold text-[#9A3412]">
                {formatRupiah(expenseTotals.laci)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white px-3 py-2">
              <p className="text-stone-600">Dari Transfer</p>
              <p className="font-extrabold text-stone-900">
                {formatRupiah(expenseTotals.transfer)}
              </p>
            </div>
          </div>
        )}

        {todayExpenses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-4 text-center text-xs text-stone-500">
            Belum ada catatan belanja hari ini. Ketuk barang di atas untuk mulai
            mencatat.
          </div>
        ) : (
          <div className="space-y-2">
            {todayExpenses.map((exp) => {
              const catInfo =
                categoryMap[exp.category] || categoryMap[EXPENSE_CATEGORIES.BAHAN];
              const isVoided = exp.status === TRANSACTION_STATUS.VOIDED;
              return (
                <article
                  key={exp.id}
                  className={`rounded-2xl border p-3.5 shadow-xs ${
                    isVoided
                      ? 'border-rose-200 bg-rose-50/40'
                      : 'border-stone-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-extrabold ${
                          isVoided
                            ? 'text-stone-400 line-through'
                            : 'text-stone-900'
                        }`}
                      >
                        {exp.item_name}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${catInfo.badgeClass}`}
                        >
                          {catInfo.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            exp.source === EXPENSE_SOURCES.LACI
                              ? 'bg-orange-100 text-[#9A3412]'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {exp.source === EXPENSE_SOURCES.LACI
                            ? 'Uang Laci'
                            : 'Transfer'}
                        </span>
                        {isVoided && (
                          <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                            Dibatalkan
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                          <Clock className="h-3 w-3" />
                          {formatJam(exp.created_at)}
                        </span>
                      </div>
                      {exp.notes && (
                        <p className="mt-1.5 text-xs text-stone-600">
                          {exp.notes}
                        </p>
                      )}
                    </div>
                    <p
                      className={`shrink-0 text-sm font-extrabold ${
                        isVoided
                          ? 'text-stone-400 line-through'
                          : 'text-rose-700'
                      }`}
                    >
                      -{formatRupiah(exp.amount)}
                    </p>
                  </div>

                  {isVoided ? (
                    <p className="mt-2 border-t border-rose-200/70 pt-1.5 text-[11px] text-rose-800">
                      Alasan batal: <strong>{exp.void_reason || '-'}</strong>
                    </p>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-stone-100 pt-2">
                      {exp.receipt_photo && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxPhoto({
                              src: exp.receipt_photo,
                              title: `Nota ${exp.item_name} (${formatRupiah(exp.amount)})`,
                            })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          <span>Nota</span>
                        </button>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            const linkedKasbon = allKasbons.find(
                              (k) => k.expense_id === exp.id
                            );
                            let cleanNote = String(exp.notes || '');
                            if (
                              exp.category === EXPENSE_CATEGORIES.KASBON &&
                              linkedKasbon
                            ) {
                              cleanNote = String(linkedKasbon.notes || '');
                            } else if (
                              exp.qty_note &&
                              cleanNote.startsWith(exp.qty_note)
                            ) {
                              cleanNote = cleanNote
                                .slice(exp.qty_note.length)
                                .replace(/^\s*—\s*/, '')
                                .trim();
                            }

                            setEditingExpenseId(exp.id);
                            setDeleteConfirmExpId(null);
                            setItemName(exp.item_name || '');
                            setAmountInput(String(exp.amount || ''));
                            setCategory(exp.category || EXPENSE_CATEGORIES.BAHAN);
                            setSource(exp.source || EXPENSE_SOURCES.LACI);
                            setKasbonName(linkedKasbon?.borrower_name || '');
                            setKasbonBorrowerType(
                              linkedKasbon?.borrower_type ||
                                KASBON_BORROWER_TYPES.PELANGGAN
                            );
                            setKasbonEmployeeId(linkedKasbon?.employee_id || '');
                            setQtyUnit(exp.qty_note || '');
                            setNotes(cleanNote);
                            setReceiptPhoto(exp.receipt_photo || '');
                            setErrorMsg('');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-[11px] font-bold text-stone-700 hover:bg-orange-50 hover:text-[#9A3412]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Ubah</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setVoidTargetExp(exp);
                          setVoidExpReason('');
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>Batal</span>
                      </button>
                      {isOwner &&
                        (deleteConfirmExpId === exp.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const { removedKasbonIds } =
                                await deleteExpenseItem(exp.id);
                              await deleteCloudRecord('expenses', exp.id);
                              for (const kid of removedKasbonIds || []) {
                                await deleteCloudRecord('kasbons', kid);
                              }
                              if (editingExpenseId === exp.id) {
                                setEditingExpenseId(null);
                              }
                              setDeleteConfirmExpId(null);
                              setSuccessMsg(`Catatan "${exp.item_name}" dihapus.`);
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-extrabold text-white"
                          >
                            <span>Yakin Hapus</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Hapus permanen ${exp.item_name}`}
                            onClick={() => setDeleteConfirmExpId(exp.id)}
                            className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-stone-200 bg-stone-50 px-2 text-stone-500 hover:border-rose-300 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Daftar Kasbon Belum Lunas (Bisa Langsung Ditandai Lunas di Kasir) */}
      {unpaidKasbons.length > 0 && (
        <section aria-label="Kasbon belum lunas" className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-violet-950">
              Kasbon Belum Lunas ({unpaidKasbons.length})
            </h3>
            <span className="text-xs font-extrabold text-violet-800">
              {formatRupiah(
                unpaidKasbons.reduce(
                  (sum, k) =>
                    sum +
                    Math.max(
                      0,
                      (Number(k.amount) || 0) - (Number(k.paid_amount) || 0)
                    ),
                  0
                )
              )}
            </span>
          </div>
          <div className="space-y-2">
            {unpaidKasbons.map((k) => {
              const sisa = Math.max(
                0,
                (Number(k.amount) || 0) - (Number(k.paid_amount) || 0)
              );
              return (
                <div
                  key={k.id}
                  className="rounded-2xl border border-violet-200 bg-white p-3 text-xs shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-stone-900">
                        {k.borrower_name}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {k.borrower_type === KASBON_BORROWER_TYPES.KARYAWAN
                          ? 'Karyawan (bisa potong gaji)'
                          : 'Pelanggan'}
                      </p>
                    </div>
                    <p className="text-sm font-extrabold text-violet-900">
                      {formatRupiah(sisa)}
                    </p>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await markKasbonPaid({
                          kasbonId: k.id,
                          repaymentSource: EXPENSE_SOURCES.LACI,
                        });
                        setSuccessMsg(
                          `Kasbon ${k.borrower_name} lunas & masuk ke Uang Laci.`
                        );
                        triggerSync();
                      }}
                      className="min-h-[44px] rounded-xl border border-emerald-200 bg-emerald-50 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-100"
                    >
                      Bayar Lunas (Laci)
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await markKasbonPaid({
                          kasbonId: k.id,
                          repaymentSource: EXPENSE_SOURCES.TRANSFER,
                        });
                        setSuccessMsg(
                          `Kasbon ${k.borrower_name} lunas lewat Transfer.`
                        );
                        triggerSync();
                      }}
                      className="min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 text-[11px] font-extrabold text-stone-700 hover:bg-stone-100"
                    >
                      Bayar Lunas (Transfer)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal Zoom Foto Nota */}
      <PhotoLightbox
        src={lightboxPhoto?.src}
        title={lightboxPhoto?.title}
        onClose={() => setLightboxPhoto(null)}
      />

      {/* Modal Batalkan Catatan Belanja (Wajib Alasan) */}
      {voidTargetExp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Batalkan catatan belanja"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[1px]"
          onClick={() => setVoidTargetExp(null)}
        >
          <form
            onSubmit={handleConfirmVoidExpense}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] space-y-3 rounded-3xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-stone-900">
              Batalkan Catatan Belanja?
            </h3>
            <p className="text-xs text-stone-600">
              <strong>{voidTargetExp.item_name}</strong> (
              {formatRupiah(voidTargetExp.amount)}) akan ditandai{' '}
              <strong>Batal</strong> dan dikembalikan ke hitungan laci/saldo.
            </p>
            <div>
              <label
                htmlFor="void-exp-reason"
                className="block text-xs font-bold text-stone-700"
              >
                Alasan Pembatalan *
              </label>
              <input
                id="void-exp-reason"
                type="text"
                placeholder="Mis. Salah ketik nominal / dobel catat"
                value={voidExpReason}
                onChange={(e) => setVoidExpReason(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-stone-900 outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVoidTargetExp(null)}
                className="min-h-[46px] rounded-xl border border-stone-200 bg-stone-50 text-xs font-extrabold text-stone-700"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={!voidExpReason.trim()}
                className="min-h-[46px] rounded-xl bg-rose-600 text-xs font-extrabold text-white disabled:bg-stone-300 disabled:text-stone-500"
              >
                Ya, Batalkan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
