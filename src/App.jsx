import { useEffect, useState } from 'react';
import { MobileShell } from './components/MobileShell';
import { useAuth } from './contexts/AuthContext';
import { seedDatabase } from './db/seed';
import { initAutoSync, syncNow } from './lib/sync';
import { BelanjaPage } from './pages/BelanjaPage';
import { KasirPage } from './pages/KasirPage';
import { LaporanPage } from './pages/LaporanPage';
import { LoginPage } from './pages/LoginPage';
import { TutupPage } from './pages/TutupPage';

export default function App() {
  const { user, loading: authLoading, isAuthenticated, isOwner } = useAuth();
  const [activeTab, setActiveTab] = useState('kasir');
  const [dbReady, setDbReady] = useState(false);
  const [initError, setInitError] = useState('');

  useEffect(() => {
    let active = true;

    seedDatabase()
      .then(() => {
        if (active) setDbReady(true);
      })
      .catch((error) => {
        console.error('Gagal menyiapkan penyimpanan lokal HP:', error);
        if (active) {
          setInitError(
            'Penyimpanan HP belum siap. Coba muat ulang halaman ini.'
          );
          setDbReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Pastikan kasir tidak pernah bisa masuk ke tab Laporan (khusus Pemilik)
  useEffect(() => {
    if (!isOwner && activeTab === 'laporan') {
      setActiveTab('kasir');
    }
  }, [isOwner, activeTab]);

  // Aktifkan sinkronisasi otomatis saat event 'online' & tarik menu terbaru setelah login
  useEffect(() => {
    if (!isAuthenticated || !dbReady) return undefined;

    const cleanupOnlineListener = initAutoSync({
      getRole: () => user?.role || 'kasir',
    });

    if (user?.mode === 'supabase' && navigator.onLine) {
      syncNow({ role: user.role });
    }

    return cleanupOnlineListener;
  }, [isAuthenticated, dbReady, user?.role, user?.mode]);

  if (authLoading || !dbReady) {
    return (
      <div className="min-h-dvh w-full bg-[#ebe6df]">
        <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col items-center justify-center bg-[#FFFBF5] px-6 text-center shadow-2xl">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-orange-200 border-t-[#9A3412]" />
          <p className="mt-3 text-sm font-bold text-stone-800">
            Menyiapkan Warung Abbajon...
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Sebentar ya, data di HP sedang dimuat.
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const handleSelectTab = (nextTab) => {
    if (nextTab === 'laporan' && !isOwner) {
      setActiveTab('kasir');
      return;
    }
    setActiveTab(nextTab);
  };

  const renderActivePage = () => {
    if (initError) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center">
          <p className="text-sm font-bold text-rose-900">{initError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 min-h-[48px] rounded-xl bg-[#9A3412] px-5 text-sm font-bold text-white"
          >
            Muat Ulang
          </button>
        </div>
      );
    }

    switch (activeTab) {
      case 'kasir':
        return <KasirPage />;
      case 'belanja':
        return <BelanjaPage />;
      case 'tutup':
        return <TutupPage />;
      case 'laporan':
        return isOwner ? <LaporanPage /> : <KasirPage />;
      default:
        return <KasirPage />;
    }
  };

  return (
    <MobileShell activeTab={activeTab} onSelectTab={handleSelectTab}>
      {renderActivePage()}
    </MobileShell>
  );
}
