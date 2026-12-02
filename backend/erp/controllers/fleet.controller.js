import mongoose from "mongoose";
import UserModel from "../../models/user.model.js";
import { VehicleModel, DriverModel, TransporterModel, DeliveryModel } from "../models/delivery.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { escapeRegex } from "../utils/pagination.js";
import { branchScope } from "../utils/branchScope.js";
import { vehicleFields, driverFields, transporterFields, fleetAlerts } from "../services/orderService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const audit = (request, action, doc, description, change = {}) =>
  logAudit(request, { action, module: "deliveries", entityType: doc.constructor?.modelName || "", entityId: doc._id, description, ...change });

/** Vehicles/drivers with no branch are shared by all branches. */
function fleetBranchFilter(request) {
  const scope = branchScope(request);
  return scope === null ? {} : { $or: [{ branch: null }, { branch: { $in: scope } }] };
}

function searchFilter(q, fields) {
  if (!q.search) return {};
  const regex = new RegExp(escapeRegex(q.search), "i");
  return { $or: fields.map((f) => ({ [f]: regex })) };
}

const and = (...parts) => {
  const list = parts.filter((p) => p && Object.keys(p).length);
  return list.length ? { $and: list } : {};
};

// ═════════════════════════════ VEHICLES ═════════════════════════════

export async function listVehicles(request, response) {
  const q = request.query;
  const filter = and(fleetBranchFilter(request), searchFilter(q, ["number"]), q.status ? { status: q.status } : q.all === "1" ? {} : { status: { $ne: "inactive" } });
  const items = await VehicleModel.find(filter).populate("transporter", "name").populate("branch", "name code").sort({ number: 1 }).limit(300).lean();
  return ok(response, items);
}

export async function createVehicle(request, response) {
  const fields = vehicleFields(request.body || {});
  const vehicle = await VehicleModel.create({ ...fields, createdBy: request.erpUser._id });
  await audit(request, "fleet.vehicle_create", vehicle, `Added vehicle ${vehicle.number}`);
  return ok(response, vehicle, `${vehicle.number} added`, 201);
}

export async function updateVehicle(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid vehicle");
  const vehicle = await VehicleModel.findById(request.params.id);
  if (!vehicle) throw new HttpError(404, "Vehicle not found");
  const before = vehicle.toObject();
  const fields = vehicleFields(request.body || {}, true);
  if (fields.status && fields.status !== vehicle.status && ["inactive", "maintenance"].includes(fields.status)) {
    const out = await DeliveryModel.exists({ vehicle: vehicle._id, status: "dispatched" });
    if (out) throw new HttpError(409, `${vehicle.number} is out on a delivery right now`);
  }
  if (fields.status === "on_trip") delete fields.status; // set automatically only
  Object.assign(vehicle, fields);
  if (vehicle.ownership === "own") vehicle.transporter = null;
  await vehicle.save();
  const diff = diffFields(before, vehicle.toObject(), Object.keys(fields));
  await audit(request, "fleet.vehicle_update", vehicle, `Updated vehicle ${vehicle.number}`, { before: diff.before, after: diff.after });
  return ok(response, vehicle, `${vehicle.number} saved`);
}

// ═════════════════════════════ DRIVERS ═════════════════════════════

async function checkDriverLogin(userId) {
  if (!userId) return;
  const user = await UserModel.findOne({ _id: userId, deletedAt: null, isStaff: true }).select("name");
  if (!user) throw new HttpError(400, "The chosen login is not an active staff account");
}

export async function listDrivers(request, response) {
  const q = request.query;
  const filter = and(fleetBranchFilter(request), searchFilter(q, ["name", "mobile", "licenceNumber"]), q.all === "1" ? {} : { status: "active" });
  const items = await DriverModel.find(filter).populate("transporter", "name").populate("branch", "name code").populate("user", "name email").sort({ name: 1 }).limit(300).lean();
  return ok(response, items);
}

export async function createDriver(request, response) {
  const fields = await driverFields(request.body || {});
  await checkDriverLogin(fields.user);
  const driver = await DriverModel.create({ ...fields, createdBy: request.erpUser._id });
  await audit(request, "fleet.driver_create", driver, `Added driver ${driver.name} (${driver.mobile})`);
  return ok(response, driver, `${driver.name} added`, 201);
}

export async function updateDriver(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid driver");
  const driver = await DriverModel.findById(request.params.id);
  if (!driver) throw new HttpError(404, "Driver not found");
  const before = driver.toObject();
  const fields = await driverFields(request.body || {}, true);
  if (fields.user) await checkDriverLogin(fields.user);
  Object.assign(driver, fields);
  await driver.save();
  const diff = diffFields(before, driver.toObject(), Object.keys(fields));
  await audit(request, "fleet.driver_update", driver, `Updated driver ${driver.name}`, { before: diff.before, after: diff.after });
  return ok(response, driver, `${driver.name} saved`);
}

// ═════════════════════════════ TRANSPORTERS ═════════════════════════════

export async function listTransporters(request, response) {
  const q = request.query;
  const filter = and(searchFilter(q, ["name", "phone", "contactPerson"]), q.all === "1" ? {} : { isActive: true });
  return ok(response, await TransporterModel.find(filter).sort({ name: 1 }).limit(300).lean());
}

export async function createTransporter(request, response) {
  const doc = await TransporterModel.create({ ...transporterFields(request.body || {}), createdBy: request.erpUser._id });
  await audit(request, "fleet.transporter_create", doc, `Added transporter ${doc.name}`);
  return ok(response, doc, `${doc.name} added`, 201);
}

export async function updateTransporter(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid transporter");
  const doc = await TransporterModel.findById(request.params.id);
  if (!doc) throw new HttpError(404, "Transporter not found");
  const before = doc.toObject();
  const fields = transporterFields(request.body || {}, true);
  Object.assign(doc, fields);
  await doc.save();
  const diff = diffFields(before, doc.toObject(), Object.keys(fields));
  await audit(request, "fleet.transporter_update", doc, `Updated transporter ${doc.name}`, { before: diff.before, after: diff.after });
  return ok(response, doc, `${doc.name} saved`);
}

// ═════════════════════════════ ALERTS ═════════════════════════════

// GET /fleet/alerts?days=30 — insurance, fitness, permit, PUC and licences expiring soon (or expired)
export async function getFleetAlerts(request, response) {
  const days = Math.min(365, Math.max(1, Number.parseInt(request.query.days, 10) || 30));
  return ok(response, await fleetAlerts(fleetBranchFilter(request), days));
}
