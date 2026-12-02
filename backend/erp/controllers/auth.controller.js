import bcryptjs from "bcryptjs";
import crypto from "crypto";
import UserModel from "../../models/user.model.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import jwt from "jsonwebtoken";
import QRCode from "qrcode";
import { signErpToken, signTwoFactorChallenge, canUseErp, toProfile, ERP_JWT_SECRET } from "../middleware/erpAuth.js";
import { live, getSystemSettings, twoFactorRequiredFor } from "../services/settingsService.js";
import { newSecret, verifyTotp, otpauthUrl, encryptSecret, decryptSecret, hashCode, newRecoveryCodes } from "../utils/totp.js";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

// Password rule used across the ERP: minimum length from System Settings (8+), at least one letter and one number.
export function validatePassword(password) {
  const value = String(password || "");
  const min = Math.max(8, live.passwordMinLength || 8);
  if (value.length < min) return `Password must be at least ${min} characters`;
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return "Password must contain at least one letter and one number";
  }
  return null;
}

export async function hashPassword(password) {
  const salt = await bcryptjs.genSalt(10);
  return bcryptjs.hash(password, salt);
}

function normalizeEmail(email) {
  return String(email || "").toLowerCase().trim();
}

// Constant-time comparison so the setup key can't be guessed by timing.
function safeEqual(a, b) {
  const bufferA = Buffer.from(String(a || ""));
  const bufferB = Buffer.from(String(b || ""));
  return bufferA.length === bufferB.length && crypto.timingSafeEqual(bufferA, bufferB);
}

// ── GET /api/erp/setup/status ──
export async function setupStatus(request, response) {
  const superAdminExists = await UserModel.exists({ isSuperAdmin: true, deletedAt: null });
  return ok(response, {
    needsSetup: !superAdminExists,
    setupKeyConfigured: Boolean(process.env.ERP_SETUP_KEY)
  });
}

// ── POST /api/erp/setup ──  (creates the first Super Admin)
export async function runSetup(request, response) {
  const { setupKey, name, email, password } = request.body || {};

  if (!process.env.ERP_SETUP_KEY) {
    throw new HttpError(503, "ERP_SETUP_KEY is not set on the server. Add it to backend/.env first.");
  }

  const superAdminExists = await UserModel.exists({ isSuperAdmin: true, deletedAt: null });
  if (superAdminExists) {
    throw new HttpError(409, "Setup is already complete. Please log in.");
  }

  if (!safeEqual(setupKey, process.env.ERP_SETUP_KEY)) {
    await logAudit(request, {
      action: "setup.failed", module: "auth", status: "failed",
      actorEmail: normalizeEmail(email), description: "Wrong setup key"
    });
    throw new HttpError(403, "Setup key is incorrect");
  }

  const cleanEmail = normalizeEmail(email);
  if (!name || !cleanEmail || !password) {
    throw new HttpError(400, "Provide name, email and password");
  }

  let user = await UserModel.findOne({ email: cleanEmail });

  if (user) {
    // Existing website account: prove ownership with its current password.
    const matches = await bcryptjs.compare(password, user.password);
    if (!matches) {
      throw new HttpError(400, "This email already has an account. Enter that account's current password to upgrade it.");
    }
    user.isSuperAdmin = true;
    user.isStaff = true;
    user.status = "Active";
    user.deletedAt = null;
    await user.save();
  } else {
    const passwordError = validatePassword(password);
    if (passwordError) throw new HttpError(400, passwordError);

    user = await UserModel.create({
      name: String(name).trim(),
      email: cleanEmail,
      password: await hashPassword(password),
      role: "admin",
      isSuperAdmin: true,
      isStaff: true,
      status: "Active",
      verify_email: true
    });
  }

  await logAudit(request, {
    actor: user, action: "setup.complete", module: "auth",
    entityType: "User", entityId: user._id,
    description: `${user.name} became the Super Admin`
  });

  return ok(response, { email: user.email }, "Super Admin created. You can now log in.", 201);
}

// ── POST /api/erp/auth/login ──
export async function login(request, response) {
  const email = normalizeEmail(request.body?.email);
  const password = String(request.body?.password || "");

  if (!email || !password) throw new HttpError(400, "Provide email and password");

  const user = await UserModel.findOne({ email }).populate("erpRole");
  const genericError = "Email or password is incorrect";

  if (!canUseErp(user)) {
    await logAudit(request, {
      action: "auth.login_failed", module: "auth", status: "failed",
      actorEmail: email, description: user ? "Account has no ERP access" : "Unknown email"
    });
    throw new HttpError(401, genericError);
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    const minutes = Math.ceil((user.lockUntil - Date.now()) / 60000);
    throw new HttpError(423, `Too many failed attempts. Try again in ${minutes} minute(s).`);
  }

  const passwordOk = await bcryptjs.compare(password, user.password);

  if (!passwordOk) {
    const failed = (user.failedLoginCount || 0) + 1;
    const update = { failedLoginCount: failed };
    if (failed >= MAX_FAILED_LOGINS) {
      update.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
      update.failedLoginCount = 0;
    }
    await UserModel.updateOne({ _id: user._id }, update);

    await logAudit(request, {
      actor: user, action: "auth.login_failed", module: "auth", status: "failed",
      entityType: "User", entityId: user._id,
      description: update.lockUntil ? `Wrong password - account locked for ${LOCK_MINUTES} minutes` : "Wrong password"
    });

    throw new HttpError(401, update.lockUntil
      ? `Too many failed attempts. Account locked for ${LOCK_MINUTES} minutes.`
      : genericError);
  }

  if (user.status !== "Active") {
    throw new HttpError(403, user.erpApproval ? "Your login is waiting for approval." : "Your account is suspended. Contact the Super Admin.");
  }

  user.failedLoginCount = 0;
  user.lockUntil = null;

  // Phase 10: second step with the authenticator app
  if (user.twoFactor?.enabled) {
    await user.save();
    return ok(response, { twoFactorRequired: true, challenge: signTwoFactorChallenge(user) }, "Enter the 6-digit code from your authenticator app");
  }

  await getSystemSettings();
  user.lastLogin = new Date();
  await user.save();

  await logAudit(request, {
    actor: user, action: "auth.login", module: "auth",
    entityType: "User", entityId: user._id, description: "Logged in to ERP"
  });

  return ok(response, { token: signErpToken(user), user: toProfile(user) }, "Login successful");
}

// ── POST /api/erp/auth/login/2fa { challenge, code } ── code = 6 digits from the app, or a recovery code
export async function loginTwoFactor(request, response) {
  let payload;
  try {
    payload = jwt.verify(String(request.body?.challenge || ""), ERP_JWT_SECRET);
  } catch {
    throw new HttpError(401, "The login took too long. Enter your password again.");
  }
  if (payload.scope !== "2fa") throw new HttpError(401, "Invalid login step");
  const user = await UserModel.findById(payload.sub).populate("erpRole");
  if (!canUseErp(user) || user.status !== "Active" || (user.tokenVersion || 0) !== payload.tv || !user.twoFactor?.enabled) {
    throw new HttpError(401, "Please log in again");
  }
  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new HttpError(423, `Too many wrong codes. Try again in ${Math.ceil((user.lockUntil - Date.now()) / 60000)} minute(s).`);
  }
  const code = String(request.body?.code || "").trim();
  let ok2 = /^\d{6}$/.test(code.replace(/\s/g, "")) && verifyTotp(decryptSecret(user.twoFactor.secret), code);
  let usedRecovery = false;
  if (!ok2 && code.replace(/[\s-]/g, "").length === 8) {
    const hash = hashCode(code);
    if (user.twoFactor.recoveryCodes.includes(hash)) {
      user.twoFactor.recoveryCodes = user.twoFactor.recoveryCodes.filter((h) => h !== hash); // one use only
      ok2 = true;
      usedRecovery = true;
    }
  }
  if (!ok2) {
    user.twoFactor.failedCount = (user.twoFactor.failedCount || 0) + 1;
    const lock = user.twoFactor.failedCount >= MAX_FAILED_LOGINS;
    if (lock) {
      user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
      user.twoFactor.failedCount = 0;
    }
    await user.save();
    await logAudit(request, { actor: user, action: "auth.2fa_failed", module: "auth", status: "failed", entityType: "User", entityId: user._id, description: lock ? `Wrong 2FA code - locked for ${LOCK_MINUTES} minutes` : "Wrong 2FA code" });
    throw new HttpError(401, lock ? `Too many wrong codes. Account locked for ${LOCK_MINUTES} minutes.` : "The code is not correct");
  }
  user.twoFactor.failedCount = 0;
  user.lastLogin = new Date();
  await user.save();
  await getSystemSettings();
  await logAudit(request, { actor: user, action: "auth.login", module: "auth", entityType: "User", entityId: user._id, description: usedRecovery ? `Logged in with a recovery code (${user.twoFactor.recoveryCodes.length} left)` : "Logged in (two-factor)" });
  return ok(response, { token: signErpToken(user), user: toProfile(user), recoveryCodesLeft: user.twoFactor.recoveryCodes.length }, usedRecovery ? `Logged in. ${user.twoFactor.recoveryCodes.length} recovery code(s) left.` : "Login successful");
}

// ── POST /api/erp/auth/2fa/setup ── new secret + QR code (not active until confirmed)
export async function setupTwoFactor(request, response) {
  const user = await UserModel.findById(request.erpUser._id);
  if (user.twoFactor?.enabled) throw new HttpError(409, "Two-factor login is already on");
  const secret = newSecret();
  user.set("twoFactor.pendingSecret", encryptSecret(secret));
  await user.save();
  const url = otpauthUrl(secret, user.email);
  return ok(response, { secret: secret.match(/.{1,4}/g).join(" "), otpauthUrl: url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) },
    "Scan the QR code with Google Authenticator / Microsoft Authenticator, then enter the 6-digit code");
}

// ── POST /api/erp/auth/2fa/enable { code } ── returns 10 recovery codes ONCE
export async function enableTwoFactor(request, response) {
  const user = await UserModel.findById(request.erpUser._id);
  if (!user.twoFactor?.pendingSecret) throw new HttpError(400, "Start the setup first");
  const secret = decryptSecret(user.twoFactor.pendingSecret);
  if (!verifyTotp(secret, request.body?.code)) throw new HttpError(400, "The code is not correct. Check the phone's time is automatic and try the newest code.");
  const codes = newRecoveryCodes();
  user.twoFactor = { enabled: true, secret: encryptSecret(secret), pendingSecret: "", recoveryCodes: codes.map(hashCode), enabledAt: new Date(), failedCount: 0 };
  user.tokenVersion = (user.tokenVersion || 0) + 1; // other devices must log in again with the code
  await user.save();
  await logAudit(request, { action: "auth.2fa_enabled", module: "auth", entityType: "User", entityId: user._id, description: "Turned on two-factor login" });
  return ok(response, { recoveryCodes: codes, token: signErpToken(user) }, "Two-factor login is on. Save the recovery codes somewhere safe.");
}

// ── POST /api/erp/auth/2fa/disable { password, code } ──
export async function disableTwoFactor(request, response) {
  const user = await UserModel.findById(request.erpUser._id);
  if (!user.twoFactor?.enabled) throw new HttpError(400, "Two-factor login is not on");
  if (twoFactorRequiredFor(user)) throw new HttpError(403, "Two-factor login is compulsory for your account (System Settings → Security)");
  if (!(await bcryptjs.compare(String(request.body?.password || ""), user.password))) throw new HttpError(400, "Password is incorrect");
  if (!verifyTotp(decryptSecret(user.twoFactor.secret), request.body?.code)) throw new HttpError(400, "The code is not correct");
  user.twoFactor = { enabled: false, secret: "", pendingSecret: "", recoveryCodes: [], enabledAt: null, failedCount: 0 };
  await user.save();
  await logAudit(request, { action: "auth.2fa_disabled", module: "auth", entityType: "User", entityId: user._id, description: "Turned off two-factor login" });
  return ok(response, null, "Two-factor login is off");
}

// ── POST /api/erp/auth/2fa/recovery-codes { code } ── new set (old ones stop working)
export async function regenerateRecoveryCodes(request, response) {
  const user = await UserModel.findById(request.erpUser._id);
  if (!user.twoFactor?.enabled) throw new HttpError(400, "Two-factor login is not on");
  if (!verifyTotp(decryptSecret(user.twoFactor.secret), request.body?.code)) throw new HttpError(400, "The code is not correct");
  const codes = newRecoveryCodes();
  user.twoFactor.recoveryCodes = codes.map(hashCode);
  await user.save();
  await logAudit(request, { action: "auth.2fa_codes", module: "auth", entityType: "User", entityId: user._id, description: "Created new recovery codes" });
  return ok(response, { recoveryCodes: codes }, "New recovery codes created. The old ones no longer work.");
}

// ── GET /api/erp/auth/me ──
export async function me(request, response) {
  return ok(response, toProfile(request.erpUser));
}

// ── POST /api/erp/auth/logout ──
export async function logout(request, response) {
  await logAudit(request, { action: "auth.logout", module: "auth", entityType: "User", entityId: request.erpUser._id });
  return ok(response, null, "Logged out");
}

// ── POST /api/erp/auth/logout-all ── (ends sessions on every device)
export async function logoutAll(request, response) {
  await UserModel.updateOne({ _id: request.erpUser._id }, { $inc: { tokenVersion: 1 } });
  await logAudit(request, {
    action: "auth.logout_all", module: "auth", entityType: "User", entityId: request.erpUser._id,
    description: "Ended all sessions"
  });
  return ok(response, null, "Logged out from all devices");
}

// ── POST /api/erp/auth/change-password ──
export async function changePassword(request, response) {
  const { currentPassword, newPassword } = request.body || {};

  const user = await UserModel.findById(request.erpUser._id);
  const matches = await bcryptjs.compare(String(currentPassword || ""), user.password);
  if (!matches) throw new HttpError(400, "Current password is incorrect");

  const passwordError = validatePassword(newPassword);
  if (passwordError) throw new HttpError(400, passwordError);

  user.password = await hashPassword(newPassword);
  user.tokenVersion = (user.tokenVersion || 0) + 1; // log out other devices
  await user.save();

  await logAudit(request, {
    action: "auth.password_change", module: "auth", entityType: "User", entityId: user._id,
    description: "Changed own password"
  });

  // Give the current device a fresh token so it stays logged in.
  return ok(response, { token: signErpToken(user) }, "Password changed. Other devices were logged out.");
}
