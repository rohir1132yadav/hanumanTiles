import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, PackageCheck } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { formatQty, lotLabel } from "../../utils/lots.js";

export function ReceiptsPage() {
  return (
    <DocList
      title="Goods receipts (GRN)"
      subtitle="Every delivery received from suppliers. Receive goods from a purchase order."
      endpoint="/purchases/receipts"
      icon={PackageCheck}
      emptyTitle="No goods received yet"
      rowLink={(g) => `/purchases/receipts/${g._id}`}
      columns={[
        { header: "Receipt", render: (g) => <><p className="font-medium text-slate-900">{g.number}</p><p className="text-xs text-slate-500">{formatDate(g.receivedAt)} · {g.createdByName}</p></> },
        { header: "Order", render: (g) => <span className="text-slate-700">{g.poNumber}</span> },
        { header: "Supplier", render: (g) => <span className="text-slate-700">{g.supplier?.name}</span> },
        { header: "Warehouse", render: (g) => <span className="text-slate-600">{g.warehouse?.code}</span> },
        { header: "Accepted", align: "right", render: (g) => g.accepted },
        { header: "Rejected", align: "right", render: (g) => (g.rejected ? <span className="text-rose-600">{g.rejected}</span> : "-") },
        { header: "Stock value", align: "right", render: (g) => formatCurrency(g.totalValue) },
      ]}
    />
  );
}

export function ReceiptDetailPage() {
  const { id } = useParams();
  const [g, setG] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/purchases/receipts/${id}`).then((res) => setG(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);

  if (error) return <ErrorBanner message={error} />;
  if (!g) return <Spinner />;

  return (
    <div>
      <Link to={`/purchases/orders/${g.purchaseOrder}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> {g.poNumber}</Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{g.number}</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">
        {g.supplier?.name} → {g.warehouse?.name} · {formatDate(g.receivedAt)} · by {g.createdByName}
        {g.supplierInvoiceNumber ? ` · invoice ${g.supplierInvoiceNumber}` : ""}{g.challanNumber ? ` · challan ${g.challanNumber}` : ""}{g.vehicleNumber ? ` · ${g.vehicleNumber}` : ""}
        {g.inspectedBy ? ` · checked by ${g.inspectedBy}` : ""}
      </p>
      <Card>
        <CardHeader title="Items" subtitle={`Landing charges ${formatCurrency(g.chargesTotal)} spread into the stock cost`} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Product</th><th className="px-5 py-2 font-medium">Batch / shade / rack</th>
                <th className="px-5 py-2 text-right font-medium">Received</th><th className="px-5 py-2 text-right font-medium">Accepted</th>
                <th className="px-5 py-2 text-right font-medium">Rejected</th><th className="px-5 py-2 text-right font-medium">Price</th><th className="px-5 py-2 text-right font-medium">Landed cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {g.lines.map((l) => (
                <tr key={l._id}>
                  <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}</p></td>
                  <td className="px-5 py-2.5 text-slate-600">{lotLabel(l.lotInfo)}</td>
                  <td className="tabular px-5 py-2.5 text-right">{formatQty(l.receivedQty, l.unit)}</td>
                  <td className="tabular px-5 py-2.5 text-right font-medium text-emerald-700">{l.acceptedQty}</td>
                  <td className="tabular px-5 py-2.5 text-right text-rose-600">{l.rejectedQty ? <>{l.rejectedQty}<span className="block text-xs">{l.rejectionReason}</span></> : "-"}</td>
                  <td className="tabular px-5 py-2.5 text-right">{formatCurrency(l.unitPrice)}</td>
                  <td className="tabular px-5 py-2.5 text-right font-medium">{formatCurrency(l.landedUnitCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {g.notes && <p className="mt-4 text-sm text-slate-700">{g.notes}</p>}
    </div>
  );
}
