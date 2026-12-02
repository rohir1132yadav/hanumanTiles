import { useMemo, useState } from "react";
import { Calculator } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { openWhatsApp } from "../../utils/whatsapp";

const SQFT_PER_SQM = 10.7639;
const COMMON_SIZES = ["300x300", "300x450", "300x600", "400x400", "600x600", "600x1200", "800x800", "800x1600", "1200x1200"];

/** "600 x 1200 mm" → "600x1200" (or "" if it is not a tile size). */
function parseTileSize(text) {
  const m = String(text || "").match(/(\d{2,4})\s*[x×*]\s*(\d{2,4})/i);
  return m ? `${m[1]}x${m[2]}` : "";
}

/** Works out how many tiles / boxes a floor or wall needs. */
export default function TileCalculator({ defaultSize = "", productName = "", compact = false }) {
  const [unit, setUnit] = useState("ft");
  const [length, setLength] = useState("");
  const [width, setWidth] = useState("");
  const [size, setSize] = useState(parseTileSize(defaultSize) || "600x600");
  const [perBox, setPerBox] = useState("");
  const [wastage, setWastage] = useState(10);

  const result = useMemo(() => {
    const L = parseFloat(length);
    const W = parseFloat(width);
    const [a, b] = size.split("x").map(Number);
    if (!(L > 0 && W > 0 && a > 0 && b > 0)) return null;
    const areaSqm = unit === "ft" ? (L * W) / SQFT_PER_SQM : L * W;
    const tileSqm = (a / 1000) * (b / 1000);
    const tiles = Math.ceil((areaSqm / tileSqm) * (1 + (Number(wastage) || 0) / 100));
    const box = parseInt(perBox, 10);
    return {
      sqft: areaSqm * SQFT_PER_SQM,
      sqm: areaSqm,
      tiles,
      boxes: box > 0 ? Math.ceil(tiles / box) : null,
    };
  }, [length, width, size, perBox, wastage, unit]);

  const share = () => {
    if (!result) return;
    openWhatsApp(
      [
        "Hello Hanuman Tiles, I used the tile calculator:",
        productName && `Product: ${productName}`,
        `Area: ${length} x ${width} ${unit === "ft" ? "ft" : "m"} (${result.sqft.toFixed(0)} sq.ft)`,
        `Tile size: ${size} mm, wastage ${wastage}%`,
        `Tiles needed: about ${result.tiles}${result.boxes ? ` (${result.boxes} boxes)` : ""}`,
        "Please confirm quantity and price.",
      ]
        .filter(Boolean)
        .join("\n")
    );
  };

  return (
    <div className={`border border-line bg-white ${compact ? "p-5 sm:p-6" : "p-6 sm:p-10"}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center bg-beige text-ink">
          <Calculator size={18} />
        </span>
        <div>
          <h3 className="font-display text-xl">Tile Area Calculator</h3>
          <p className="text-xs text-muted">An estimate — we confirm exact quantity before billing.</p>
        </div>
      </div>

      <div className="mt-6 inline-flex border border-line text-xs uppercase tracking-[0.14em]">
        {[
          ["ft", "Feet"],
          ["m", "Metres"],
        ].map(([v, label]) => (
          <button key={v} type="button" onClick={() => setUnit(v)} className={`px-4 py-2 transition ${unit === v ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className={`mt-5 grid gap-4 ${compact ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-5"}`}>
        <label>
          <span className="field-label">Length ({unit})</span>
          <input type="number" min="0" step="0.1" inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} className="field" placeholder="12" />
        </label>
        <label>
          <span className="field-label">Width ({unit})</span>
          <input type="number" min="0" step="0.1" inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} className="field" placeholder="10" />
        </label>
        <label>
          <span className="field-label">Tile size (mm)</span>
          <select value={size} onChange={(e) => setSize(e.target.value)} className="field">
            {[...new Set([size, ...COMMON_SIZES])].map((s) => (
              <option key={s} value={s}>
                {s.replace("x", " × ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Tiles per box</span>
          <input type="number" min="1" inputMode="numeric" value={perBox} onChange={(e) => setPerBox(e.target.value)} className="field" placeholder="Optional" />
        </label>
        <label className={compact ? "col-span-2" : ""}>
          <span className="field-label">Wastage %</span>
          <input type="number" min="0" max="30" inputMode="numeric" value={wastage} onChange={(e) => setWastage(e.target.value)} className="field" />
        </label>
      </div>

      <div className="mt-6 grid grid-cols-3 border-t border-line pt-6 text-center">
        <div>
          <p className="font-display text-2xl text-ink sm:text-3xl">{result ? result.sqft.toFixed(0) : "—"}</p>
          <p className="mt-1 text-[0.65rem] uppercase tracking-[0.16em] text-muted">Sq. ft{result ? ` · ${result.sqm.toFixed(1)} m²` : ""}</p>
        </div>
        <div className="border-x border-line">
          <p className="font-display text-2xl text-ink sm:text-3xl">{result ? result.tiles : "—"}</p>
          <p className="mt-1 text-[0.65rem] uppercase tracking-[0.16em] text-muted">Tiles</p>
        </div>
        <div>
          <p className="font-display text-2xl text-accent sm:text-3xl">{result?.boxes ?? "—"}</p>
          <p className="mt-1 text-[0.65rem] uppercase tracking-[0.16em] text-muted">Boxes</p>
        </div>
      </div>

      <button type="button" onClick={share} disabled={!result} className="btn btn-whatsapp mt-6 w-full">
        <FaWhatsapp size={17} /> Send this estimate on WhatsApp
      </button>
    </div>
  );
}
