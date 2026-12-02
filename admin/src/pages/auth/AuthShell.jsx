// Shared two-column frame for the login and setup screens.
export default function AuthShell({ title, subtitle, children }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-slate-100 px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-xl lg:grid-cols-2">
        <div className="hidden flex-col justify-between bg-navy-900 p-10 text-white lg:flex">
          <div>
            <p className="text-lg font-semibold">Hanuman Tiles</p>
            <p className="text-sm text-slate-400">Enterprise ERP</p>
          </div>
          <div>
            <p className="text-2xl font-semibold leading-snug">Tiles, marble, granite and sanitary ware, managed in one place.</p>
            <p className="mt-3 text-sm text-slate-400">Inventory, purchases, sales, accounts and approvals across every branch.</p>
          </div>
          <p className="text-xs text-slate-500">Authorised staff only. All activity is logged.</p>
        </div>
        <div className="p-6 sm:p-10">
          <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
