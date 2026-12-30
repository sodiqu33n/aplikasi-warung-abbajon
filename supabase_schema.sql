-- ============================================================================
-- SKEMA DATABASE SUPABASE — APLIKASI KEUANGAN WARUNG MIE AYAM & BAKSO ABBAJON
-- ============================================================================
-- Petunjuk penggunaan:
-- 1. Buka Dashboard Supabase proyek Anda -> menu "SQL Editor".
-- 2. Tempel (paste) seluruh isi file ini lalu klik "Run".
-- 3. Setelah membuat akun di menu Authentication -> Users, ubah peran Pemilik:
--      UPDATE public.profiles SET role = 'pemilik', full_name = 'Bos Abbajon'
--      WHERE id = '<UUID_USER_PEMILIK>';
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABEL PROFILES (Peran Pengguna: 'kasir' atau 'pemilik')
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'kasir' CHECK (role IN ('kasir', 'pemilik')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fungsi helper untuk mengecek peran user aktif tanpa memicu rekursi RLS
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role FROM public.profiles WHERE id = auth.uid()),
    'kasir'
  );
$$;

-- Trigger otomatis membuat baris profile saat akun baru terdaftar di auth.users.
-- KEAMANAN: Peran akun baru SELALU 'kasir' (tidak membaca metadata dari klien).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1)),
    'kasir'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Trigger pembaruan otomatis kolom updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. TABEL MASTER: MENUS, TOPPINGS, EXPENSE_TEMPLATES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.menus (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('mie_ayam', 'bakso', 'minuman')),
  price INTEGER NOT NULL CHECK (price >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.toppings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.expense_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  default_category TEXT NOT NULL DEFAULT 'bahan'
    CHECK (default_category IN ('bahan', 'operasional', 'prive', 'kasbon')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. TABEL OPERASIONAL: TRANSACTIONS, TRANSACTION_ITEMS, EXPENSES, DAILY_CLOSINGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY,
  order_type TEXT NOT NULL CHECK (order_type IN ('dine_in', 'takeaway')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'qris', 'ojol')),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  cash_received INTEGER NOT NULL DEFAULT 0 CHECK (cash_received >= 0),
  change_amount INTEGER NOT NULL DEFAULT 0 CHECK (change_amount >= 0),
  takeaway_fee INTEGER NOT NULL DEFAULT 0 CHECK (takeaway_fee >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided')),
  void_reason TEXT,
  cashier_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_void_reason_required CHECK (
    status <> 'voided' OR (void_reason IS NOT NULL AND length(trim(void_reason)) > 0)
  )
);

CREATE TABLE IF NOT EXISTS public.transaction_items (
  id UUID PRIMARY KEY,
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  menu_id UUID,
  menu_name TEXT NOT NULL,
  base_price INTEGER NOT NULL CHECK (base_price >= 0),
  toppings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  qty INTEGER NOT NULL CHECK (qty > 0),
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('bahan', 'operasional', 'prive', 'kasbon')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  source TEXT NOT NULL CHECK (source IN ('laci', 'transfer')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_closings (
  id UUID PRIMARY KEY,
  date DATE NOT NULL,
  opening_cash INTEGER NOT NULL DEFAULT 0,
  expected_cash INTEGER NOT NULL DEFAULT 0,
  actual_cash INTEGER NOT NULL DEFAULT 0,
  discrepancy INTEGER NOT NULL DEFAULT 0,
  total_sales INTEGER NOT NULL DEFAULT 0,
  total_expenses INTEGER NOT NULL DEFAULT 0,
  net_cash INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index untuk mempercepat query harian & laporan cloud
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON public.transactions (status);
CREATE INDEX IF NOT EXISTS idx_transaction_items_tx_id ON public.transaction_items (transaction_id);
CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON public.expenses (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_daily_closings_date ON public.daily_closings (date DESC);

-- Trigger pengaman tambahan: Kasir hanya boleh mengubah transaksi untuk pembatalan (void)
-- dan tidak boleh mengubah nominal, tipe pesanan, atau metode bayar transaksi yang sudah masuk.
CREATE OR REPLACE FUNCTION public.guard_kasir_transaction_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.current_user_role() <> 'pemilik' THEN
    IF NEW.total_amount <> OLD.total_amount
       OR NEW.cash_received <> OLD.cash_received
       OR NEW.change_amount <> OLD.change_amount
       OR NEW.order_type <> OLD.order_type
       OR NEW.payment_method <> OLD.payment_method THEN
      RAISE EXCEPTION 'Kasir tidak diperbolehkan mengubah nominal atau detail transaksi lama.';
    END IF;

    IF OLD.status = 'voided' AND NEW.status <> 'voided' THEN
      RAISE EXCEPTION 'Kasir tidak diperbolehkan mengembalikan transaksi yang sudah dibatalkan.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_kasir_transaction_update ON public.transactions;
CREATE TRIGGER trg_guard_kasir_transaction_update
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_kasir_transaction_update();

-- Trigger updated_at pada seluruh tabel
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_menus_updated_at ON public.menus;
CREATE TRIGGER trg_menus_updated_at BEFORE UPDATE ON public.menus
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_toppings_updated_at ON public.toppings;
CREATE TRIGGER trg_toppings_updated_at BEFORE UPDATE ON public.toppings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expense_templates_updated_at ON public.expense_templates;
CREATE TRIGGER trg_expense_templates_updated_at BEFORE UPDATE ON public.expense_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_transaction_items_updated_at ON public.transaction_items;
CREATE TRIGGER trg_transaction_items_updated_at BEFORE UPDATE ON public.transaction_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_daily_closings_updated_at ON public.daily_closings;
CREATE TRIGGER trg_daily_closings_updated_at BEFORE UPDATE ON public.daily_closings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. AKTIFKAN ROW LEVEL SECURITY (RLS) & KEBIJAKAN AKSES PERAN
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.toppings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;

-- === POLICIES: profiles ===
DROP POLICY IF EXISTS "profiles_select_self_or_owner" ON public.profiles;
CREATE POLICY "profiles_select_self_or_owner" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "profiles_update_owner_only" ON public.profiles;
CREATE POLICY "profiles_update_owner_only" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'pemilik')
  WITH CHECK (public.current_user_role() = 'pemilik');

-- === POLICIES: menus (Kasir hanya BACA; Pemilik boleh TAMBAH/UBAH/HAPUS) ===
DROP POLICY IF EXISTS "menus_select_authenticated" ON public.menus;
CREATE POLICY "menus_select_authenticated" ON public.menus
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "menus_insert_owner_only" ON public.menus;
CREATE POLICY "menus_insert_owner_only" ON public.menus
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "menus_update_owner_only" ON public.menus;
CREATE POLICY "menus_update_owner_only" ON public.menus
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'pemilik')
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "menus_delete_owner_only" ON public.menus;
CREATE POLICY "menus_delete_owner_only" ON public.menus
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'pemilik');

-- === POLICIES: toppings (Kasir hanya BACA; Pemilik boleh TAMBAH/UBAH/HAPUS) ===
DROP POLICY IF EXISTS "toppings_select_authenticated" ON public.toppings;
CREATE POLICY "toppings_select_authenticated" ON public.toppings
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "toppings_insert_owner_only" ON public.toppings;
CREATE POLICY "toppings_insert_owner_only" ON public.toppings
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "toppings_update_owner_only" ON public.toppings;
CREATE POLICY "toppings_update_owner_only" ON public.toppings
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'pemilik')
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "toppings_delete_owner_only" ON public.toppings;
CREATE POLICY "toppings_delete_owner_only" ON public.toppings
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'pemilik');

-- === POLICIES: expense_templates (Kasir hanya BACA; Pemilik boleh kelola) ===
DROP POLICY IF EXISTS "expense_templates_select_authenticated" ON public.expense_templates;
CREATE POLICY "expense_templates_select_authenticated" ON public.expense_templates
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "expense_templates_insert_owner_only" ON public.expense_templates;
CREATE POLICY "expense_templates_insert_owner_only" ON public.expense_templates
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "expense_templates_update_owner_only" ON public.expense_templates;
CREATE POLICY "expense_templates_update_owner_only" ON public.expense_templates
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'pemilik')
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "expense_templates_delete_owner_only" ON public.expense_templates;
CREATE POLICY "expense_templates_delete_owner_only" ON public.expense_templates
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'pemilik');

-- === POLICIES: transactions (Kasir TIDAK BISA HAPUS permanen) ===
DROP POLICY IF EXISTS "transactions_select_authenticated" ON public.transactions;
CREATE POLICY "transactions_select_authenticated" ON public.transactions
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "transactions_insert_authenticated" ON public.transactions;
CREATE POLICY "transactions_insert_authenticated" ON public.transactions
  FOR INSERT TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "transactions_update_void_or_owner" ON public.transactions;
CREATE POLICY "transactions_update_void_or_owner" ON public.transactions
  FOR UPDATE TO authenticated
  USING (TRUE)
  WITH CHECK (
    public.current_user_role() = 'pemilik'
    OR (status = 'voided' AND void_reason IS NOT NULL AND length(trim(void_reason)) > 0)
  );

-- Tidak ada policy DELETE untuk kasir (hanya pemilik jika sangat diperlukan)
DROP POLICY IF EXISTS "transactions_delete_owner_only" ON public.transactions;
CREATE POLICY "transactions_delete_owner_only" ON public.transactions
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'pemilik');

-- === POLICIES: transaction_items (Kasir hanya BACA & TAMBAH, tidak bisa UBAH/HAPUS) ===
DROP POLICY IF EXISTS "transaction_items_select_authenticated" ON public.transaction_items;
CREATE POLICY "transaction_items_select_authenticated" ON public.transaction_items
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "transaction_items_insert_authenticated" ON public.transaction_items;
CREATE POLICY "transaction_items_insert_authenticated" ON public.transaction_items
  FOR INSERT TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "transaction_items_update_owner_only" ON public.transaction_items;
CREATE POLICY "transaction_items_update_owner_only" ON public.transaction_items
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'pemilik')
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "transaction_items_delete_owner_only" ON public.transaction_items;
CREATE POLICY "transaction_items_delete_owner_only" ON public.transaction_items
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'pemilik');

-- === POLICIES: expenses (Kasir BACA & TAMBAH; hanya Pemilik boleh UBAH/HAPUS) ===
DROP POLICY IF EXISTS "expenses_select_authenticated" ON public.expenses;
CREATE POLICY "expenses_select_authenticated" ON public.expenses
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "expenses_insert_authenticated" ON public.expenses;
CREATE POLICY "expenses_insert_authenticated" ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "expenses_update_owner_only" ON public.expenses;
CREATE POLICY "expenses_update_owner_only" ON public.expenses
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'pemilik')
  WITH CHECK (public.current_user_role() = 'pemilik');

DROP POLICY IF EXISTS "expenses_delete_owner_only" ON public.expenses;
CREATE POLICY "expenses_delete_owner_only" ON public.expenses
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'pemilik');

-- === POLICIES: daily_closings (Kasir BACA/TAMBAH/UBAH tutup hari ini; hanya Pemilik HAPUS) ===
DROP POLICY IF EXISTS "daily_closings_select_authenticated" ON public.daily_closings;
CREATE POLICY "daily_closings_select_authenticated" ON public.daily_closings
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "daily_closings_insert_authenticated" ON public.daily_closings;
CREATE POLICY "daily_closings_insert_authenticated" ON public.daily_closings
  FOR INSERT TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "daily_closings_update_authenticated" ON public.daily_closings;
CREATE POLICY "daily_closings_update_authenticated" ON public.daily_closings
  FOR UPDATE TO authenticated
  USING (TRUE)
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "daily_closings_delete_owner_only" ON public.daily_closings;
CREATE POLICY "daily_closings_delete_owner_only" ON public.daily_closings
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'pemilik');

-- ----------------------------------------------------------------------------
-- 5. IZIN LEVEL TABEL (GRANT) UNTUK USER LOGIN (DISARING KETAT OLEH RLS)
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
