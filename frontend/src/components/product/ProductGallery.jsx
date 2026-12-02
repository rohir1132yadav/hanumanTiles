import { useState } from "react";
import { Expand } from "lucide-react";
import Lightbox from "../ui/Lightbox";

/** Main photo with thumbnails; click opens the full-screen viewer. */
export default function ProductGallery({ images, name }) {
  const [active, setActive] = useState(0);
  const [lightbox, setLightbox] = useState(null);
  const list = images.length ? images : [""];

  return (
    <div>
      <button type="button" onClick={() => setLightbox(active)} className="group relative block aspect-[4/5] w-full overflow-hidden bg-beige-soft sm:aspect-square" aria-label="View full size">
        <img key={list[active]} src={list[active]} alt={name} className="animate-fade-in zoom-img h-full w-full object-cover" />
        <span className="absolute bottom-4 right-4 flex items-center gap-2 bg-white/90 px-3 py-2 text-[0.65rem] uppercase tracking-[0.16em] text-ink opacity-0 transition group-hover:opacity-100">
          <Expand size={14} /> Enlarge
        </span>
      </button>
      {list.length > 1 && (
        <div className="mt-3 grid grid-cols-5 gap-3">
          {list.map((src, i) => (
            <button
              key={src + i}
              type="button"
              onClick={() => setActive(i)}
              className={`aspect-square overflow-hidden border-2 transition ${i === active ? "border-ink" : "border-transparent opacity-70 hover:opacity-100"}`}
              aria-label={`Photo ${i + 1}`}
            >
              <img src={src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <Lightbox items={list.map((src) => ({ src, title: name }))} index={lightbox} onClose={() => setLightbox(null)} onIndex={setLightbox} />
    </div>
  );
}
