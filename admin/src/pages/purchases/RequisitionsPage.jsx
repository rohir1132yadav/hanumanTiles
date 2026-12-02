import { useNavigate } from "react-router-dom";
import { ClipboardList, Plus } from "lucide-react";
import { useAuth } from "../../auth/useAuth.js";
import Button from "../../components/ui/Button.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { PRIORITY } from "../../utils/purchases.js";

export default function RequisitionsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Purchase requests"
      subtitle="Staff ask for stock → Purchase Manager reviews → Super Admin approves → quotations → purchase order"
      actions={can("purchases.request", "purchases.create") && <Button icon={Plus} onClick={() => navigate("/purchases/requisitions/new")}>New request</Button>}
      endpoint="/purchases/requisitions"
      statuses={[["pending_approval", "Waiting approval"], ["changes_requested", "Changes requested"], ["approved", "Approved (no order yet)"], ["ordered", "Ordered"], ["rejected", "Rejected"], ["cancelled", "Cancelled"]]}
      icon={ClipboardList}
      emptyTitle="No purchase requests"
      rowLink={(r) => `/purchases/requisitions/${r._id}`}
      columns={[
        { header: "Request", render: (r) => <><p className="font-medium text-slate-900">{r.number}</p><p className="text-xs text-slate-500">{r.createdByName} · {formatDate(r.createdAt)}</p></> },
        { header: "Deliver to", render: (r) => <span className="text-slate-700">{r.warehouse?.name}</span> },
        { header: "Needed by", render: (r) => <span className="text-slate-600">{r.requiredBy ? formatDate(r.requiredBy) : "-"}</span> },
        { header: "Priority", render: (r) => <StatusPill status={r.priority} map={PRIORITY} /> },
        { header: "Est. value", align: "right", render: (r) => formatCurrency(r.estimatedTotal) },
        { header: "Status", render: (r) => <StatusPill status={r.status} /> },
      ]}
    />
  );
}
