import { HttpError } from "./http.js";

/**
 * Which branches may this user see and act on?
 *   null       -> all branches (Super Admin, or permission "branches.access_all")
 *   [ids...]   -> only these (the branches assigned on the user account)
 */
export function userBranchScope(user, permissions) {
  if (user?.isSuperAdmin || permissions?.has?.("branches.access_all")) return null;
  return (user?.branches || []).map((b) => String(b?._id || b));
}

export function branchScope(request) {
  return userBranchScope(request.erpUser, request.erpPermissions);
}

export function canAccessBranch(request, branchId) {
  const scope = branchScope(request);
  return scope === null || scope.includes(String(branchId?._id || branchId));
}

export function assertBranchAccess(request, branchId, message = "You do not have access to this branch") {
  if (!canAccessBranch(request, branchId)) throw new HttpError(403, message);
}

/** MongoDB filter limiting a query to the user's branches, e.g. { branch: { $in: [...] } } */
export function branchFilter(request, field = "branch") {
  const scope = branchScope(request);
  return scope === null ? {} : { [field]: { $in: scope } };
}
