import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { reportCatalog, runReport, toCsv } from "../services/reportsService.js";

const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);

// GET /reports — the reports this user may open
export async function listReports(request, response) {
  return ok(response, reportCatalog(request));
}

// GET /reports/:key?from=&to=&branch=… — run a report (JSON for the screen)
export async function getReport(request, response) {
  return ok(response, await runReport(request, request.params.key, request.query));
}

// GET /reports/:key/csv?… — download (needs reports.export; every export is audit-logged)
export async function exportReport(request, response) {
  if (!has(request, "reports.export")) throw new HttpError(403, "You do not have permission to export reports");
  const result = await runReport(request, request.params.key, request.query);
  const { from, to, month, fromMonth, toMonth } = request.query;
  const period = [from || fromMonth || month, to || toMonth].filter(Boolean).join("_to_");
  const filename = `${request.params.key}${period ? `_${period}` : ""}.csv`.replace(/[^\w.-]/g, "_");
  await logAudit(request, {
    action: "reports.export", module: "reports", entityType: "Report", entityId: request.params.key,
    description: `Exported "${result.report.title}" (${result.count} rows${period ? `, ${period.replace("_to_", " to ")}` : ""})`,
    after: { filters: request.query, rows: result.count },
  });
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  return response.send(toCsv(result));
}
