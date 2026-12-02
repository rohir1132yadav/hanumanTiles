import { Navigate, useLocation } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "./useAuth.js";
import { Spinner, EmptyState } from "../components/ui/Feedback.jsx";
import { Card } from "../components/ui/Card.jsx";

// Only logged-in staff can see the ERP pages.
export function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner label="Checking your session..." />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

// Shows "no access" instead of the page if the permission is missing.
export function RequirePermission({ permission, children }) {
  const { can } = useAuth();
  const permissions = [permission].flat();

  if (!can(...permissions)) {
    return (
      <Card>
        <EmptyState
          icon={ShieldAlert}
          title="You don't have access to this page"
          message="Ask the Super Admin to add this permission to your role."
        />
      </Card>
    );
  }
  return children;
}
