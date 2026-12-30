import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const AUTH_CACHE_KEY = 'abbajon_active_user_v1';

export const USER_ROLES = Object.freeze({
  KASIR: 'kasir',
  PEMILIK: 'pemilik',
});

function readCachedUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.role) return parsed;
    return null;
  } catch {
    return null;
  }
}

function writeCachedUser(userObj) {
  if (typeof window === 'undefined') return;
  try {
    if (!userObj) {
      window.localStorage.removeItem(AUTH_CACHE_KEY);
    } else {
      window.localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(userObj));
    }
  } catch {
    // Abaikan jika localStorage terbatas
  }
}

/**
 * Membersihkan token sesi Supabase di localStorage agar logout tetap instan
 * meski jaringan sedang lambat atau Web Lock sedang dipakai proses sync.
 */
function clearSupabaseLocalTokens() {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && (key.startsWith('sb-') || key.includes('supabase.auth'))) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

async function fetchProfileFromSupabase(authUser) {
  if (!supabase || !authUser) return null;
  try {
    // 1. Coba baca lengkap beserta is_active (Tahap 5+)
    let { data, error } = await supabase
      .from('profiles')
      .select('full_name, role, is_active')
      .eq('id', authUser.id)
      .maybeSingle();

    // 2. Fallback otomatis bila kolom is_active belum ada (migrasi Tahap 5 belum dijalankan)
    if (error) {
      const fallback = await supabase
        .from('profiles')
        .select('full_name, role')
        .eq('id', authUser.id)
        .maybeSingle();
      if (!fallback.error) {
        data = fallback.data ? { ...fallback.data, is_active: true } : null;
        error = null;
      } else {
        error = fallback.error;
      }
    }

    if (error || !data) {
      return {
        id: authUser.id,
        email: authUser.email || '',
        fullName:
          authUser.user_metadata?.full_name ||
          (authUser.email ? authUser.email.split('@')[0] : 'Pengguna'),
        role: USER_ROLES.KASIR,
        isActive: true,
        profileWarning: error
          ? `Gagal baca profil Supabase: ${error.message}`
          : `Baris profil untuk ID ${authUser.id} belum ada di tabel profiles Supabase.`,
        mode: 'supabase',
      };
    }

    if (data.is_active === false) {
      return {
        id: authUser.id,
        email: authUser.email || '',
        fullName: data.full_name || 'Pengguna',
        role: USER_ROLES.KASIR,
        isActive: false,
        profileWarning: '',
        mode: 'supabase',
      };
    }

    const normalizedRole = String(data.role || '').trim().toLowerCase();
    const resolvedRole =
      normalizedRole === USER_ROLES.PEMILIK || normalizedRole === 'owner'
        ? USER_ROLES.PEMILIK
        : USER_ROLES.KASIR;

    return {
      id: authUser.id,
      email: authUser.email || '',
      fullName:
        data.full_name ||
        (authUser.email ? authUser.email.split('@')[0] : 'Pengguna'),
      role: resolvedRole,
      isActive: true,
      profileWarning: '',
      mode: 'supabase',
    };
  } catch (err) {
    return {
      id: authUser.id,
      email: authUser.email || '',
      fullName: authUser.email ? authUser.email.split('@')[0] : 'Pengguna',
      role: USER_ROLES.KASIR,
      isActive: true,
      profileWarning: err?.message || 'Gagal menghubungi server profil.',
      mode: 'supabase',
    };
  }
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readCachedUser());
  const [loading, setLoading] = useState(() => isSupabaseConfigured);
  const isLoggingOutRef = useRef(false);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        if (!mounted || isLoggingOutRef.current) return;
        if (session?.user) {
          const profile = await fetchProfileFromSupabase(session.user);
          if (mounted && !isLoggingOutRef.current && profile) {
            if (profile.isActive === false) {
              supabase.auth.signOut({ scope: 'local' }).catch(() => {});
              setUser(null);
              writeCachedUser(null);
            } else {
              setUser(profile);
              writeCachedUser(profile);
            }
          }
        } else {
          // Jika sesi Supabase di perangkat sudah tidak ada/expired, bersihkan cache akun Supabase lama
          const cached = readCachedUser();
          if (cached?.mode === 'supabase') {
            setUser(null);
            writeCachedUser(null);
          }
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setUser(null);
        writeCachedUser(null);
        return;
      }
      if (isLoggingOutRef.current) return;
      if (session?.user) {
        const profile = await fetchProfileFromSupabase(session.user);
        if (mounted && !isLoggingOutRef.current && profile) {
          if (profile.isActive === false) {
            setUser(null);
            writeCachedUser(null);
          } else {
            setUser(profile);
            writeCachedUser(profile);
          }
        }
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  const loginWithEmail = async ({ email, password }) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Masukkan alamat email yang benar.');
    }
    if (cleanPassword.length < 4) {
      throw new Error('Kata sandi minimal 4 karakter.');
    }

    isLoggingOutRef.current = false;

    // Mode Supabase asli apabila .env telah diisi
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });

      if (error) {
        throw new Error(
          error.message === 'Invalid login credentials'
            ? 'Email atau kata sandi salah.'
            : error.message
        );
      }

      const profile = await fetchProfileFromSupabase(data.user);
      if (profile && profile.isActive === false) {
        supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        throw new Error(
          'Akun ini sedang dinonaktifkan oleh Pemilik. Hubungi Pemilik warung.'
        );
      }
      setUser(profile);
      writeCachedUser(profile);
      return profile;
    }

    // Mode simulasi lokal saat .env Supabase belum terisi
    const lower = cleanEmail.toLowerCase();
    const inferredRole =
      lower.includes('pemilik') ||
      lower.includes('bos') ||
      lower.includes('owner') ||
      lower.includes('admin')
        ? USER_ROLES.PEMILIK
        : USER_ROLES.KASIR;

    const localProfile = {
      id: `lokal_${inferredRole}`,
      email: cleanEmail,
      fullName:
        inferredRole === USER_ROLES.PEMILIK
          ? 'Pemilik Warung'
          : 'Kasir Warung',
      role: inferredRole,
      mode: 'simulasi',
    };

    setUser(localProfile);
    writeCachedUser(localProfile);
    return localProfile;
  };

  const loginAsDemoRole = (role) => {
    isLoggingOutRef.current = false;
    const validRole =
      role === USER_ROLES.PEMILIK ? USER_ROLES.PEMILIK : USER_ROLES.KASIR;
    const demoProfile = {
      id: `simulasi_${validRole}`,
      email:
        validRole === USER_ROLES.PEMILIK
          ? 'pemilik@abbajon.id'
          : 'kasir@abbajon.id',
      fullName:
        validRole === USER_ROLES.PEMILIK ? 'Pemilik / Bos' : 'Kasir Warung',
      role: validRole,
      mode: 'simulasi',
    };
    setUser(demoProfile);
    writeCachedUser(demoProfile);
    return demoProfile;
  };

  const logout = () => {
    // 1. Kunci flag agar callback async yang sedang jalan tidak memulihkan user lagi
    isLoggingOutRef.current = true;

    // 2. Kosongkan state & cache lokal secara instan (0ms, tidak pernah macet)
    writeCachedUser(null);
    clearSupabaseLocalTokens();
    setUser(null);

    // 3. Jalankan signOut Supabase secara non-blocking di latar belakang
    if (isSupabaseConfigured && supabase) {
      Promise.race([
        supabase.auth.signOut({ scope: 'local' }),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]).catch(() => {});
    }
  };

  const refreshProfile = async () => {
    if (!isSupabaseConfigured || !supabase) return user;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      logout();
      return null;
    }
    const profile = await fetchProfileFromSupabase(session.user);
    if (profile) {
      if (profile.isActive === false) {
        logout();
        return null;
      }
      setUser(profile);
      writeCachedUser(profile);
    }
    return profile;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isOwner: user?.role === USER_ROLES.PEMILIK,
        isKasir: user?.role === USER_ROLES.KASIR,
        isSupabaseConfigured,
        loginWithEmail,
        loginAsDemoRole,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }
  return ctx;
}
