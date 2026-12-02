import { Badge } from "../ui/Feedback.jsx";
import { PURCHASE_STATUS } from "../../utils/purchases.js";

export default function StatusPill({ status, map = PURCHASE_STATUS }) {
  const [tone, label] = map[status] || ["slate", String(status || "").replaceAll("_", " ")];
  return <Badge tone={tone}>{label}</Badge>;
}
