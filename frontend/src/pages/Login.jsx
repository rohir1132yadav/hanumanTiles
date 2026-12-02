import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import API from "../services/api";

const resetInitialState = {
  email: "",
  otp: "",
  newPassword: "",
  confirmPassword: "",
};

export default function Login() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetStep, setResetStep] = useState("email");
  const [resetForm, setResetForm] = useState(resetInitialState);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();

    try {
      const res = await API.post("/user/login", form);

      localStorage.setItem("token", res.data.token);
      localStorage.setItem("role", res.data.role);

      if (res.data.role === "admin") {
        navigate("/inventory");
      } else {
        navigate("/");
      }
    } catch (error) {
      alert(error?.response?.data?.message || "Login failed");
    }
  };

  const updateResetForm = (field, value) => {
    setResetForm((prev) => ({ ...prev, [field]: value }));
  };

  const requestOtp = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMessage("");

    try {
      const res = await API.post("/user/forgot-password", {
        email: resetForm.email,
      });
      setResetMessage(res?.data?.message || "OTP sent to your email.");
      setResetStep("otp");
    } catch (error) {
      setResetMessage(error?.response?.data?.message || "Failed to send OTP");
    } finally {
      setResetLoading(false);
    }
  };

  const verifyOtp = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMessage("");

    try {
      const res = await API.post("/user/verify-forgot-password-otp", {
        email: resetForm.email,
        otp: resetForm.otp,
      });
      setResetMessage(res?.data?.message || "OTP verified.");
      setResetStep("password");
    } catch (error) {
      setResetMessage(error?.response?.data?.message || "Invalid OTP");
    } finally {
      setResetLoading(false);
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMessage("");

    try {
      const res = await API.post("/user/reset-password", {
        email: resetForm.email,
        newPassword: resetForm.newPassword,
        confirmPassword: resetForm.confirmPassword,
      });
      setResetMessage(res?.data?.message || "Password updated successfully.");
      setResetStep("email");
      setResetForm(resetInitialState);
      setShowForgotPassword(false);
      alert("Password updated successfully. Please login with your new password.");
    } catch (error) {
      setResetMessage(error?.response?.data?.message || "Failed to reset password");
    } finally {
      setResetLoading(false);
    }
  };

  const closeResetPanel = () => {
    setShowForgotPassword(false);
    setResetStep("email");
    setResetForm(resetInitialState);
    setResetMessage("");
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <form
          onSubmit={handleLogin}
          className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 space-y-5"
        >
          <h1 className="text-2xl font-bold text-slate-900 text-center">Login</h1>

          <input
            type="email"
            placeholder="Email"
            value={form.email}
            className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:ring-2 focus:ring-emerald-500"
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />

          <input
            type="password"
            placeholder="Password"
            value={form.password}
            className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:ring-2 focus:ring-emerald-500"
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />

          <button
            type="button"
            onClick={() => setShowForgotPassword(true)}
            className="text-sm text-emerald-700 font-semibold hover:underline"
          >
            Forgot password?
          </button>

          <button
            type="submit"
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg py-3 transition"
          >
            Login
          </button>

          <p className="text-sm text-slate-600 text-center">
            Don&apos;t have an account?{" "}
            <Link to="/register" className="text-emerald-700 font-semibold hover:underline">
              Register
            </Link>
          </p>
        </form>

        {showForgotPassword && (
          <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Reset Password</h2>
                <p className="text-sm text-slate-600 mt-1">
                  {resetStep === "email" && "Enter your account email to receive an OTP."}
                  {resetStep === "otp" && "Enter the OTP sent to your email."}
                  {resetStep === "password" && "Create your new password."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeResetPanel}
                className="text-slate-500 hover:text-slate-900 text-sm font-semibold"
              >
                Close
              </button>
            </div>

            {resetMessage && (
              <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
                {resetMessage}
              </p>
            )}

            {resetStep === "email" && (
              <form onSubmit={requestOtp} className="space-y-3">
                <input
                  type="email"
                  required
                  placeholder="Email"
                  value={resetForm.email}
                  onChange={(e) => updateResetForm("email", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg py-3 transition disabled:opacity-60"
                >
                  {resetLoading ? "Sending..." : "Send OTP"}
                </button>
              </form>
            )}

            {resetStep === "otp" && (
              <form onSubmit={verifyOtp} className="space-y-3">
                <input
                  type="text"
                  required
                  placeholder="OTP"
                  value={resetForm.otp}
                  onChange={(e) => updateResetForm("otp", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg py-3 transition disabled:opacity-60"
                >
                  {resetLoading ? "Verifying..." : "Verify OTP"}
                </button>
              </form>
            )}

            {resetStep === "password" && (
              <form onSubmit={resetPassword} className="space-y-3">
                <input
                  type="password"
                  required
                  minLength="6"
                  placeholder="New password"
                  value={resetForm.newPassword}
                  onChange={(e) => updateResetForm("newPassword", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <input
                  type="password"
                  required
                  minLength="6"
                  placeholder="Confirm password"
                  value={resetForm.confirmPassword}
                  onChange={(e) => updateResetForm("confirmPassword", e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg py-3 transition disabled:opacity-60"
                >
                  {resetLoading ? "Updating..." : "Update Password"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
