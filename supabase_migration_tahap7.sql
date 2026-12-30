-- ============================================================================
-- MIGRASI AMAN PRODUKSI TAHAP 7: FOTO NOTA BELANJA, VOID BELANJA & STOK PORSI
-- ============================================================================
-- Prasyarat: supabase_migration_tahap5.sql & supabase_migration_tahap6.sql sudah dijalankan.
-- Aman dijalankan pada database Supabase yang sudah live (tidak menghapus data).
-- ============================================================================

-- 1. Tambah kolom foto nota (terkompresi ringan), jumlah/satuan, dan status void pada expenses
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS receipt_photo TEXT NOT NULL DEFAULT '';

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS qty_note TEXT NOT NULL DEFAULT '';

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed', 'voided'));

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS void_reason TEXT;

-- 2. Tambah kolom stok harian opsional pada menus (NULL = tanpa batas)
ALTER TABLE public.menus
  ADD COLUMN IF NOT EXISTS daily_stock INTEGER CHECK (daily_stock IS NULL OR daily_stock >= 0);

-- 3. Trigger pengaman: Kasir hanya boleh UPDATE expenses untuk membatalkan (void) dengan alasan,
--    tidak boleh mengubah nominal/barang belanja yang sudah dicatat.
CREATE OR REPLACE FUNCTION public.guard_kasir_expense_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    IF NEW.amount <> OLD.amount
       OR NEW.item_name <> OLD.item_name
       OR NEW.category <> OLD.category
       OR NEW.source <> OLD.source THEN
      RAISE EXCEPTION 'Kasir tidak diperbolehkan mengubah nominal atau detail belanja lama.';
    END IF;

    IF OLD.status = 'voided' AND NEW.status <> 'voided' THEN
      RAISE EXCEPTION 'Kasir tidak diperbolehkan mengembalikan belanja yang sudah dibatalkan.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_kasir_expense_update ON public.expenses;
CREATE TRIGGER trg_guard_kasir_expense_update
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.guard_kasir_expense_update();

-- 4. Perbarui policy UPDATE pada expenses agar Kasir boleh void belanja 2 hari terakhir dengan alasan wajib
DROP POLICY IF EXISTS "expenses_update_owner_only" ON public.expenses;
DROP POLICY IF EXISTS "expenses_update_void_or_owner" ON public.expenses;
CREATE POLICY "expenses_update_void_or_owner" ON public.expenses
  FOR UPDATE TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND created_at >= (NOW() - INTERVAL '2 days'))
  )
  WITH CHECK (
    public.is_active_owner()
    OR (
      public.current_user_is_active()
      AND status = 'voided'
      AND void_reason IS NOT NULL
      AND length(trim(void_reason)) > 0
    )
  );
