import BranchModel from "../models/branch.model.js";
import WarehouseModel from "../models/warehouse.model.js";
import { registerApprovalHandler } from "./approvalEngine.js";
import { HttpError } from "../utils/http.js";

// What happens when a "new branch" / "new warehouse" request is decided.
function creationHandlers(Model, label) {
  const load = async (approval, session) => {
    const doc = await Model.findById(approval.payload?.id || approval.entityId).session(session);
    if (!doc) throw new HttpError(404, `The ${label} for this request no longer exists`);
    return doc;
  };
  const setStatus = (status) => async ({ approval, session }) => {
    const doc = await load(approval, session);
    doc.status = status;
    await doc.save({ session });
  };
  return {
    onApproved: setStatus("active"),
    onRejected: setStatus("rejected"),
    onChangesRequested: setStatus("changes_requested"),
    onCancelled: setStatus("cancelled"),
  };
}

export function registerLocationApprovalHandlers() {
  registerApprovalHandler("branch.create", creationHandlers(BranchModel, "branch"));
  registerApprovalHandler("warehouse.create", creationHandlers(WarehouseModel, "warehouse"));
}
