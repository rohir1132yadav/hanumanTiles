import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { LogIn } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import AuthShell from "./AuthShell.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";

export default function LoginPage() {
  const { user, login, loginTwoFactor } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);

  // If nobody has set up the ERP yet, go to the setup screen.
  useEffect(() => {
    api
      .get("/setup/status")
      .then((res) => {
        if (res.data.data.needsSetup) navigate("/setup", { replace: true });
      })
      .catch(() => {
        /* the login form will show the real error */
      })
      .finally(() => setCheckingSetup(false));
  }, [navigate]);

  if (user) return <Navigate to={location.state?.from || "/"} replace />;
  if (checkingSetup) return <Spinner />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (challenge) {
        await loginTwoFactor(challenge, code);
      } else {
        const result = await login(form.email, form.password);
        if (result?.twoFactor) {
          setChallenge(result.challenge);
          return;
        }
      }
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, "Login failed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (challenge) {
    return (
      <AuthShell title="Two-step verification" subtitle="Open your authenticator app and enter the 6-digit code for Hanuman Tiles ERP.">
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorBanner message={error} />
          <Field label="Code" hint="Lost your phone? Enter one of your recovery codes (XXXX-XXXX) instead.">
            <Input autoFocus inputMode="numeric" autoComplete="one-time-code" required maxLength={9} value={code} onChange={(e) => setCode(e.target.value)} className="text-center text-lg tracking-widest" />
          </Field>
          <Button type="submit" loading={submitting} icon={LogIn} className="w-full">Verify</Button>
          <button type="button" className="w-full text-center text-xs text-slate-500 hover:underline" onClick={() => { setChallenge(null); setCode(""); setError(""); }}>Back to password</button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Sign in" subtitle="Use your staff account to open the ERP.">
      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorBanner message={error} />
        <Field label="Email">
          <Input
            type="email"
            autoComplete="username"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </Field>
        <Button type="submit" loading={submitting} icon={LogIn} className="w-full">
          Sign in
        </Button>
        <p className="text-center text-xs text-slate-500">
          Forgot your password? Ask the Super Admin to reset it from User Management.
        </p>
      </form>
    </AuthShell>
  );
}
