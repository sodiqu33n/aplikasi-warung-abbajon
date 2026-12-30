import {
  ClipboardList,
  ShoppingBasket,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';

export const NAV_TABS = [
  { id: 'kasir', label: 'Kasir', Icon: UtensilsCrossed },
  { id: 'belanja', label: 'Belanja', Icon: ShoppingBasket },
  { id: 'tutup', label: 'Tutup', Icon: Wallet },
  { id: 'laporan', label: 'Laporan', Icon: ClipboardList },
];

export function BottomNav({ activeTab, onSelectTab }) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="safe-bottom fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-stone-200 bg-white/95 px-2 pt-1.5 backdrop-blur-md shadow-[0_-4px_16px_rgba(28,25,23,0.06)]"
    >
      <div className="grid grid-cols-4 gap-1.5">
        {NAV_TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 transition active:scale-95 ${
                isActive
                  ? 'bg-orange-100 text-[#9A3412]'
                  : 'text-stone-500 hover:bg-stone-100 hover:text-stone-800'
              }`}
            >
              <Icon
                className={`h-5 w-5 transition-transform ${
                  isActive ? 'scale-105 stroke-[2.4]' : 'stroke-[2]'
                }`}
              />
              <span
                className={`text-xs leading-none ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
