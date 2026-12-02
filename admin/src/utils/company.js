import { useEffect, useState } from "react";
import api from "../api/client.js";

// Company profile (System Settings → Company) used on every printout.
// Loaded once and shared; falls back to the default name until it arrives.
const DEFAULT = { name: "Hanuman Tiles", legalName: "", tagline: "", gstin: "", pan: "", phone: "", email: "", address: {}, logoUrl: "", invoiceTerms: "", bank: {} };
let cached = null;
let pending = null;

function load() {
  if (!pending) {
    pending = api.get("/settings/company")
      .then((res) => {
        cached = { ...DEFAULT, ...res.data.data };
        return cached;
      })
      .catch(() => {
        pending = null;
        return DEFAULT;
      });
  }
  return pending;
}

/** Call after saving the company profile so printouts pick up the change. */
export function refreshCompany() {
  cached = null;
  pending = null;
  return load();
}

export function useCompany() {
  const [company, setCompany] = useState(cached || DEFAULT);
  useEffect(() => {
    let alive = true;
    load().then((c) => alive && setCompany(c));
    return () => {
      alive = false;
    };
  }, []);
  return company;
}

export const companyAddress = (c) => [c?.address?.line1, c?.address?.line2, c?.address?.city, c?.address?.state, c?.address?.pincode].filter(Boolean).join(", ");
