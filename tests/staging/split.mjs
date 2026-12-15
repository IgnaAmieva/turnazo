import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Solo genera artefactos de ensayo, sin conectarse a la base.
const original = readFileSync(
  "supabase/migrations/042_panel_minimo_privilegio.sql",
  "utf8",
);
const sql = original.replaceAll("\r\n", "\n");
const hash = createHash("sha1")
  .update("blob " + Buffer.byteLength(sql) + "\0")
  .update(sql)
  .digest("hex");
if (hash !== "a6c4cfa59e10a99bb3600fe4242b8e50db87b55b")
  throw Error("Revisar la separación de la 042");
const begin = sql.indexOf("CREATE FUNCTION public.panel_stock_turnos");
const end = sql.indexOf(
  "CREATE OR REPLACE FUNCTION public.panel_set_invite_permissions",
);
const acl = sql.lastIndexOf("REVOKE ALL ON FUNCTION");
if (!(0 < begin && begin < end && end < acl))
  throw Error("Estructura inesperada");
for (const [name, body] of [
  ["expand", sql.slice(begin, end) + sql.slice(acl)],
  ["restrict", sql.slice(0, begin) + sql.slice(end, acl)],
]) {
  writeFileSync(
    "042-" + name + ".sql",
    "BEGIN;\nSET LOCAL lock_timeout = '5s';\n" +
      (original.includes("\r\n") ? body.replaceAll("\n", "\r\n") : body) +
      "\nNOTIFY pgrst, 'reload schema';\nCOMMIT;\n",
    { flag: "wx" },
  );
}
