-- ============================================================================
-- MIGRASI AMAN PRODUKSI TAHAP 6: PEMASUKAN LAIN, PINDAH SALDO & TAGIHAN RUTIN
-- ============================================================================
-- Prasyarat: supabase_migration_tahap5.sql sudah dijalankan terlebih dahulu.
-- Aman dijalankan pada database Supabase yang sudah live (tidak menghapus data).
-- ============================================================================

-- 1. Pemasukan Lain (Borongan / Katering, Tambah Modal, Pemasukan Sampingan)
CREATE TABLE IF NOT EXISTS public.other_incomes (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'borongan'
    CHECK (category IN ('borongan', 'modal', 'lainnya')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  source TEXT NOT NULL DEFAULT 'laci' CHECK (source IN ('laci', 'transfer')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_other_incomes_created_at
  ON public.other_incomes (created_at DESC);

-- 2. Pindah Saldo Antar Kantong (Setor Tunai Laci -> Bank, atau Tarik Bank -> Laci)
CREATE TABLE IF NOT EXISTS public.wallet_transfers (
  id UUID PRIMARY KEY,
  from_wallet TEXT NOT NULL CHECK (from_wallet IN ('laci', 'transfer', 'qris_ojol')),
  to_wallet TEXT NOT NULL CHECK (to_wallet IN ('laci', 'transfer', 'qris_ojol')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_diff_wallets CHECK (from_wallet <> to_wallet)
);

CREATE INDEX IF NOT EXISTS idx_wallet_transfers_created_at
  ON public.wallet_transfers (created_at DESC);

-- 3. Tagihan Rutin Bulanan (Sewa Tempat, Listrik, Air, Kebersihan, dll.)
CREATE TABLE IF NOT EXISTS public.recurring_bills (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
  due_day INTEGER NOT NULL DEFAULT 1 CHECK (due_day BETWEEN 1 AND 31),
  last_paid_month TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger updated_at
DROP TRIGGER IF EXISTS trg_other_incomes_updated_at ON public.other_incomes;
CREATE TRIGGER trg_other_incomes_updated_at BEFORE UPDATE ON public.other_incomes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_wallet_transfers_updated_at ON public.wallet_transfers;
CREATE TRIGGER trg_wallet_transfers_updated_at BEFORE UPDATE ON public.wallet_transfers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_recurring_bills_updated_at ON public.recurring_bills;
CREATE TRIGGER trg_recurring_bills_updated_at BEFORE UPDATE ON public.recurring_bills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Aktifkan RLS
ALTER TABLE public.other_incomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_bills ENABLE ROW LEVEL SECURITY;

-- === POLICIES: other_incomes (Kasir boleh catat & baca 2 hari; Pemilik penuh) ===
DROP POLICY IF EXISTS "other_incomes_select_role" ON public.other_incomes;
CREATE POLICY "other_incomes_select_role" ON public.other_incomes
  FOR SELECT TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND created_at >= (NOW() - INTERVAL '2 days'))
  );

DROP POLICY IF EXISTS "other_incomes_insert_active" ON public.other_incomes;
CREATE POLICY "other_incomes_insert_active" ON public.other_incomes
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_is_active());

DROP POLICY IF EXISTS "other_incomes_owner_write" ON public.other_incomes;
CREATE POLICY "other_incomes_owner_write" ON public.other_incomes
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "other_incomes_owner_delete" ON public.other_incomes;
CREATE POLICY "other_incomes_owner_delete" ON public.other_incomes
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- === POLICIES: wallet_transfers (Hanya Pemilik penuh; Kasir boleh baca 2 hari untuk klop laci) ===
DROP POLICY IF EXISTS "wallet_transfers_select_role" ON public.wallet_transfers;
CREATE POLICY "wallet_transfers_select_role" ON public.wallet_transfers
  FOR SELECT TO authenticated
  USING (
    public.is_active_owner()
    OR (public.current_user_is_active() AND created_at >= (NOW() - INTERVAL '2 days'))
  );

DROP POLICY IF EXISTS "wallet_transfers_owner_insert" ON public.wallet_transfers;
CREATE POLICY "wallet_transfers_owner_insert" ON public.wallet_transfers
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "wallet_transfers_owner_update" ON public.wallet_transfers;
CREATE POLICY "wallet_transfers_owner_update" ON public.wallet_transfers
  FOR UPDATE TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "wallet_transfers_owner_delete" ON public.wallet_transfers;
CREATE POLICY "wallet_transfers_owner_delete" ON public.wallet_transfers
  FOR DELETE TO authenticated
  USING (public.is_active_owner());

-- === POLICIES: recurring_bills (Hanya Pemilik) ===
DROP POLICY IF EXISTS "recurring_bills_owner_all" ON public.recurring_bills;
CREATE POLICY "recurring_bills_owner_all" ON public.recurring_bills
  FOR ALL TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());
