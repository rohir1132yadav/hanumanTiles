import api from "../api/client.js";

export const DOCUMENT_CATEGORIES = {
  company: "Company & registration", gst: "GST & tax", agreement: "Agreements & leases", licence: "Licences & permits",
  bank: "Bank", insurance: "Insurance", employee: "Employee documents", vehicle: "Vehicle papers",
  supplier: "Supplier documents", customer: "Customer documents", bill: "Bills & receipts", other: "Other",
};

export const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Documents are private: fetch with the login token, then open the file in a new tab. */
export async function openDocument(doc) {
  const res = await api.get(`/documents/${doc._id}/file`, { responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const win = window.open(url, "_blank");
  if (!win) {
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.originalName || "document";
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
