import { useCallback, useEffect } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

/** Full-screen image viewer. items: [{ src, title?, caption? }] */
export default function Lightbox({ items, index, onClose, onIndex }) {
  const open = index !== null && index !== undefined && items[index];
  const go = useCallback((step) => onIndex((index + step + items.length) % items.length), [index, items.length, onIndex]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, go, onClose]);

  if (!open) return null;
  const item = items[index];

  return (
    <div className="animate-fade-in fixed inset-0 z-[80] flex flex-col bg-black/95" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="flex items-center justify-between px-4 py-3 text-sm text-white/70 sm:px-6">
        <span>
          {index + 1} / {items.length}
        </span>
        <button type="button" onClick={onClose} className="p-2 text-white hover:text-beige" aria-label="Close">
          <X size={24} />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-16" onClick={(e) => e.stopPropagation()}>
        <img key={item.src} src={item.src} alt={item.title || ""} className="animate-fade-in max-h-full max-w-full object-contain" />
        {items.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 bg-white/10 p-3 text-white hover:bg-white/20 sm:left-4" aria-label="Previous">
              <ChevronLeft size={22} />
            </button>
            <button type="button" onClick={() => go(1)} className="absolute right-2 top-1/2 -translate-y-1/2 bg-white/10 p-3 text-white hover:bg-white/20 sm:right-4" aria-label="Next">
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>
      {(item.title || item.caption) && (
        <div className="px-4 py-4 text-center text-white sm:px-6" onClick={(e) => e.stopPropagation()}>
          {item.title && <p className="font-display text-lg">{item.title}</p>}
          {item.caption && <p className="mt-1 text-xs uppercase tracking-[0.2em] text-white/60">{item.caption}</p>}
        </div>
      )}
    </div>
  );
}
