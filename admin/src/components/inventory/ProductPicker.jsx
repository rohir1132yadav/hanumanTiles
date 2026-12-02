import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import api from "../../api/client.js";
import { useDebounced } from "../../utils/hooks.js";

// Type to search products; shows matches in a dropdown.
// value: { _id, name, sku, units } or null
export default function ProductPicker({ value, onChange, placeholder = "Search product name or SKU", disabled }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const search = useDebounced(text, 250);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    api
      .get("/products", { params: { search, status: "active", limit: 12 } })
      .then((res) => !cancelled && setResults(res.data.data.items))
      .catch(() => !cancelled && setResults([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [search, open]);

  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  if (value) {
    return (
      <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm">
        <span className="min-w-0 truncate">
          <span className="font-medium text-slate-900">{value.name}</span> <span className="text-slate-500">{value.sku}</span>
        </span>
        {!disabled && (
          <button type="button" onClick={() => onChange(null)} className="text-slate-400 hover:text-slate-700" aria-label="Change product">
            <X size={16} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={box}>
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {loading && <li className="px-3 py-2 text-sm text-slate-500">Searching...</li>}
          {!loading && results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No active products found</li>}
          {results.map((p) => (
            <li key={p._id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                onClick={() => {
                  onChange({ _id: p._id, name: p.name, sku: p.sku, size: p.size, priceUnit: p.priceUnit });
                  setText("");
                  setOpen(false);
                }}
              >
                <span className="min-w-0 truncate font-medium text-slate-900">{p.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{p.sku}{p.size ? ` · ${p.size}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
