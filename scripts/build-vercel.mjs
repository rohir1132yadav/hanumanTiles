// Builds the website (frontend/) and the ERP panel (admin/) into ONE folder for Vercel:
//   frontend/dist        -> https://your-site.vercel.app/
//   frontend/dist/erp    -> https://your-site.vercel.app/erp
// API calls (/api, /uploads) are forwarded to the backend by vercel.json.
import { execSync } from "node:child_process";
import { cpSync, rmSync, existsSync } from "node:fs";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

run("npm ci --include=dev --prefix frontend");
run("npm run build --prefix frontend");
run("npm ci --include=dev --prefix admin");
run("npm run build --prefix admin");

if (!existsSync("admin/dist/index.html")) throw new Error("admin build failed: admin/dist/index.html missing");
rmSync("frontend/dist/erp", { recursive: true, force: true });
cpSync("admin/dist", "frontend/dist/erp", { recursive: true });
console.log("Website + ERP built into frontend/dist");
