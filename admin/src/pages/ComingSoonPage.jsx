import { Card } from "../components/ui/Card.jsx";
import { EmptyState } from "../components/ui/Feedback.jsx";

export default function ComingSoonPage({ item }) {
  return (
    <Card>
      <EmptyState
        icon={item.icon}
        title={`${item.label} is coming in Phase ${item.phase}`}
        message="The menu entry and permissions are already in place. The screens and database logic for this module are built in a later phase."
      />
    </Card>
  );
}
