import { useState } from "react";
import { FaWhatsapp } from "react-icons/fa";
import { Mail } from "lucide-react";
import { SITE } from "../../config/site";
import { formMessage, openWhatsApp } from "../../utils/whatsapp";
import { useToast } from "../../context/ToastContext";

// There is no public "enquiries" API yet, so every form sends its details to
// the showroom's WhatsApp (and offers e-mail as an alternative). Nothing is lost
// and the customer keeps a copy of what they sent.

const MOBILE = /^(\+?91[\s-]?)?[6-9]\d{9}$/;

function useForm(fields) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.initial ?? ""])));
  const [errors, setErrors] = useState({});
  const set = (name) => (e) => setValues((v) => ({ ...v, [name]: e.target.value }));
  const validate = () => {
    const errs = {};
    for (const f of fields) {
      const v = String(values[f.name] ?? "").trim();
      if (f.required && !v) errs[f.name] = `Please enter ${f.label.toLowerCase()}`;
      else if (v && f.type === "tel" && !MOBILE.test(v.replace(/\s/g, ""))) errs[f.name] = "Enter a valid 10-digit mobile number";
      else if (v && f.type === "email" && !/^\S+@\S+\.\S+$/.test(v)) errs[f.name] = "Enter a valid e-mail address";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };
  const reset = () => setValues(Object.fromEntries(fields.map((f) => [f.name, f.initial ?? ""])));
  return { values, errors, set, validate, reset };
}

function Field({ field, value, error, onChange }) {
  const common = {
    id: field.name,
    name: field.name,
    value,
    onChange,
    className: `field ${error ? "!border-accent" : ""}`,
    "aria-invalid": Boolean(error),
    placeholder: field.placeholder,
  };
  return (
    <label className={field.wide ? "sm:col-span-2" : ""} htmlFor={field.name}>
      <span className="field-label">
        {field.label}
        {field.required && <span className="text-accent"> *</span>}
      </span>
      {field.type === "textarea" ? (
        <textarea rows={field.rows || 4} {...common} />
      ) : field.type === "select" ? (
        <select {...common}>
          {field.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input type={field.type || "text"} inputMode={field.type === "tel" ? "tel" : undefined} min={field.min} {...common} />
      )}
      {error && <span className="mt-1 block text-xs text-accent">{error}</span>}
    </label>
  );
}

/** Generic form that turns its fields into a WhatsApp message. */
export function WhatsAppForm({ title, fields, submitLabel = "Send on WhatsApp", note, emailSubject }) {
  const { values, errors, set, validate, reset } = useForm(fields);
  const { toast } = useToast();
  const labelled = () => Object.fromEntries(fields.map((f) => [f.label, values[f.name]]));

  const submit = (e) => {
    e.preventDefault();
    if (!validate()) return;
    openWhatsApp(formMessage(title, labelled()));
    toast("WhatsApp opened with your details — just press send.");
    reset();
  };

  const mailHref = () => {
    const body = Object.entries(labelled())
      .filter(([, v]) => String(v).trim())
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n");
    return `mailto:${SITE.email}?subject=${encodeURIComponent(emailSubject || title)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-5 sm:grid-cols-2">
      {fields.map((f) => (
        <Field key={f.name} field={f} value={values[f.name]} error={errors[f.name]} onChange={set(f.name)} />
      ))}
      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <button type="submit" className="btn btn-primary">
          <FaWhatsapp size={17} /> {submitLabel}
        </button>
        <a href={mailHref()} className="btn btn-outline">
          <Mail size={16} /> Send by e-mail
        </a>
      </div>
      {note && <p className="text-xs leading-relaxed text-muted sm:col-span-2">{note}</p>}
    </form>
  );
}

export function EnquiryForm({ defaultSubject = "" }) {
  return (
    <WhatsAppForm
      title="Website enquiry"
      submitLabel="Submit Enquiry"
      fields={[
        { name: "name", label: "Full Name", required: true, placeholder: "Your name" },
        { name: "mobile", label: "Mobile Number", type: "tel", required: true, placeholder: "10-digit mobile" },
        { name: "email", label: "Email", type: "email", placeholder: "you@example.com" },
        { name: "subject", label: "Subject", initial: defaultSubject, placeholder: "e.g. Floor tiles for 3BHK" },
        { name: "message", label: "Message", type: "textarea", required: true, wide: true, placeholder: "Tell us the room, area and look you have in mind" },
      ]}
      note="Submitting opens WhatsApp with your message ready to send to our showroom."
    />
  );
}

export function BookingForm() {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <WhatsAppForm
      title="Showroom visit booking"
      submitLabel="Book a Visit"
      fields={[
        { name: "name", label: "Full Name", required: true },
        { name: "mobile", label: "Mobile Number", type: "tel", required: true },
        { name: "date", label: "Preferred Date", type: "date", required: true, min: today },
        { name: "time", label: "Preferred Time", type: "select", options: ["Morning", "Afternoon", "Evening"], initial: "Morning" },
        { name: "interest", label: "Interested In", type: "select", options: ["Tiles", "Marble", "Granite", "Sanitary Ware", "Everything"], initial: "Tiles", wide: true },
        { name: "notes", label: "Notes", type: "textarea", rows: 3, wide: true, placeholder: "Rooms, approximate area, preferred looks…" },
      ]}
      note="We will confirm your visit time on WhatsApp."
    />
  );
}

export function BulkOrderForm() {
  return (
    <WhatsAppForm
      title="Bulk / project order enquiry"
      submitLabel="Request a Quote"
      fields={[
        { name: "name", label: "Full Name", required: true },
        { name: "mobile", label: "Mobile Number", type: "tel", required: true },
        { name: "company", label: "Company / Site", placeholder: "Builder, contractor, project name" },
        { name: "type", label: "Customer Type", type: "select", options: ["Builder", "Contractor", "Architect / Designer", "Dealer", "Home owner"], initial: "Builder" },
        { name: "products", label: "Products Needed", required: true, wide: true, placeholder: "e.g. 600x1200 glossy vitrified, granite for stairs" },
        { name: "quantity", label: "Approx. Quantity", placeholder: "e.g. 5,000 sq.ft" },
        { name: "location", label: "Delivery Location", placeholder: "Town / site address" },
        { name: "notes", label: "Notes", type: "textarea", rows: 3, wide: true },
      ]}
      note="For large orders we share a written quotation after confirming shade and stock."
    />
  );
}

/** "Stay updated" — no mailing list backend, so updates are offered on WhatsApp. */
export function NewsletterBand() {
  const [name, setName] = useState("");
  const submit = (e) => {
    e.preventDefault();
    openWhatsApp(`Hello ${SITE.name}, ${name.trim() ? `this is ${name.trim()}. ` : ""}Please send me updates about new arrivals and offers.`);
    setName("");
  };
  return (
    <section className="bg-beige">
      <div className="container-site flex flex-col gap-8 py-14 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <p className="eyebrow">Stay updated</p>
          <h2 className="mt-3 font-display text-3xl sm:text-4xl">New arrivals, straight to your phone</h2>
          <p className="mt-3 text-sm text-muted">Get photos of fresh designs and offers on WhatsApp. No spam — reply STOP any time.</p>
        </div>
        <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-3 sm:flex-row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="field flex-1" aria-label="Your name" />
          <button type="submit" className="btn btn-primary">
            <FaWhatsapp size={17} /> Get Updates
          </button>
        </form>
      </div>
    </section>
  );
}
