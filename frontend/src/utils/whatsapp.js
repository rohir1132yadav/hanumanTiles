import { SITE } from "../config/site";
import { sectionLabel } from "../config/catalog";

/** wa.me link that opens a chat with the showroom, with the message typed in. */
export const waLink = (text = "") =>
  `https://wa.me/${SITE.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

export const openWhatsApp = (text) => window.open(waLink(text), "_blank", "noopener");

export function productEnquiryText(p, extra = "") {
  const lines = [
    `Hello ${SITE.name}, I am interested in this product:`,
    `• ${p.name}${p.sku ? ` (${p.sku})` : ""}`,
    [p.size && `Size: ${p.size}`, p.finish && `Finish: ${p.finish}`, p.material && `Material: ${p.material}`].filter(Boolean).join(" | "),
    `Category: ${sectionLabel(p.section)}`,
    typeof window !== "undefined" ? `Link: ${window.location.origin}/products/${p.id}` : "",
    extra,
    "Please share price and availability.",
  ];
  return lines.filter(Boolean).join("\n");
}

/** Turns form fields into a readable WhatsApp message. */
export function formMessage(title, fields) {
  const body = Object.entries(fields)
    .filter(([, v]) => String(v ?? "").trim())
    .map(([k, v]) => `${k}: ${String(v).trim()}`)
    .join("\n");
  return `*${title}*\n${body}`;
}
