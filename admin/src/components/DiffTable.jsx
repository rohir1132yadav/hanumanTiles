// Shows what changed: Field | Previous value | New value.
// If there is no "before" (e.g. a brand-new product), shows Field | Value.

function show(value) {
  if (value === undefined || value === null || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function DiffTable({ before, after, beforeLabel = "Previous value", afterLabel = "New value" }) {
  const fields = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])];
  if (!fields.length) return <p className="text-sm text-slate-500">No field changes recorded.</p>;

  const single = !before || Object.keys(before).length === 0;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="w-1/4 py-2 pr-4 font-medium">Field</th>
            {!single && <th className="py-2 pr-4 font-medium">{beforeLabel}</th>}
            <th className="py-2 font-medium">{single ? "Value" : afterLabel}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {fields.map((field) => (
            <tr key={field} className="align-top">
              <td className="py-2 pr-4 font-medium text-slate-700">{field}</td>
              {!single && <td className="whitespace-pre-line break-all py-2 pr-4 text-rose-700">{show(before?.[field])}</td>}
              <td className={`whitespace-pre-line break-all py-2 ${single ? "text-slate-900" : "text-emerald-700"}`}>{show(after?.[field])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
