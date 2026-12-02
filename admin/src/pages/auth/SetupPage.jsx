import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import AuthShell from "./AuthShell.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { useToast } from "../../components/toast/toastContext.js";

export default function SetupPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ setupKey: "", name: "", email: "", password: "", confirm: "" });

  useEffect(() => {
    api
      .get("/setup/status")
      .then((res) => setStatus(res.data.data))
      .catch((err) => setError(getErrorMessage(err)));
  }, []);

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirm) {
      setError("Passwords do not match");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/setup", {
        setupKey: form.setupKey,
        name: form.name,
        email: form.email,
        password: form.password,
      });
      toast.success("Super Admin created. Please sign in.");
      navigate("/login", { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, "Setup failed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (!status && !error) return <Spinner />;

  if (status && !status.needsSetup) {
    return (
      <AuthShell title="Setup is complete" subtitle="A Super Admin already exists.">
        <Link to="/login" className="font-medium text-blue-600 hover:underline">
          Go to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="First-time setup" subtitle="Create the Super Admin account. This can only be done once.">
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBanner message={error} />
        {status && !status.setupKeyConfigured && (
          <ErrorBanner message="ERP_SETUP_KEY is missing on the server. Add it to backend/.env and restart the backend." />
        )}
        <Field label="Setup key" required hint="The ERP_SETUP_KEY value from backend/.env">
          <Input type="password" required value={form.setupKey} onChange={update("setupKey")} autoComplete="off" />
        </Field>
        <Field label="Full name" required>
          <Input required value={form.name} onChange={update("name")} />
        </Field>
        <Field label="Email" required hint="If this email already has a website account, enter that account's password below.">
          <Input type="email" required value={form.email} onChange={update("email")} autoComplete="username" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" required hint="8+ characters, letters and numbers">
            <Input type="password" required value={form.password} onChange={update("password")} autoComplete="new-password" />
          </Field>
          <Field label="Confirm password" required>
            <Input type="password" required value={form.confirm} onChange={update("confirm")} autoComplete="new-password" />
          </Field>
        </div>
        <Button type="submit" loading={submitting} icon={ShieldCheck} className="w-full">
          Create Super Admin
        </Button>
      </form>
    </AuthShell>
  );
}
