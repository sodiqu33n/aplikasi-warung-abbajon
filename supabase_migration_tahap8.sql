-- ============================================================================
-- MIGRASI AMAN PRODUKSI TAHAP 8: FOTO/IKON MENU & BELANJA + WARUNG LIBUR
-- ============================================================================
-- Prasyarat: supabase_migration_tahap5.sql, tahap6.sql, tahap7.sql sudah dijalankan.
-- Aman dijalankan pada database Supabase yang sudah live (tidak menghapus data).
-- ============================================================================

-- 1. Tambah kolom icon (emoji/ikon) dan image_url (thumbnail ringan) pada menus & expense_templates
ALTER TABLE public.menus
  ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT '';

ALTER TABLE public.menus
  ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';

ALTER TABLE public.expense_templates
  ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT '';

ALTER TABLE public.expense_templates
  ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';

-- 2. Tabel Warung Libur / Override Buka Khusus Harian
CREATE TABLE IF NOT EXISTS public.warung_holidays (
  id UUID PRIMARY KEY,
  date DATE NOT NULL UNIQUE,
  is_closed BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_warung_holidays_date
  ON public.warung_holidays (date DESC);

DROP TRIGGER IF EXISTS trg_warung_holidays_updated_at ON public.warung_holidays;
CREATE TRIGGER trg_warung_holidays_updated_at BEFORE UPDATE ON public.warung_holidays
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.warung_holidays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "warung_holidays_select_active" ON public.warung_holidays;
CREATE POLICY "warung_holidays_select_active" ON public.warung_holidays
  FOR SELECT TO authenticated
  USING (public.current_user_is_active());

DROP POLICY IF EXISTS "warung_holidays_insert_active" ON public.warung_holidays;
CREATE POLICY "warung_holidays_insert_active" ON public.warung_holidays
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "warung_holidays_update_active" ON public.warung_holidays;
CREATE POLICY "warung_holidays_update_active" ON public.warung_holidays
  FOR UPDATE TO authenticated
  USING (public.current_user_is_active())
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "warung_holidays_delete_owner_only" ON public.warung_holidays;
CREATE POLICY "warung_holidays_delete_owner_only" ON public.warung_holidays
  FOR DELETE TO authenticated
  USING (public.is_active_owner());
