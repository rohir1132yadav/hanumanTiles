import { useNavigate } from "react-router-dom";
import { Plus, Truck } from "lucide-react";
import { useAuth } from "../../auth/useAuth.js";
import Button from "../../components/ui/Button.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency } from "../../utils/format.js";

export default function SuppliersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();

  return (
    <DocList
      title="Suppliers"
      subtitle="Manufacturers, distributors and dealers you buy from, with what you owe each one"
      actions={can("suppliers.create") && <Button icon={Plus} onClick={() => navigate("/suppliers/new")}>Add supplier</Button>}
      endpoint="/suppliers"
      searchPlaceholder="Name, code, phone, GSTIN or city"
      showDates={false}
      statuses={[["active", "Active"], ["inactive", "Inactive"]]}
      icon={Truck}
      emptyTitle="No suppliers yet"
      emptyMessage="Add the suppliers you buy tiles, marble and sanitary ware from."
      rowLink={(s) => `/suppliers/${s._id}`}
      columns={[
        { header: "Supplier", render: (s) => <><p className="font-medium text-slate-900">{s.name}</p><p className="text-xs text-slate-500">{s.code}{s.contactPerson ? ` · ${s.contactPerson}` : ""}{s.phone ? ` · ${s.phone}` : ""}</p></> },
        { header: "Location / GSTIN", render: (s) => <><p className="text-slate-700">{[s.address?.city, s.address?.state].filter(Boolean).join(", ") || "-"}</p><p className="text-xs text-slate-500">{s.gstin || "No GSTIN"}</p></> },
        { header: "Terms", render: (s) => <span className="text-slate-600">{s.paymentTermsDays} days</span> },
        { header: "We owe", align: "right", render: (s) => <span className="font-medium">{formatCurrency(s.balance)}</span> },
        { header: "Overdue", align: "right", render: (s) => (s.overdue > 0 ? <span className="font-semibold text-rose-600">{formatCurrency(s.overdue)}</span> : <span className="text-slate-400">-</span>) },
        { header: "Status", render: (s) => <StatusPill status={s.status} /> },
      ]}
    />
  );
}
