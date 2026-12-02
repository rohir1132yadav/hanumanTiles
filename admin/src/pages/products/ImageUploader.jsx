import { useRef, useState } from "react";
import { ImagePlus, Star, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import Button from "../../components/ui/Button.jsx";

// Uploads product photos one at a time and lets the user pick the main photo.
export default function ImageUploader({ images, onChange }) {
  const toast = useToast();
  const input = useRef(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    let next = [...images];
    for (const file of files) {
      try {
        const data = new FormData();
        data.append("image", file);
        const res = await api.post("/uploads/product-image", data);
        next = [...next, { url: res.data.data.url, isPrimary: next.length === 0 }];
      } catch (err) {
        toast.error(`${file.name}: ${getErrorMessage(err, "upload failed")}`);
      }
    }
    onChange(next);
    setUploading(false);
    if (input.current) input.current.value = "";
  };

  const makePrimary = (index) => onChange(images.map((img, i) => ({ ...img, isPrimary: i === index })));
  const remove = (index) => {
    const next = images.filter((_, i) => i !== index);
    if (next.length && !next.some((i) => i.isPrimary)) next[0].isPrimary = true;
    onChange(next);
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {images.map((img, index) => (
          <div key={img.url} className={`group relative overflow-hidden rounded-lg border-2 ${img.isPrimary ? "border-blue-500" : "border-slate-200"}`}>
            <img src={img.url} alt="" className="aspect-square w-full object-cover" />
            {img.isPrimary && <span className="absolute left-1 top-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">Main</span>}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-slate-900/60 p-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
              <button type="button" onClick={() => makePrimary(index)} className="rounded p-1 text-white hover:bg-white/20" title="Make main photo" aria-label="Make main photo">
                <Star size={14} />
              </button>
              <button type="button" onClick={() => remove(index)} className="rounded p-1 text-white hover:bg-white/20" title="Remove" aria-label="Remove photo">
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={uploading}
          className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-sm text-slate-500 hover:border-blue-400 hover:text-blue-600 disabled:opacity-60"
        >
          <ImagePlus size={22} />
          {uploading ? "Uploading..." : "Add photos"}
        </button>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => upload([...e.target.files])} />
      <p className="mt-2 text-xs text-slate-500">JPG, PNG, WEBP or GIF, max 2 MB each. Click ★ to choose the main photo.</p>
      {images.length > 0 && (
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => onChange([])}>Remove all</Button>
      )}
    </div>
  );
}
