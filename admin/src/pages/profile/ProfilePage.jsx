import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LogOut } from "lucide-react";
import api, { getErrorMessage, tokenStore } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner } from "../../components/ui/Feedback.jsx";
import { formatDateTime } from "../../utils/format.js";
import TwoFactorCard from "../../components/TwoFactorCard.jsx";

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [endingSessions, setEndingSessions] = useState(false);

  const changePassword = async (e) => {
    e.preventDefault();
    setError("");
    if (form.newPassword !== form.confirm) {
      setError("New passwords do not match");
      return;
    }
    setSaving(true);
    try {
      const res = await api.post("/auth/change-password", {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      tokenStore.set(res.data.data.token);
      setForm({ currentPassword: "", newPassword: "", confirm: "" });
      toast.success("Password changed. Other devices were signed out.");
    } catch (err) {
      setError(getErrorMessage(err, "Could not change password"));
    } finally {
      setSaving(false);
    }
  };

  const logoutEverywhere = async () => {
    setEndingSessions(true);
    try {
      await api.post("/auth/logout-all");
      tokenStore.clear();
      setUser(null);
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
      setEndingSessions(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="My profile" subtitle="Your account details and security" />

      <div className="space-y-6">
        <Card className="p-5">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Name</dt><dd className="font-medium text-slate-900">{user.name}</dd></div>
            <div><dt className="text-slate-500">Email</dt><dd className="font-medium text-slate-900">{user.email}</dd></div>
            <div><dt className="text-slate-500">Role</dt><dd><Badge tone={user.isSuperAdmin ? "violet" : "blue"}>{user.role?.name || "No role"}</Badge></dd></div>
            <div><dt className="text-slate-500">Last login</dt><dd className="font-medium text-slate-900">{formatDateTime(user.lastLogin)}</dd></div>
            <div className="sm:col-span-2"><dt className="text-slate-500">Permissions</dt><dd className="font-medium text-slate-900">{user.isSuperAdmin ? "Everything (Super Admin)" : `${user.permissions.length} permission(s)`}</dd></div>
          </dl>
        </Card>

        <TwoFactorCard />

        <Card>
          <CardHeader title="Change password" />
          <form onSubmit={changePassword} className="space-y-4 p-5">
            <ErrorBanner message={error} />
            <Field label="Current password" required>
              <Input type="password" required autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New password" required hint="8+ characters with letters and numbers">
                <Input type="password" required autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
              </Field>
              <Field label="Confirm new password" required>
                <Input type="password" required autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
              </Field>
            </div>
            <Button type="submit" icon={KeyRound} loading={saving}>Change password</Button>
          </form>
        </Card>

        <Card>
          <CardHeader title="Sessions" subtitle="Sign out on every computer and phone where you are logged in, including this one." />
          <div className="p-5">
            <Button variant="danger" icon={LogOut} loading={endingSessions} onClick={logoutEverywhere}>Log out of all devices</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
