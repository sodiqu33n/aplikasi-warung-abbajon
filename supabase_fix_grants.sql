-- ============================================================================
-- PERBAIKAN IZIN AKSES (GRANT) UNTUK ROLE AUTHENTICATED DI SUPABASE
-- ============================================================================
-- Jalankan skrip ini di SQL Editor Supabase jika muncul error:
--   "permission denied for table profiles" (atau tabel lain di schema public).
--
-- Tetap 100% aman: akses anon tidak dibuka, dan setiap baris tetap disaring
-- ketat oleh Row Level Security (RLS) sesuai peran 'kasir' dan 'pemilik'.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
