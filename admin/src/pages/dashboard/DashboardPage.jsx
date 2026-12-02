import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  AlertTriangle, Boxes, CalendarDays, IndianRupee, PackageX, RefreshCw, ShoppingCart,
  TrendingUp, UserCog, Users, Clock, CheckCircle2, Package, Truck, ClipboardList, Landmark, Wallet, CalendarCheck,
} from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { Card, CardHeader, PageHeader, StatCard } from "../../components/ui/Card.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import Button from "../../components/ui/Button.jsx";
import { Input } from "../../components/ui/Field.jsx";
import {
  formatCompactINR, formatCurrency, formatNumber, monthLabel, timeAgo,
} from "../../utils/format.js";

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function defaultRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 30);
  return { from: isoDate(from), to: isoDate(to) };
}

function WelcomeCard({ user }) {
  return (
    <Card>
      <EmptyState
        title={`Welcome, ${user.name}`}
        message={`You are signed in as ${user.role?.name || "staff"}. Use the menu to open the modules you have access to.`}
      />
    </Card>
  );
}

function SalesPurchaseChart({ sales, purchases }) {
  const months = (sales?.monthly || purchases?.monthly || []).map((row) => row.month);
  const data = months.map((month, i) => ({
    month: monthLabel(month),
    Sales: sales?.monthly?.[i]?.total ?? null,
    Purchases: purchases?.monthly?.[i]?.total ?? null,
  }));
  const hasData = data.some((d) => (d.Sales || 0) > 0 || (d.Purchases || 0) > 0);

  return (
    <Card className="lg:col-span-2">
      <CardHeader title="Sales vs purchases" subtitle="Last 12 months" />
      <div className="h-72 px-2 py-4">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" />
              <YAxis tickFormatter={formatCompactINR} tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" width={60} />
              <Tooltip formatter={(value) => formatCurrency(value)} cursor={{ fill: "#f1f5f9" }} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              {sales && <Bar dataKey="Sales" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={28} />}
              {purchases && <Bar dataKey="Purchases" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={28} />}
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState icon={TrendingUp} title="No sales or purchases recorded yet" message="This chart fills in automatically once sales (Phase 5) and purchases (Phase 4) are entered." />
        )}
      </div>
    </Card>
  );
}

export default function DashboardPage() {
  const { user, can } = useAuth();
  const [range, setRange] = useState(defaultRange);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/dashboard", { params: range });
      setData(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the dashboard"));
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    if (can("dashboard.view")) load();
  }, [load, can]);

  if (!can("dashboard.view")) return <WelcomeCard user={user} />;

  const { sales, purchases, inventory, customers, people, recentActivity, upcoming, catalog, approvals, deliveries, finance, expenses, hr } = data || {};

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Good to see you, ${user.name.split(" ")[0]}. Here is how the business is doing.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CalendarDays size={16} className="text-slate-400" />
            <Input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} className="w-40" aria-label="From date" />
            <span className="text-sm text-slate-400">to</span>
            <Input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} className="w-40" aria-label="To date" />
            <Button variant="secondary" icon={RefreshCw} onClick={load} loading={loading}>
              Refresh
            </Button>
          </div>
        }
      />

      <ErrorBanner message={error} onRetry={load} />

      {loading && !data ? (
        <Spinner label="Loading dashboard..." />
      ) : data ? (
        <div className="space-y-6">
          {/* Approvals & catalog */}
          {(approvals || catalog) && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {approvals && (
                <Link to="/approvals?view=awaiting" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                  <StatCard label="Waiting for my approval" value={formatNumber(approvals.awaitingMe)} sub={approvals.overdueMine ? `${formatNumber(approvals.overdueMine)} overdue!` : "Open the Approval Center"} icon={CheckCircle2} tone={approvals.overdueMine ? "rose" : approvals.awaitingMe ? "amber" : "green"} />
                </Link>
              )}
              {approvals?.allPending !== null && approvals?.allPending !== undefined && (
                <StatCard label="All pending approvals" value={formatNumber(approvals.allPending)} icon={Clock} tone="slate" />
              )}
              {catalog && <StatCard label="Live products" value={formatNumber(catalog.active)} sub={`${formatNumber(catalog.awaitingApproval)} awaiting approval`} icon={Package} tone="blue" />}
              {catalog && <StatCard label="Sent back for changes" value={formatNumber(catalog.sentBack)} sub="Products the approver returned" icon={AlertTriangle} tone="violet" />}
            </div>
          )}

          {/* Sales & purchases */}
          {(sales || purchases) && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {sales && <StatCard label="Sales today" value={formatCurrency(sales.today.total)} sub={`${sales.today.count} invoice(s)`} icon={IndianRupee} tone="blue" />}
              {sales && <StatCard label="Sales this month" value={formatCurrency(sales.month.total)} sub={`${sales.month.count} invoice(s)`} icon={TrendingUp} tone="green" />}
              {sales && <StatCard label="Sales this year" value={formatCurrency(sales.year.total)} sub={`In selected range: ${formatCurrency(sales.inRange.total)}`} icon={TrendingUp} tone="violet" />}
              {purchases && <StatCard label="Purchases this month" value={formatCurrency(purchases.month.total)} sub={`Supplier bills · this year ${formatCurrency(purchases.year.total)}`} icon={ShoppingCart} tone="slate" />}
            </div>
          )}

          {/* Selling */}
          {(sales?.receivables || customers) && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {sales?.receivables && <Link to="/sales/receivables"><StatCard label="Customers owe us" value={formatCurrency(sales.receivables.due)} sub={`${formatNumber(sales.pendingPayments)} unpaid invoice(s)`} icon={IndianRupee} tone="blue" /></Link>}
              {sales?.receivables && <Link to="/sales/receivables"><StatCard label="Overdue from customers" value={formatCurrency(sales.receivables.overdue)} icon={AlertTriangle} tone={sales.receivables.overdue ? "rose" : "green"} /></Link>}
              {sales && <StatCard label="Gross margin (range)" value={sales.marginPercent === null ? "-" : `${sales.marginPercent}%`} sub={`Gross profit ${formatCurrency(sales.inRange.grossProfit)}`} icon={TrendingUp} tone="violet" />}
              {customers?.followUpsDue !== undefined && <Link to="/customers/follow-ups"><StatCard label="My follow-ups due" value={formatNumber(customers.followUpsDue)} sub={`${formatNumber(customers.openComplaints)} open complaint(s)`} icon={Clock} tone={customers.followUpsDue ? "amber" : "slate"} /></Link>}
            </div>
          )}

          {/* Buying */}
          {purchases?.payables && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Link to="/purchases/payables"><StatCard label="We owe suppliers" value={formatCurrency(purchases.payables.due)} sub="Open supplier bills" icon={IndianRupee} tone="blue" /></Link>
              <Link to="/purchases/payables"><StatCard label="Overdue to suppliers" value={formatCurrency(purchases.payables.overdue)} icon={AlertTriangle} tone={purchases.payables.overdue ? "rose" : "green"} /></Link>
              <Link to="/purchases/orders"><StatCard label="Open purchase orders" value={formatNumber(purchases.openOrders)} sub="Waiting for delivery" icon={ShoppingCart} tone="violet" /></Link>
              <Link to="/purchases/orders"><StatCard label="Late deliveries" value={formatNumber(purchases.overdueOrders)} sub="Past the expected date" icon={Clock} tone={purchases.overdueOrders ? "amber" : "slate"} /></Link>
            </div>
          )}

          {/* Inventory */}
          {inventory && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Link to="/inventory"><StatCard label="Inventory value" value={formatCurrency(inventory.inventoryValue)} sub={`${formatNumber(inventory.lots)} lot(s) · damaged ${formatCurrency(inventory.damagedValue)}`} icon={Boxes} tone="blue" /></Link>
              <StatCard label="Low stock" value={formatNumber(inventory.lowStock)} sub="At or below minimum level" icon={AlertTriangle} tone="amber" />
              <StatCard label="Out of stock" value={formatNumber(inventory.outOfStock)} sub={`of ${formatNumber(inventory.totalProducts)} live products`} icon={PackageX} tone="rose" />
              <Link to="/inventory/transfers"><StatCard label="Transfers in transit" value={formatNumber(inventory.inTransit)} sub={`${formatNumber(inventory.pendingAdjustments)} adjustment(s) waiting`} icon={Clock} tone="violet" /></Link>
            </div>
          )}

          {/* People (Phase 8) */}
          {hr && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Link to="/hr/attendance"><StatCard label="In today" value={`${formatNumber(hr.presentToday)} / ${formatNumber(hr.employees)}`} sub={`${formatNumber(hr.absentToday)} absent · ${formatNumber(hr.onLeaveToday)} on leave · ${formatNumber(hr.lateToday)} late`} icon={CalendarCheck} tone="blue" /></Link>
              <Link to="/hr/leaves"><StatCard label="Leave requests" value={formatNumber(hr.pendingLeaves)} sub="Waiting for a decision" icon={Clock} tone={hr.pendingLeaves ? "amber" : "slate"} /></Link>
              <Link to="/hr/payroll"><StatCard label={`Payroll ${hr.lastMonth}`} value={hr.lastMonthPayrollDone ? "Done" : "Not run"} sub={`${formatNumber(hr.payrollWaiting)} run(s) waiting approval / payment`} icon={Wallet} tone={hr.lastMonthPayrollDone ? "green" : "rose"} /></Link>
              <Link to="/hr/employees"><StatCard label="Employees" value={formatNumber(hr.employees)} sub="Active and on notice" icon={Users} tone="violet" /></Link>
            </div>
          )}

          {/* Finance (Phase 7): from the books */}
          {(finance || expenses) && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {finance && <Link to="/accounting/reports/profit-loss"><StatCard label="Net profit this month" value={formatCurrency(finance.netProfitMonth)} sub={`Gross ${formatCurrency(finance.grossProfitMonth)} − expenses ${formatCurrency(finance.expensesMonth)}`} icon={TrendingUp} tone={finance.netProfitMonth < 0 ? "rose" : "green"} /></Link>}
              {finance && <Link to="/accounting"><StatCard label="Cash & bank" value={formatCurrency(finance.cashAndBank)} sub="All cash boxes and bank accounts" icon={Landmark} tone="blue" /></Link>}
              {finance && <Link to="/accounting/reports/gst"><StatCard label="GST payable this month" value={formatCurrency(finance.gstPayableMonth)} sub="Output tax − input credit" icon={IndianRupee} tone="violet" /></Link>}
              {expenses && <Link to="/expenses"><StatCard label="Expenses waiting approval" value={formatNumber(expenses.waiting)} sub="Claims and vouchers" icon={Wallet} tone={expenses.waiting ? "amber" : "slate"} /></Link>}
            </div>
          )}

          {/* Orders & deliveries (Phase 6) */}
          {deliveries && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Link to="/orders/pending"><StatCard label="Orders waiting to be sent" value={formatNumber(deliveries.pendingOrders)} sub={`${formatNumber(deliveries.toPlan)} need a trip · ${formatNumber(deliveries.overdueOrders)} past promised date`} icon={ClipboardList} tone={deliveries.overdueOrders ? "amber" : "blue"} /></Link>
              <Link to="/deliveries"><StatCard label="Trips today" value={formatNumber(deliveries.todayTrips)} sub={`${formatNumber(deliveries.lateTrips)} late from earlier days`} icon={Truck} tone={deliveries.lateTrips ? "amber" : "green"} /></Link>
              <Link to="/deliveries"><StatCard label="On the way" value={formatNumber(deliveries.inTransit)} sub="Dispatched, waiting for proof of delivery" icon={Truck} tone="violet" /></Link>
              <Link to="/fleet/vehicles"><StatCard label="Fleet papers" value={formatNumber(deliveries.fleetAlerts)} sub={deliveries.fleetExpired ? `${formatNumber(deliveries.fleetExpired)} already expired` : "Expiring within 30 days"} icon={AlertTriangle} tone={deliveries.fleetExpired ? "rose" : deliveries.fleetAlerts ? "amber" : "green"} /></Link>
            </div>
          )}

          {/* People */}
          {(customers || people || sales) && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {customers && <StatCard label="Customers" value={formatNumber(customers.total)} icon={Users} tone="green" />}
              {people && <StatCard label="Staff accounts" value={formatNumber(people.staff)} icon={UserCog} tone="violet" />}
              {people && <StatCard label="Website admin requests" value={formatNumber(people.pendingAdminRequests)} sub="Waiting for approval" icon={Clock} tone="amber" />}

            </div>
          )}

          {(sales || purchases) && (
            <div className="grid gap-6 lg:grid-cols-3">
              <SalesPurchaseChart sales={sales} purchases={purchases} />
              {sales && (
                <Card>
                  <CardHeader title="Top products" subtitle="By revenue in selected range" />
                  {sales.topProducts.length === 0 ? (
                    <EmptyState title="No sales in this range" />
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {sales.topProducts.map((p, i) => (
                        <li key={p._id || i} className="flex items-center justify-between gap-3 px-5 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                            <p className="text-xs text-slate-500">{p.brand} · {formatNumber(p.pieces)} pcs</p>
                          </div>
                          <span className="tabular text-sm font-semibold text-slate-900">{formatCurrency(p.revenue)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {inventory && (
              <Card>
                <CardHeader title="Low stock alerts" subtitle="Products at or below their minimum level" />
                {inventory.lowStockItems.length === 0 ? (
                  <EmptyState icon={Boxes} title="No low-stock products" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-2 font-medium">Product</th>
                          <th className="px-5 py-2 text-right font-medium">Available</th>
                          <th className="px-5 py-2 text-right font-medium">Minimum</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inventory.lowStockItems.map((item) => (
                          <tr key={item._id}>
                            <td className="px-5 py-2.5">
                              <p className="font-medium text-slate-900">{item.name}</p>
                              <p className="text-xs text-slate-500">{item.size || item.unit}</p>
                            </td>
                            <td className="tabular px-5 py-2.5 text-right font-semibold text-amber-700">{formatNumber(item.available)}</td>
                            <td className="tabular px-5 py-2.5 text-right text-slate-500">{formatNumber(item.minLevel)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}

            {recentActivity && (
              <Card>
                <CardHeader
                  title="Recent activity"
                  action={<Link to="/audit-logs" className="text-sm font-medium text-blue-600 hover:underline">View all</Link>}
                />
                {recentActivity.length === 0 ? (
                  <EmptyState title="No activity yet" />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {recentActivity.map((log) => (
                      <li key={log._id} className="flex items-start justify-between gap-3 px-5 py-3">
                        <div className="min-w-0">
                          <p className="text-sm text-slate-900">
                            <span className="font-medium">{log.actorName || "System"}</span>{" "}
                            <span className="text-slate-600">{log.description || log.action}</span>
                          </p>
                          <p className="text-xs text-slate-400">{log.action}</p>
                        </div>
                        <span className="shrink-0 text-xs text-slate-500">{timeAgo(log.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>

          {upcoming?.length > 0 && (
            <Card>
              <CardHeader title="More metrics on the way" subtitle="These appear automatically as each ERP phase is built" />
              <div className="flex flex-wrap gap-2 px-5 py-4">
                {upcoming.map((item) => (
                  <Badge key={item.label} tone="slate">
                    {item.label} · Phase {item.phase}
                  </Badge>
                ))}
              </div>
            </Card>
          )}
        </div>
      ) : null}
    </div>
  );
}
