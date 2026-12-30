import { X } from 'lucide-react';

export function PhotoLightbox({ src, title = 'Foto Nota Belanja', onClose }) {
  if (!src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/85 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-[410px] flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <p className="truncate text-sm font-extrabold text-stone-900">
            {title}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup foto nota"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-700 hover:bg-stone-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-auto bg-stone-900 p-2">
          <img
            src={src}
            alt={title}
            className="mx-auto max-h-[75dvh] w-auto rounded-xl object-contain"
          />
        </div>
      </div>
    </div>
  );
}
