import { useState } from "react";
import Modal from "../ui/Modal.jsx";
import Button from "../ui/Button.jsx";
import { Field, Input, Select } from "../ui/Field.jsx";
import { tileBoxes } from "../../utils/sales.js";

const SQFT_PER_SQM = 10.7639;

/**
 * Room size -> boxes needed (with wastage). Calls onUse(boxes).
 * tile: { sqftPerBox, piecesPerBox, size }
 */
export default function TileCalculator({ open, onClose, tile, productName, onUse }) {
  const [mode, setMode] = useState("room"); // "room" = length × width, "area" = known area
  const [unit, setUnit] = useState("ft");
  const [dims, setDims] = useState({ length: "", width: "", area: "", wastage: "10" });

  const factor = unit === "m" ? SQFT_PER_SQM : 1; // to sq ft
  const areaSqft =
    mode === "room"
      ? (Number(dims.length) || 0) * (Number(dims.width) || 0) * factor
      : (Number(dims.area) || 0) * factor;
  const result = tileBoxes({ areaSqft, wastagePercent: dims.wastage, sqftPerBox: tile?.sqftPerBox, piecesPerBox: tile?.piecesPerBox });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Tile calculator${productName ? ` · ${productName}` : ""}`}
      footer={<><Button variant="secondary" onClick={onClose}>Close</Button><Button disabled={!result} onClick={() => { onUse(result.boxes); onClose(); }}>Use {result?.boxes || 0} boxes</Button></>}
    >
      {!tile?.sqftPerBox ? (
        <p className="text-sm text-amber-700">This product has no “sq ft per box”. Add the tile size and tiles per box to the product to use the calculator.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">One box covers <strong>{tile.sqftPerBox} sq ft</strong>{tile.piecesPerBox ? ` (${tile.piecesPerBox} tiles of ${tile.size || "this size"})` : ""}.</p>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "room"} onChange={() => setMode("room")} className="accent-blue-600" /> Room size</label>
            <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "area"} onChange={() => setMode("area")} className="accent-blue-600" /> Total area</label>
            <Select className="ml-auto h-8 w-28" value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit">
              <option value="ft">Feet</option><option value="m">Metres</option>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {mode === "room" ? (
              <>
                <Field label={`Length (${unit})`}><Input type="number" min="0" step="0.01" value={dims.length} onChange={(e) => setDims({ ...dims, length: e.target.value })} /></Field>
                <Field label={`Width (${unit})`}><Input type="number" min="0" step="0.01" value={dims.width} onChange={(e) => setDims({ ...dims, width: e.target.value })} /></Field>
              </>
            ) : (
              <div className="sm:col-span-2"><Field label={`Area (sq ${unit})`}><Input type="number" min="0" step="0.01" value={dims.area} onChange={(e) => setDims({ ...dims, area: e.target.value })} /></Field></div>
            )}
            <Field label="Wastage %" hint="Cutting & breakage, usually 5-10%"><Input type="number" min="0" max="50" value={dims.wastage} onChange={(e) => setDims({ ...dims, wastage: e.target.value })} /></Field>
          </div>
          {result && (
            <div className="rounded-lg bg-blue-50 p-4 text-sm text-blue-900">
              <p>Area {Math.round(areaSqft * 100) / 100} sq ft + {dims.wastage || 0}% = <strong>{result.needed} sq ft needed</strong></p>
              <p className="mt-1 text-lg font-semibold">{result.boxes} boxes</p>
              <p>Covers {result.covers} sq ft{result.pieces ? ` · ${result.pieces} tiles` : ""}</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
