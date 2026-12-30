import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Copy,
  Pencil,
  Plus,
  Search,
  ShoppingBasket,
  Soup,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { db, EXPENSE_CATEGORIES, MENU_CATEGORIES } from '../db/db';
import {
  clearMasterTable,
  deleteExpenseTemplateItem,
  deleteMenuItem,
  deleteToppingItem,
  swapMasterSortOrder,
  upsertExpenseTemplateItem,
  upsertMenuItem,
  upsertToppingItem,
} from '../db/operations';
import { useSync } from '../hooks/useSync';
import { clearCloudTable, deleteCloudRecord } from '../lib/sync';
import { formatRupiah } from '../utils/format';
import {
  getMenuIcon,
  getTemplateIcon,
  MENU_ICON_PRESETS,
  TEMPLATE_ICON_PRESETS,
} from '../utils/icons';
import { compressThumbnailImage } from '../utils/imageCompress';

const SECTION_TABS = [
  { id: 'menus', label: 'Menu', Icon: UtensilsCrossed },
  { id: 'toppings', label: 'Topping', Icon: Soup },
  { id: 'templates', label: 'Belanja', Icon: ShoppingBasket },
];

const CATEGORY_LABELS = {
  [MENU_CATEGORIES.MIE_AYAM]: 'Mie Ayam',
  [MENU_CATEGORIES.BAKSO]: 'Bakso',
  [MENU_CATEGORIES.MINUMAN]: 'Minuman',
};

export function MenuManagerPanel() {
  const { triggerSync } = useSync();
  const [section, setSection] = useState('menus');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [categoryInput, setCategoryInput] = useState(MENU_CATEGORIES.MIE_AYAM);
  const [priceInput, setPriceInput] = useState('');
  const [iconInput, setIconInput] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(true);
  const [isCompressing, setIsCompressing] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [clearAllConfirm, setClearAllConfirm] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const menus = useLiveQuery(
    () => db.menus.orderBy('sort_order').toArray(),
    [],
    []
  );
  const toppings = useLiveQuery(
    () => db.toppings.orderBy('sort_order').toArray(),
    [],
    []
  );
  const templates = useLiveQuery(
    () => db.expense_templates.orderBy('sort_order').toArray(),
    [],
    []
  );

  const resetForm = () => {
    setEditingId(null);
    setNameInput('');
    setCategoryInput(MENU_CATEGORIES.MIE_AYAM);
    setPriceInput('');
    setIconInput('');
    setImageUrlInput('');
    setIsActiveInput(true);
    setErrorMsg('');
  };

  const switchSection = (nextSection) => {
    setSection(nextSection);
    setSearchQuery('');
    setDeleteConfirmId(null);
    setClearAllConfirm(false);
    resetForm();
    setFeedback('');
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setNameInput(item.name || '');
    setCategoryInput(item.category || MENU_CATEGORIES.MIE_AYAM);
    setPriceInput(item.price !== undefined ? String(item.price) : '');
    setIconInput(item.icon || '');
    setImageUrlInput(item.image_url || '');
    setIsActiveInput(item.is_active !== false);
    setDeleteConfirmId(null);
    setErrorMsg('');
    setFeedback('');
  };

  const handlePickPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      setIsCompressing(true);
      const dataUrl = await compressThumbnailImage(file);
      setImageUrlInput(dataUrl);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses foto.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setFeedback('');
    const numericPrice = Number(String(priceInput).replace(/\D/g, '')) || 0;

    try {
      setIsSaving(true);
      if (section === 'menus') {
        await upsertMenuItem({
          id: editingId,
          name: nameInput,
          category: categoryInput,
          price: numericPrice,
          icon: iconInput,
          image_url: imageUrlInput,
          is_active: isActiveInput,
        });
        setFeedback(
          editingId
            ? `Menu "${nameInput.trim()}" berhasil diperbarui.`
            : `Menu baru "${nameInput.trim()}" ditambahkan.`
        );
      } else if (section === 'toppings') {
        await upsertToppingItem({
          id: editingId,
          name: nameInput,
          price: numericPrice,
          is_active: isActiveInput,
        });
        setFeedback(
          editingId
            ? `Topping "${nameInput.trim()}" berhasil diperbarui.`
            : `Topping baru "${nameInput.trim()}" ditambahkan.`
        );
      } else {
        await upsertExpenseTemplateItem({
          id: editingId,
          name: nameInput,
          default_category: EXPENSE_CATEGORIES.BAHAN,
          icon: iconInput,
          image_url: imageUrlInput,
          is_active: isActiveInput,
        });
        setFeedback(
          editingId
            ? `Template belanja "${nameInput.trim()}" diperbarui.`
            : `Template belanja "${nameInput.trim()}" ditambahkan.`
        );
      }

      resetForm();
      triggerSync();
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal menyimpan perubahan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicateMenu = async (item) => {
    setErrorMsg('');
    try {
      await upsertMenuItem({
        name: `${item.name} (Salinan)`,
        category: item.category,
        price: item.price,
        icon: item.icon || '',
        image_url: item.image_url || '',
        is_active: true,
      });
      setFeedback(`Menu "${item.name}" berhasil diduplikat.`);
      triggerSync();
    } catch (error) {
      setErrorMsg(error?.message || 'Gagal menduplikat menu.');
    }
  };

  const handleDeleteItem = async (item) => {
    setErrorMsg('');
    let cloudDeleted = true;
    if (section === 'menus') {
      await deleteMenuItem(item.id);
      cloudDeleted = await deleteCloudRecord('menus', item.id);
    } else if (section === 'toppings') {
      await deleteToppingItem(item.id);
      cloudDeleted = await deleteCloudRecord('toppings', item.id);
    } else {
      await deleteExpenseTemplateItem(item.id);
      cloudDeleted = await deleteCloudRecord('expense_templates', item.id);
    }
    if (editingId === item.id) resetForm();
    setDeleteConfirmId(null);
    setFeedback(
      cloudDeleted
        ? `"${item.name}" berhasil dihapus.`
        : `"${item.name}" dihapus di HP ini (akan otomatis terhapus di cloud saat online).`
    );
  };

  const handleClearAllSection = async () => {
    setErrorMsg('');
    setFeedback('');
    const targetTable =
      section === 'menus'
        ? 'menus'
        : section === 'toppings'
          ? 'toppings'
          : 'expense_templates';
    const sectionLabel =
      section === 'menus'
        ? 'Menu'
        : section === 'toppings'
          ? 'Topping'
          : 'Item Belanja';

    try {
      setIsClearingAll(true);
      await clearMasterTable(targetTable);
      const cloudCleared = await clearCloudTable(targetTable);
      resetForm();
      setDeleteConfirmId(null);
      setClearAllConfirm(false);
      setFeedback(
        cloudCleared
          ? `Seluruh daftar ${sectionLabel} berhasil dikosongkan di HP & cloud.`
          : `Daftar ${sectionLabel} dikosongkan di HP ini. Pastikan internet aktif lalu tekan Sinkronkan untuk menyelaraskan cloud.`
      );
    } catch (err) {
      setErrorMsg(err?.message || `Gagal mengosongkan daftar ${sectionLabel}.`);
    } finally {
      setIsClearingAll(false);
    }
  };

  const handleToggleActive = async (item) => {
    const nextActive = item.is_active === false;
    if (section === 'menus') {
      await upsertMenuItem({ ...item, is_active: nextActive });
    } else if (section === 'toppings') {
      await upsertToppingItem({ ...item, is_active: nextActive });
    } else {
      await upsertExpenseTemplateItem({ ...item, is_active: nextActive });
    }
    triggerSync();
  };

  const rawList =
    section === 'menus'
      ? menus
      : section === 'toppings'
        ? toppings
        : templates;

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rawList;
    return rawList.filter((item) =>
      String(item.name || '').toLowerCase().includes(q)
    );
  }, [rawList, searchQuery]);

  const numericPrice = Number(String(priceInput).replace(/\D/g, '')) || 0;
  const iconPresets =
    section === 'menus' ? MENU_ICON_PRESETS : TEMPLATE_ICON_PRESETS;
  const tableNameForOrder =
    section === 'menus'
      ? 'menus'
      : section === 'toppings'
        ? 'toppings'
        : 'expense_templates';

  return (
    <div className="space-y-4">
      {/* Sub-tab pilihan daftar yang dikelola */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs">
        {SECTION_TABS.map(({ id, label, Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchSection(id)}
              className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-extrabold transition active:scale-95 ${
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
            <p className="text-xs font-bold">{feedback}</p>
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

      {/* Form Tambah / Edit (Lengkap dengan Foto & Ikon) */}
      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-2xl border border-orange-200/80 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-stone-900">
            {editingId ? 'Ubah Data' : 'Tambah Baru'}{' '}
            {section === 'menus'
              ? 'Menu'
              : section === 'toppings'
                ? 'Topping'
                : 'Item Belanja'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg px-2.5 py-1 text-xs font-bold text-stone-500 hover:bg-stone-100"
            >
              Batal Ubah
            </button>
          )}
        </div>

        <div>
          <label
            htmlFor="mgr-name"
            className="block text-xs font-bold text-stone-700"
          >
            Nama{' '}
            {section === 'menus'
              ? 'Menu'
              : section === 'toppings'
                ? 'Topping'
                : 'Barang Belanja'}
          </label>
          <input
            id="mgr-name"
            type="text"
            placeholder={
              section === 'menus'
                ? 'Mis. Mie Ayam Jumbo'
                : section === 'toppings'
                  ? 'Mis. Bakso Telur'
                  : 'Mis. Daun Bawang'
            }
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              setErrorMsg('');
            }}
            className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 text-sm font-bold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
          />
        </div>

        {section === 'menus' && (
          <div>
            <p className="text-xs font-bold text-stone-700">Kategori</p>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {Object.entries(CATEGORY_LABELS).map(([catId, label]) => (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setCategoryInput(catId)}
                  className={`min-h-[46px] rounded-xl border text-xs font-bold transition ${
                    categoryInput === catId
                      ? 'border-[#9A3412] bg-orange-100 text-[#9A3412]'
                      : 'border-stone-200 bg-stone-50 text-stone-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {section !== 'templates' && (
          <div>
            <label
              htmlFor="mgr-price"
              className="block text-xs font-bold text-stone-700"
            >
              Harga (Rp)
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-stone-400">
                Rp
              </span>
              <input
                id="mgr-price"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={
                  priceInput !== ''
                    ? new Intl.NumberFormat('id-ID').format(numericPrice)
                    : ''
                }
                onChange={(e) =>
                  setPriceInput(e.target.value.replace(/\D/g, ''))
                }
                className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 pl-10 pr-3.5 text-base font-extrabold text-stone-900 outline-none focus:border-[#9A3412] focus:bg-white focus:ring-2 focus:ring-orange-200"
              />
            </div>
          </div>
        )}

        {/* Pilihan Ikon & Foto Thumbnail (untuk Menu & Template Belanja) */}
        {section !== 'toppings' && (
          <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
            <p className="text-xs font-bold text-stone-700">
              Ikon atau Foto (Tampil di Layar{' '}
              {section === 'menus' ? 'Kasir' : 'Belanja'})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {iconPresets.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setIconInput(emoji)}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg transition active:scale-95 ${
                    iconInput === emoji
                      ? 'border-[#9A3412] bg-orange-100 shadow-xs'
                      : 'border-stone-200 bg-white'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>

            {imageUrlInput ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 p-2">
                <div className="flex items-center gap-2">
                  <img
                    src={imageUrlInput}
                    alt="Foto item"
                    className="h-11 w-11 rounded-lg border border-stone-200 object-cover"
                  />
                  <span className="text-xs font-bold text-emerald-900">
                    Foto thumbnail siap dipakai
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setImageUrlInput('')}
                  aria-label="Hapus foto item"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 bg-white px-3 text-xs font-bold text-stone-700 hover:border-[#9A3412] hover:text-[#9A3412]">
                <Camera className="h-4 w-4" />
                <span>
                  {isCompressing
                    ? 'Mengompres foto...'
                    : 'Atau Unggah / Foto Asli (Ringan)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePickPhoto}
                  className="hidden"
                />
              </label>
            )}
          </div>
        )}

        {errorMsg && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={isSaving}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#9A3412] px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-orange-900 active:scale-[0.98] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span>
            {isSaving
              ? 'Menyimpan...'
              : editingId
                ? 'Simpan Perubahan'
                : 'Simpan ke Daftar'}
          </span>
        </button>
      </form>

      {/* Pencarian & Daftar Item */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            placeholder="Cari nama di daftar..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-stone-200 bg-white pl-9 pr-3 text-xs font-semibold text-stone-900 outline-none focus:border-[#9A3412]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-stone-600">
            Daftar Tersimpan ({filteredList.length}) — otomatis selaras ke HP
            kasir saat sinkron
          </p>

          {rawList.length > 0 &&
            (clearAllConfirm ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isClearingAll}
                  onClick={() => setClearAllConfirm(false)}
                  className="min-h-[36px] rounded-lg border border-stone-200 bg-white px-2.5 text-[11px] font-bold text-stone-600"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isClearingAll}
                  onClick={handleClearAllSection}
                  className="min-h-[36px] rounded-lg bg-rose-600 px-2.5 text-[11px] font-extrabold text-white disabled:opacity-50"
                >
                  {isClearingAll ? 'Menghapus...' : 'Ya, Kosongkan Semua'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setClearAllConfirm(true)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Kosongkan Semua</span>
              </button>
            ))}
        </div>

        {filteredList.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 p-4 text-center text-xs text-stone-500">
            {searchQuery.trim()
              ? 'Tidak ada yang cocok dengan pencarian.'
              : `Daftar ${
                  section === 'menus'
                    ? 'Menu'
                    : section === 'toppings'
                      ? 'Topping'
                      : 'Belanja Bahan'
                } masih kosong. Tambahkan item baru lewat form di atas.`}
          </div>
        )}

        {filteredList.map((item, idx) => {
          const isActive = item.is_active !== false;
          const isConfirmingDelete = deleteConfirmId === item.id;
          const canReorder = !searchQuery.trim();
          const displayIcon =
            section === 'menus'
              ? getMenuIcon(item)
              : section === 'templates'
                ? getTemplateIcon(item)
                : '';

          return (
            <div
              key={item.id}
              className={`rounded-2xl border p-3 shadow-xs ${
                isActive
                  ? 'border-stone-200 bg-white'
                  : 'border-stone-200 bg-stone-100/80 opacity-70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  {section !== 'toppings' &&
                    (item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-11 w-11 shrink-0 rounded-xl border border-stone-200 object-cover"
                      />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-xl">
                        {displayIcon}
                      </span>
                    ))}

                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-stone-900">
                      {item.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                      {section === 'menus' && (
                        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-[#9A3412]">
                          {CATEGORY_LABELS[item.category] || item.category}
                        </span>
                      )}
                      {section !== 'templates' && (
                        <span className="font-bold text-[#9A3412]">
                          {formatRupiah(item.price)}
                        </span>
                      )}
                      {!isActive && (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                          Nonaktif
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Aksi cepat: Aktif/Nonaktif & Edit */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(item)}
                    className={`min-h-[40px] rounded-xl border px-2 text-[11px] font-bold transition active:scale-95 ${
                      isActive
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-stone-300 bg-white text-stone-600'
                    }`}
                  >
                    {isActive ? 'Aktif' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(item)}
                    aria-label={`Ubah ${item.name}`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-orange-50 hover:text-[#9A3412] active:scale-95"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Baris aksi CRUD tambahan: Urutkan, Duplikat, Hapus */}
              <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-stone-100 pt-2">
                <div className="flex items-center gap-1">
                  {canReorder && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Naikkan urutan ${item.name}`}
                        onClick={async () => {
                          await swapMasterSortOrder(
                            tableNameForOrder,
                            item,
                            filteredList[idx - 1]
                          );
                          triggerSync();
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-600 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === filteredList.length - 1}
                        aria-label={`Turunkan urutan ${item.name}`}
                        onClick={async () => {
                          await swapMasterSortOrder(
                            tableNameForOrder,
                            item,
                            filteredList[idx + 1]
                          );
                          triggerSync();
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-600 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {section === 'menus' && (
                    <button
                      type="button"
                      onClick={() => handleDuplicateMenu(item)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Duplikat</span>
                    </button>
                  )}
                </div>

                {isConfirmingDelete ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(null)}
                      className="h-9 rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] font-bold text-stone-600"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      className="h-9 rounded-lg bg-rose-600 px-2.5 text-[11px] font-extrabold text-white"
                    >
                      Yakin Hapus
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(item.id)}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
