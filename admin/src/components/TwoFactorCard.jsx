import { useState } from "react";
import { Copy, KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import api, { getErrorMessage, tokenStore } from "../api/client.js";
import { useAuth } from "../auth/useAuth.js";
import { useToast } from "./toast/toastContext.js";
import { Card, CardHeader } from "./ui/Card.jsx";
import Button from "./ui/Button.jsx";
import Modal from "./ui/Modal.jsx";
import { Field, Input } from "./ui/Field.jsx";
import { Badge } from "./ui/Feedback.jsx";

/** Profile → Security: turn the authenticator-app login on/off and manage recovery codes. */
export default function TwoFactorCard() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [setup, setSetup] = useState(null); // { qr, secret }
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState(null);
  const [dialog, setDialog] = useState(null); // disable | regenerate
  const [form, setForm] = useState({ password: "", code: "" });
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setBusy(true);
    try {
      return await fn();
    } catch (err) {
      toast.error(getErrorMessage(err));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const start = () => run(async () => {
    const res = await api.post("/auth/2fa/setup");
    setSetup(res.data.data);
    setCode("");
  });
  const enable = () => run(async () => {
    const res = await api.post("/auth/2fa/enable", { code });
    tokenStore.set(res.data.data.token);
    setCodes(res.data.data.recoveryCodes);
    setSetup(null);
    toast.success(res.data.message);
    await refreshUser();
  });
  const disable = () => run(async () => {
    const res = await api.post("/auth/2fa/disable", form);
    toast.success(res.data.message);
    setDialog(null);
    await refreshUser();
  });
  const regenerate = () => run(async () => {
    const res = await api.post("/auth/2fa/recovery-codes", { code: form.code });
    setCodes(res.data.data.recoveryCodes);
    setDialog(null);
    await refreshUser();
  });

  return (
    <Card id="security">
      <CardHeader title="Two-factor login" subtitle="After your password, also enter a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, Authy)."
        action={user.twoFactorEnabled ? <Badge tone="green">On</Badge> : <Badge tone={user.twoFactorRequired ? "red" : "slate"}>{user.twoFactorRequired ? "Required" : "Off"}</Badge>} />
      <div className="space-y-4 px-5 py-4 text-sm">
        {!user.twoFactorEnabled && !setup && (
          <>
            {user.twoFactorRequired && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Your administrator requires two-factor login. Set it up to continue.</p>}
            <Button icon={ShieldCheck} loading={busy} onClick={start}>Set up two-factor login</Button>
          </>
        )}
        {setup && (
          <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
            <img src={setup.qr} alt="QR code for the authenticator app" className="h-[220px] w-[220px] rounded-lg border border-slate-200" />
            <div className="space-y-3">
              <p>1. Open the authenticator app and scan this QR code.</p>
              <p className="text-slate-600">Can't scan? Enter this key manually: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{setup.secret}</code></p>
              <p>2. Enter the 6-digit code the app shows:</p>
              <div className="flex gap-2">
                <Input inputMode="numeric" maxLength={6} className="w-32 text-center tracking-widest" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
                <Button loading={busy} disabled={code.length !== 6} onClick={enable}>Turn on</Button>
              </div>
            </div>
          </div>
        )}
        {user.twoFactorEnabled && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-slate-600">{user.recoveryCodesLeft} unused recovery code(s) left.</p>
            <Button variant="secondary" icon={KeyRound} onClick={() => { setForm({ password: "", code: "" }); setDialog("regenerate"); }}>New recovery codes</Button>
            {!user.twoFactorRequired && <Button variant="ghost" icon={ShieldOff} onClick={() => { setForm({ password: "", code: "" }); setDialog("disable"); }}>Turn off</Button>}
          </div>
        )}
      </div>

      <Modal open={Boolean(codes)} onClose={() => setCodes(null)} title="Save your recovery codes"
        footer={<><Button variant="secondary" icon={Copy} onClick={() => { navigator.clipboard?.writeText(codes.join("\n")); toast.success("Copied"); }}>Copy</Button><Button onClick={() => setCodes(null)}>I have saved them</Button></>}>
        {codes && (
          <div className="space-y-3 text-sm">
            <p>If you lose your phone, each code lets you log in once. They are shown <strong>only now</strong>. Print them or keep them somewhere safe (not on the same phone).</p>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 font-mono text-base">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          </div>
        )}
      </Modal>
      <Modal open={dialog === "disable"} onClose={() => setDialog(null)} title="Turn off two-factor login?"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={disable}>Turn off</Button></>}>
        <div className="space-y-3">
          <Field label="Password"><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Current 6-digit code"><Input inputMode="numeric" maxLength={6} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        </div>
      </Modal>
      <Modal open={dialog === "regenerate"} onClose={() => setDialog(null)} title="New recovery codes"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={regenerate}>Create</Button></>}>
        <Field label="Current 6-digit code" hint="Your old recovery codes stop working."><Input inputMode="numeric" maxLength={6} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
      </Modal>
    </Card>
  );
}
