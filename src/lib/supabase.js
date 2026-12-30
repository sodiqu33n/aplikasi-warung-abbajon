import { createClient } from '@supabase/supabase-js';

const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = String(
  import.meta.env.VITE_SUPABASE_ANON_KEY || ''
).trim();

const isPlaceholderUrl =
  !supabaseUrl ||
  supabaseUrl.includes('proyek-anda') ||
  supabaseUrl.includes('your-project');
const isPlaceholderKey =
  !supabaseAnonKey ||
  supabaseAnonKey.includes('kunci-anon-publik') ||
  supabaseAnonKey.includes('your-anon-key');

/**
 * True apabila variabel VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY sudah diisi dengan valid.
 */
export const isSupabaseConfigured = !isPlaceholderUrl && !isPlaceholderKey;

/**
 * Client Supabase (bernilai null apabila .env belum dikonfigurasi sehingga mode offline lokal tetap berjalan aman).
 */
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
