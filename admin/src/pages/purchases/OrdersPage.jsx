import { useNavigate } from "react-router-dom";
import { Plus, ShoppingCart } from "lucide-react";
import { useAuth } from "../../auth/useAuth.js";
import Button from "../../components/ui/Button.jsx";
import { Badge } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";

export default function OrdersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Purchase orders"
      subtitle="Orders placed with suppliers, and how much has arrived"
      actions={can("purchases.create") && <Button icon={Plus} onClick={() => navigate("/purchases/orders/new")}>New purchase order</Button>}
      endpoint="/purchases/orders"
      statuses={[
        ["pending_approval", "Waiting approval"], ["approved,partially_received", "Open (pending delivery)"], ["approved", "Approved, nothing received"],
        ["partially_received", "Partly received"], ["received", "Fully received"], ["closed", "Closed"], ["rejected", "Rejected"], ["cancelled", "Cancelled"],
      ]}
      icon={ShoppingCart}
      emptyTitle="No purchase orders"
      rowLink={(o) => `/purchases/orders/${o._id}`}
      columns={[
        { header: "Order", render: (o) => <><p className="font-medium text-slate-900">{o.number}</p><p className="text-xs text-slate-500">{formatDate(o.orderDate)} · {o.lineCount} line(s)</p></> },
        { header: "Supplier", render: (o) => <span className="text-slate-700">{o.supplierName}</span> },
        { header: "Deliver to", render: (o) => <span className="text-slate-600">{o.warehouse?.code}</span> },
        {
          header: "Expected",
          render: (o) => <span className={o.overdue ? "font-semibold text-rose-600" : "text-slate-600"}>{o.expectedDate ? formatDate(o.expectedDate) : "-"}{o.overdue ? " (late)" : ""}</span>,
        },
        {
          header: "Received",
          render: (o) => (
            <div className="w-24">
              <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${o.receivedPercent}%` }} /></div>
              <span className="text-xs text-slate-500">{o.receivedPercent}%</span>
            </div>
          ),
        },
        { header: "Total", align: "right", render: (o) => formatCurrency(o.totals?.grandTotal) },
        { header: "Status", render: (o) => <span className="inline-flex gap-1"><StatusPill status={o.status} />{o.overdue && <Badge tone="red">Late</Badge>}</span> },
      ]}
    />
  );
}
