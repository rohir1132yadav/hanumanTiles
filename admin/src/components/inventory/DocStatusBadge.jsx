import { Badge } from "../ui/Feedback.jsx";
import { DOC_STATUS } from "../../utils/lots.js";

// Status badge for adjustments, transfers, counts, branches and warehouses
export default function DocStatusBadge({ status }) {
  const [tone, label] = DOC_STATUS[status] || ["slate", status?.replaceAll("_", " ")];
  return <Badge tone={tone}>{label}</Badge>;
}
