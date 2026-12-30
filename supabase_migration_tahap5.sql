-- ============================================================================
-- MIGRASI AMAN PRODUKSI: PENGUATAN KEAMANAN + TAHAP 5 (KARYAWAN, ABSENSI, KASBON, GAJI)
-- ============================================================================
-- Aman dijalankan pada database Supabase yang SUDAH LIVE (tidak menghapus data lama).
-- Tempel (paste) seluruh isi file ini di SQL Editor Supabase lalu klik "Run".
--
-- PENTING (LANGKAH MANUAL WAJIB DI DASHBOARD SUPABASE):
-- 1. Buka Authentication -> Providers -> Email (atau Authentication -> Sign In / Up).
-- 2. MATIKAN "Allow new users to sign up" agar orang asing tidak bisa mendaftar sendiri.
-- 3. Tambahkan akun kasir/karyawan baru secara manual dari menu Authentication -> Users.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- BAGIAN A: PENGUATAN KEAMANAN PROFILES & RLS
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- 1. Tutup celah privilege escalation: akun baru SELALU mendapat peran 'kasir',
--    TIDAK PERNAH membaca role dari raw_user_meta_data milik klien!
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role, is_active)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1)),
    'kasir',
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 2. Helper pengecekan akun aktif (kill-switch untuk kasir yang resign)
CREATE OR REPLACE FUNCTION public.current_user_is_active()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_active FROM public.profiles WHERE id = auth.uid()),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_owner()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT (role = 'pemilik' AND is_active = TRUE) FROM public.profiles WHERE id = auth.uid()),
    FALSE
  );
$$;

-- 3. Perketat RLS pada tabel lama agar akun nonaktif terblokir total
--    dan Kasir tidak dapat menarik akumulasi data bulanan lewat API.

-- profiles
DROP POLICY IF EXISTS "profiles_select_self_or_owner" ON public.profiles;
CREATE POLICY "profiles_select_self_or_owner" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_active_owner());

DROP POLICY IF EXISTS "profiles_update_owner_only" ON public.profiles;
CREATE POLICY "profiles_update_owner_only" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

-- menus
DROP POLICY IF EXISTS "menus_select_authenticated" ON public.menus;
CREATE POLICY "menus_select_authenticated" ON public.menus
  FOR SELECT TO authenticated
  USING (public.current_user_is_active());

DROP POLICY IF EXISTS "menus_insert_owner_only" ON public.menus;
CREATE POLICY "menus_insert_owner_only" ON public.menus
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "menus_update_owner_only" ON public.menus;
CREATE POLICY "menus_update_owner_only" ON public.menus
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "menus_delete_owner_only" ON public.menus;
CREATE POLICY "menus_delete_owner_only" ON public.menus
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- toppings
DROP POLICY IF EXISTS "toppings_select_authenticated" ON public.toppings;
CREATE POLICY "toppings_select_authenticated" ON public.toppings
  FOR SELECT TO authenticated
  USING (public.current_user_is_active());

DROP POLICY IF EXISTS "toppings_insert_owner_only" ON public.toppings;
CREATE POLICY "toppings_insert_owner_only" ON public.toppings
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "toppings_update_owner_only" ON public.toppings;
CREATE POLICY "toppings_update_owner_only" ON public.toppings
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "toppings_delete_owner_only" ON public.toppings;
CREATE POLICY "toppings_delete_owner_only" ON public.toppings
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- expense_templates
DROP POLICY IF EXISTS "expense_templates_select_authenticated" ON public.expense_templates;
CREATE POLICY "expense_templates_select_authenticated" ON public.expense_templates
  FOR SELECT TO authenticated
  USING (public.current_user_is_active());

DROP POLICY IF EXISTS "expense_templates_insert_owner_only" ON public.expense_templates;
CREATE POLICY "expense_templates_insert_owner_only" ON public.expense_templates
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "expense_templates_update_owner_only" ON public.expense_templates;
CREATE POLICY "expense_templates_update_owner_only" ON public.expense_templates
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "expense_templates_delete_owner_only" ON public.expense_templates;
CREATE POLICY "expense_templates_delete_owner_only" ON public.expense_templates
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- transactions: Kasir hanya boleh baca 2 hari terakhir; Pemilik baca semua
DROP POLICY IF EXISTS "transactions_select_authenticated" ON public.transactions;
CREATE POLICY "transactions_select_authenticated" ON public.transactions
  FOR SELECT TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND created_at >= (NOW() - INTERVAL '2 days'))
  );

DROP POLICY IF EXISTS "transactions_insert_authenticated" ON public.transactions;
CREATE POLICY "transactions_insert_authenticated" ON public.transactions
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "transactions_update_void_or_owner" ON public.transactions;
CREATE POLICY "transactions_update_void_or_owner" ON public.transactions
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

DROP POLICY IF EXISTS "transactions_delete_owner_only" ON public.transactions;
CREATE POLICY "transactions_delete_owner_only" ON public.transactions
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- transaction_items
DROP POLICY IF EXISTS "transaction_items_select_authenticated" ON public.transaction_items;
CREATE POLICY "transaction_items_select_authenticated" ON public.transaction_items
  FOR SELECT TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND created_at >= (NOW() - INTERVAL '2 days'))
  );

DROP POLICY IF EXISTS "transaction_items_insert_authenticated" ON public.transaction_items;
CREATE POLICY "transaction_items_insert_authenticated" ON public.transaction_items
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "transaction_items_update_owner_only" ON public.transaction_items;
CREATE POLICY "transaction_items_update_owner_only" ON public.transaction_items
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "transaction_items_delete_owner_only" ON public.transaction_items;
CREATE POLICY "transaction_items_delete_owner_only" ON public.transaction_items
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- expenses: Kasir hanya boleh baca 2 hari terakhir; Pemilik baca/ubah/hapus semua
DROP POLICY IF EXISTS "expenses_select_authenticated" ON public.expenses;
CREATE POLICY "expenses_select_authenticated" ON public.expenses
  FOR SELECT TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND created_at >= (NOW() - INTERVAL '2 days'))
  );

DROP POLICY IF EXISTS "expenses_insert_authenticated" ON public.expenses;
CREATE POLICY "expenses_insert_authenticated" ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "expenses_update_owner_only" ON public.expenses;
CREATE POLICY "expenses_update_owner_only" ON public.expenses
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "expenses_delete_owner_only" ON public.expenses;
CREATE POLICY "expenses_delete_owner_only" ON public.expenses
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- daily_closings: Kasir hanya boleh baca/ubah tutup warung 2 hari terakhir
DROP POLICY IF EXISTS "daily_closings_select_authenticated" ON public.daily_closings;
CREATE POLICY "daily_closings_select_authenticated" ON public.daily_closings
  FOR SELECT TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND date >= (CURRENT_DATE - 1))
  );

DROP POLICY IF EXISTS "daily_closings_insert_authenticated" ON public.daily_closings;
CREATE POLICY "daily_closings_insert_authenticated" ON public.daily_closings
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "daily_closings_update_authenticated" ON public.daily_closings;
CREATE POLICY "daily_closings_update_authenticated" ON public.daily_closings
  FOR UPDATE TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND date >= (CURRENT_DATE - 1))
  )
  WITH CHECK (
    public.is_active_owner()
    OR (public.current_user_is_active() AND date >= (CURRENT_DATE - 1))
  );

DROP POLICY IF EXISTS "daily_closings_delete_owner_only" ON public.daily_closings;
CREATE POLICY "daily_closings_delete_owner_only" ON public.daily_closings
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- ----------------------------------------------------------------------------
-- BAGIAN B: TABEL BARU TAHAP 5 (KARYAWAN, ABSENSI, KASBON, PENGGAJIAN)
-- ----------------------------------------------------------------------------

-- 1. Daftar Karyawan
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT 'Karyawan',
  phone TEXT NOT NULL DEFAULT '',
  pay_type TEXT NOT NULL DEFAULT 'harian' CHECK (pay_type IN ('harian', 'mingguan', 'bulanan')),
  base_salary INTEGER NOT NULL DEFAULT 0 CHECK (base_salary >= 0),
  meal_allowance INTEGER NOT NULL DEFAULT 0 CHECK (meal_allowance >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Absensi Harian Karyawan
CREATE TABLE IF NOT EXISTS public.attendances (
  id UUID PRIMARY KEY,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'hadir' CHECK (status IN ('hadir', 'setengah', 'libur', 'izin')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendances_date ON public.attendances (date DESC);
CREATE INDEX IF NOT EXISTS idx_attendances_emp_date ON public.attendances (employee_id, date DESC);

-- 3. Buku Kasbon (Karyawan & Pelanggan)
CREATE TABLE IF NOT EXISTS public.kasbons (
  id UUID PRIMARY KEY,
  borrower_type TEXT NOT NULL DEFAULT 'pelanggan' CHECK (borrower_type IN ('karyawan', 'pelanggan')),
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  borrower_name TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'belum_lunas' CHECK (status IN ('belum_lunas', 'lunas')),
  source TEXT NOT NULL DEFAULT 'laci' CHECK (source IN ('laci', 'transfer')),
  repayment_source TEXT CHECK (repayment_source IN ('laci', 'transfer', 'potong_gaji')),
  expense_id UUID,
  notes TEXT NOT NULL DEFAULT '',
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kasbons_status ON public.kasbons (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kasbons_employee ON public.kasbons (employee_id);

-- 4. Riwayat Pembayaran Gaji (Payrolls — khusus Pemilik)
CREATE TABLE IF NOT EXISTS public.payrolls (
  id UUID PRIMARY KEY,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  employee_name TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  days_present INTEGER NOT NULL DEFAULT 0,
  days_half INTEGER NOT NULL DEFAULT 0,
  gross_salary INTEGER NOT NULL DEFAULT 0,
  bonus INTEGER NOT NULL DEFAULT 0,
  kasbon_deduction INTEGER NOT NULL DEFAULT 0,
  net_salary INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'laci' CHECK (source IN ('laci', 'transfer')),
  expense_id UUID,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payrolls_created_at ON public.payrolls (created_at DESC);

-- Trigger updated_at untuk tabel baru
DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
CREATE TRIGGER trg_employees_updated_at BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_attendances_updated_at ON public.attendances;
CREATE TRIGGER trg_attendances_updated_at BEFORE UPDATE ON public.attendances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_kasbons_updated_at ON public.kasbons;
CREATE TRIGGER trg_kasbons_updated_at BEFORE UPDATE ON public.kasbons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_payrolls_updated_at ON public.payrolls;
CREATE TRIGGER trg_payrolls_updated_at BEFORE UPDATE ON public.payrolls
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Aktifkan RLS pada semua tabel baru
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kasbons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payrolls ENABLE ROW LEVEL SECURITY;

-- === POLICIES: employees (Kasir hanya BACA untuk absen/kasbon; Pemilik kelola penuh) ===
DROP POLICY IF EXISTS "employees_select_active" ON public.employees;
CREATE POLICY "employees_select_active" ON public.employees
  FOR SELECT TO authenticated
  USING (public.current_user_is_active());

DROP POLICY IF EXISTS "employees_insert_owner_only" ON public.employees;
CREATE POLICY "employees_insert_owner_only" ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "employees_update_owner_only" ON public.employees;
CREATE POLICY "employees_update_owner_only" ON public.employees
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "employees_delete_owner_only" ON public.employees;
CREATE POLICY "employees_delete_owner_only" ON public.employees
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- === POLICIES: attendances (Kasir boleh isi/ubah absensi hari ini; Pemilik penuh) ===
DROP POLICY IF EXISTS "attendances_select_role" ON public.attendances;
CREATE POLICY "attendances_select_role" ON public.attendances
  FOR SELECT TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND date >= (CURRENT_DATE - 1))
  );

DROP POLICY IF EXISTS "attendances_insert_active" ON public.attendances;
CREATE POLICY "attendances_insert_active" ON public.attendances
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "attendances_update_role" ON public.attendances;
CREATE POLICY "attendances_update_role" ON public.attendances
  FOR UPDATE TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND date >= (CURRENT_DATE - 1))
  )
  WITH CHECK (
    public.is_active_owner()
    OR (public.current_user_is_active() AND date >= (CURRENT_DATE - 1))
  );

DROP POLICY IF EXISTS "attendances_delete_owner_only" ON public.attendances;
CREATE POLICY "attendances_delete_owner_only" ON public.attendances
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- === POLICIES: kasbons (Kasir boleh catat & tandai lunas pelanggan; Pemilik penuh) ===
DROP POLICY IF EXISTS "kasbons_select_active" ON public.kasbons;
CREATE POLICY "kasbons_select_active" ON public.kasbons
  FOR SELECT TO authenticated
  USING (public.current_user_is_active());

DROP POLICY IF EXISTS "kasbons_insert_active" ON public.kasbons;
CREATE POLICY "kasbons_insert_active" ON public.kasbons
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "kasbons_update_active" ON public.kasbons;
CREATE POLICY "kasbons_update_active" ON public.kasbons
  FOR UPDATE TO authenticated
  USING (public.current_user_is_active())
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "kasbons_delete_owner_only" ON public.kasbons;
CREATE POLICY "kasbons_delete_owner_only" ON public.kasbons
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- === POLICIES: payrolls (RAHASIA GAJI — HANYA PEMILIK yang boleh baca/tulis/ubah/hapus) ===
DROP POLICY IF EXISTS "payrolls_owner_all" ON public.payrolls;
CREATE POLICY "payrolls_owner_all" ON public.payrolls
  FOR ALL TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());
