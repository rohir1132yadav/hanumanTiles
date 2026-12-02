const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

// 125000.5 -> "₹1,25,000.50"
export function formatInr(value) {
  return inr.format(Number(value) || 0);
}
