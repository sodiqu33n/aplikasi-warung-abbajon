import { useEffect, useState } from 'react';
import { MobileShell } from './components/MobileShell';
import { seedDatabase } from './db/seed';
import { BelanjaPage } from './pages/BelanjaPage';
import { KasirPage } from './pages/KasirPage';
import { LaporanPage } from './pages/LaporanPage';
import { TutupPage } from './pages/TutupPage';

export default function App() {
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

  const renderActivePage = () => {
    if (!dbReady) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-orange-200 border-t-[#9A3412]" />
          <p className="mt-3 text-sm font-bold text-stone-800">
            Menyiapkan data warung di HP...
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Sebentar ya, menu dan catatan sedang dimuat.
          </p>
        </div>
      );
    }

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
        return <LaporanPage />;
      default:
        return <KasirPage />;
    }
  };

  return (
    <MobileShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {renderActivePage()}
    </MobileShell>
  );
}
