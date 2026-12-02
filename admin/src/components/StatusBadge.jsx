import { Badge } from "./ui/Feedback.jsx";

const PRODUCT = {
  draft: ["slate", "Draft"],
  pending_approval: ["amber", "Pending approval"],
  changes_requested: ["violet", "Changes requested"],
  active: ["green", "Active"],
  inactive: ["slate", "Inactive"],
  rejected: ["red", "Rejected"],
  archived: ["slate", "Deleted"],
};

const PENDING = {
  create: null, // already shown by the status
  update: ["amber", "Edit pending"],
  delete: ["red", "Deletion pending"],
};

const APPROVAL = {
  pending: ["amber", "Pending"],
  approved: ["green", "Approved"],
  rejected: ["red", "Rejected"],
  changes_requested: ["violet", "Changes requested"],
  cancelled: ["slate", "Cancelled"],
};

export function ProductStatusBadge({ status, pendingAction }) {
  const [tone, label] = PRODUCT[status] || ["slate", status];
  const pending = PENDING[pendingAction];
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={tone}>{label}</Badge>
      {pending && <Badge tone={pending[0]}>{pending[1]}</Badge>}
    </span>
  );
}

export function ApprovalStatusBadge({ status }) {
  const [tone, label] = APPROVAL[status] || ["slate", status];
  return <Badge tone={tone}>{label}</Badge>;
}

export const PRODUCT_STATUS_LABELS = Object.fromEntries(Object.entries(PRODUCT).map(([k, [, label]]) => [k, label]));
