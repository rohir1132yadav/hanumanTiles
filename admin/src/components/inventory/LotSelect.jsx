import { useEffect, useState } from "react";
import api from "../../api/client.js";
import { formatQty, lotLabel } from "../../utils/lots.js";
import { Select } from "../ui/Field.jsx";

/**
 * Choose WHICH lot (batch / shade / location) of a product in a warehouse.
 * Shades are never mixed automatically: the user always picks one lot.
 *
 * condition: "good" | "damaged" | undefined (any)
 * onChange(lotId, lot)
 */
export default function LotSelect({ productId, warehouseId, condition, value, onChange, disabled }) {
  const [lots, setLots] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!productId || !warehouseId) return undefined;
    let cancelled = false;
    setLoading(true);
    api
      .get("/inventory/lots", { params: { product: productId, warehouse: warehouseId, condition, limit: 100 } })
      .then((res) => !cancelled && setLots(res.data.data.items))
      .catch(() => !cancelled && setLots([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [productId, warehouseId, condition]);

  if (!productId || !warehouseId) return <Select disabled><option>Choose product & warehouse first</option></Select>;

  return (
    <Select
      value={value || ""}
      disabled={disabled || loading}
      onChange={(e) => onChange(e.target.value, lots.find((l) => l._id === e.target.value) || null)}
    >
      <option value="">{loading ? "Loading..." : lots.length ? "Choose batch / shade" : "No stock of this product here"}</option>
      {lots.map((lot) => (
        <option key={lot._id} value={lot._id}>
          {lotLabel(lot)} — {formatQty(lot.available, lot.unit)} available
          {lot.reserved > 0 ? ` (${formatQty(lot.reserved, lot.unit)} reserved)` : ""}
        </option>
      ))}
    </Select>
  );
}
