// Labels and colours for Phase 6: sales orders, deliveries and the fleet.

export const ORDER_STATUS = {
  pending_approval: ["amber", "Waiting approval"],
  changes_requested: ["violet", "Changes requested"],
  confirmed: ["blue", "Confirmed"],
  processing: ["violet", "Delivery planned"],
  in_transit: ["amber", "In transit"],
  partially_delivered: ["blue", "Part delivered"],
  delivered: ["green", "Delivered"],
  closed: ["slate", "Closed"],
  cancelled: ["slate", "Cancelled"],
  rejected: ["red", "Rejected"],
};

export const OPEN_ORDER = ["confirmed", "processing", "in_transit", "partially_delivered"];

export const DELIVERY_STATUS = {
  scheduled: ["blue", "Planned"],
  packed: ["violet", "Loaded"],
  dispatched: ["amber", "On the way"],
  delivered: ["green", "Delivered"],
  partially_delivered: ["amber", "Part refused"],
  failed: ["red", "Failed"],
  cancelled: ["slate", "Cancelled"],
};

export const SLOTS = { "": "Any time", morning: "Morning (9-12)", afternoon: "Afternoon (12-4)", evening: "Evening (4-8)" };

export const VEHICLE_TYPES = {
  truck: "Truck", mini_truck: "Mini truck", tempo: "Tempo", pickup: "Pickup", tractor_trolley: "Tractor trolley", other: "Other",
};

export const VEHICLE_STATUS = {
  available: ["green", "Available"], on_trip: ["amber", "On a trip"], maintenance: ["violet", "Maintenance"], inactive: ["slate", "Inactive"],
};

export const VEHICLE_DOCS = { insuranceExpiry: "Insurance", fitnessExpiry: "Fitness", permitExpiry: "Permit", pucExpiry: "PUC" };

/** "expired" | "soon" (within 30 days) | "ok" | null (no date) */
export function expiryState(date, days = 30) {
  if (!date) return null;
  const left = (new Date(date).getTime() - Date.now()) / 864e5;
  if (left < 0) return "expired";
  if (left <= days) return "soon";
  return "ok";
}

export const dateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
export const addressText = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.pincode].filter(Boolean).join(", ");
