-- ============================================================================
-- MIGRASI AMAN PRODUKSI TAHAP 9: STOK BAHAN BERSAMA (MIE, BAKSO, CEKER, DLL.)
-- ============================================================================
-- Prasyarat: supabase_migration_tahap5.sql s/d tahap8.sql sudah dijalankan.
-- Aman dijalankan pada database Supabase yang sudah live (tidak menghapus data).
-- Tempel (paste) seluruh isi file ini di SQL Editor Supabase lalu klik "Run".
-- ============================================================================

-- 1. Tabel Master & Stok Bahan Harian (dipakai bersama oleh banyak Menu & Topping)
CREATE TABLE IF NOT EXISTS public.ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingredients_sort_order
  ON public.ingredients (sort_order ASC, name ASC);

-- 2. Tambah kolom recipe_json pada menus & toppings
--    Format JSONB: [{"ingredient_id": "<uuid>", "qty": 1}, ...]
ALTER TABLE public.menus
  ADD COLUMN IF NOT EXISTS recipe_json JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.toppings
  ADD COLUMN IF NOT EXISTS recipe_json JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Trigger updated_at pada ingredients
DROP TRIGGER IF EXISTS trg_ingredients_updated_at ON public.ingredients;
CREATE TRIGGER trg_ingredients_updated_at BEFORE UPDATE ON public.ingredients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Trigger pengaman: Kasir hanya boleh memperbarui jumlah stok (current_stock),
--    tidak boleh mengubah nama bahan, satuan, status aktif, atau urutan.
CREATE OR REPLACE FUNCTION public.guard_kasir_ingredient_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    IF NEW.name <> OLD.name
       OR NEW.unit <> OLD.unit
       OR NEW.low_stock_threshold <> OLD.low_stock_threshold
       OR NEW.is_active <> OLD.is_active
       OR NEW.sort_order <> OLD.sort_order THEN
      RAISE EXCEPTION 'Kasir hanya diperbolehkan memperbarui jumlah stok bahan.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_kasir_ingredient_update ON public.ingredients;
CREATE TRIGGER trg_guard_kasir_ingredient_update
  BEFORE UPDATE ON public.ingredients
  FOR EACH ROW EXECUTE FUNCTION public.guard_kasir_ingredient_update();

-- 5. Aktifkan RLS & Kebijakan Akses Peran pada ingredients
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ingredients_select_active" ON public.ingredients;
CREATE POLICY "ingredients_select_active" ON public.ingredients
  FOR SELECT TO authenticated
  USING (public.current_user_is_active());

DROP POLICY IF EXISTS "ingredients_insert_owner_only" ON public.ingredients;
CREATE POLICY "ingredients_insert_owner_only" ON public.ingredients
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "ingredients_update_active" ON public.ingredients;
CREATE POLICY "ingredients_update_active" ON public.ingredients
  FOR UPDATE TO authenticated
  USING (public.current_user_is_active())
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "ingredients_delete_owner_only" ON public.ingredients;
CREATE POLICY "ingredients_delete_owner_only" ON public.ingredients
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- 6. Pastikan hak akses GRANT level tabel untuk user yang sudah login (disaring RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ingredients TO authenticated;
GRANT EXECUTE ON FUNCTION public.guard_kasir_ingredient_update() TO authenticated;
