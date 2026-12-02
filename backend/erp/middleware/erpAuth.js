import jwt from "jsonwebtoken";
import UserModel from "../../models/user.model.js";
import { ALL_PERMISSIONS } from "../permissions.js";
import { live, getSystemSettings, twoFactorRequiredFor } from "../services/settingsService.js";

export const ERP_JWT_SECRET = process.env.ERP_JWT_SECRET || process.env.JWT_SECRET || "hanuman-dev-secret";

// Session length comes from System Settings → Security (default 12 hours).
export function signErpToken(user) {
  return jwt.sign(
    { sub: String(user._id), tv: user.tokenVersion || 0, scope: "erp" },
    ERP_JWT_SECRET,
    { expiresIn: `${live.sessionHours || 12}h` }
  );
}

// Short ticket between "password correct" and "authenticator code correct".
export function signTwoFactorChallenge(user) {
  return jwt.sign({ sub: String(user._id), tv: user.tokenVersion || 0, scope: "2fa" }, ERP_JWT_SECRET, { expiresIn: "5m" });
}

// While two-factor login is compulsory but not set up yet, only these calls work.
const SETUP_ALLOWED = [/^\/auth\/me$/, /^\/auth\/logout$/, /^\/auth\/2fa(\/|$)/, /^\/settings\/company$/];

// Works out the final list of permissions for a user.
export function getEffectivePermissions(user) {
  if (user?.isSuperAdmin) return [...ALL_PERMISSIONS];
  const role = user?.erpRole;
  if (!role || !role.isActive) return [];
  return role.permissions || [];
}

// Is this user allowed to use the ERP at all?
export function canUseErp(user) {
  return Boolean(user && !user.deletedAt && (user.isSuperAdmin || user.isStaff));
}

function unauthorized(response, message) {
  return response.status(401).json({ message, error: true, success: false });
}

/**
 * Checks the Bearer token and loads the current user from the database.
 * Sets request.erpUser and request.erpPermissions (a Set).
 */
export async function erpAuth(request, response, next) {
  try {
    const header = request.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";

    if (!token) return unauthorized(response, "Please log in");

    let payload;
    try {
      payload = jwt.verify(token, ERP_JWT_SECRET);
    } catch {
      return unauthorized(response, "Session expired. Please log in again.");
    }

    if (payload.scope !== "erp" || !payload.sub) {
      return unauthorized(response, "Invalid session");
    }

    const user = await UserModel.findById(payload.sub)
      .select("-password -refresh_token -forgot_password_otp")
      .populate("erpRole");

    if (!canUseErp(user)) return unauthorized(response, "Account has no ERP access");
    if (user.status !== "Active") return unauthorized(response, "Account is suspended");
    if ((user.tokenVersion || 0) !== payload.tv) {
      return unauthorized(response, "Session was ended. Please log in again.");
    }

    request.erpUser = user;
    request.erpPermissions = new Set(getEffectivePermissions(user));

    await getSystemSettings(); // keeps the security rules current (cached)
    if (twoFactorRequiredFor(user) && !user.twoFactor?.enabled && !SETUP_ALLOWED.some((re) => re.test(request.path))) {
      return response.status(403).json({ message: "Set up two-factor login first (Profile → Security).", code: "2FA_SETUP_REQUIRED", error: true, success: false });
    }
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Allows the request if the user has ANY of the given permissions.
 * Usage: router.get("/", requirePermission("users.view"), handler)
 */
export function requirePermission(...permissions) {
  return (request, response, next) => {
    if (request.erpUser?.isSuperAdmin) return next();

    const allowed = permissions.some((p) => request.erpPermissions?.has(p));
    if (!allowed) {
      return response.status(403).json({
        message: "You do not have permission to do this",
        required: permissions,
        error: true,
        success: false
      });
    }
    next();
  };
}

export function requireSuperAdmin(request, response, next) {
  if (!request.erpUser?.isSuperAdmin) {
    return response.status(403).json({ message: "Super Admin only", error: true, success: false });
  }
  next();
}

// Shape of the user object sent to the admin app.
export function toProfile(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    avatar: user.avatar,
    isSuperAdmin: Boolean(user.isSuperAdmin),
    role: user.isSuperAdmin
      ? { name: "Super Admin", slug: "super-admin" }
      : user.erpRole
        ? { _id: user.erpRole._id, name: user.erpRole.name, slug: user.erpRole.slug }
        : null,
    status: user.status,
    lastLogin: user.lastLogin,
    branches: (user.branches || []).map((b) => String(b?._id || b)),
    permissions: getEffectivePermissions(user),
    twoFactorEnabled: Boolean(user.twoFactor?.enabled),
    twoFactorRequired: twoFactorRequiredFor(user),
    recoveryCodesLeft: user.twoFactor?.enabled ? (user.twoFactor.recoveryCodes || []).length : 0
  };
}
