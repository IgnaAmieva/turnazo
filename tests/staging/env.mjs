import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync, readFileSync } from "node:fs";
if (existsSync("supabase/.temp/project-ref")) throw Error("Proyecto vinculado");
const values = Object.fromEntries(
  readFileSync(0, "utf8")
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = line.match(/^([A-Z_]+)="([^"]+)"$/);
      return match ? [[match[1], match[2]]] : [];
    }),
);
if (
  values.API_URL !== "http://127.0.0.1:54321" ||
  !values.ANON_KEY ||
  !values.SERVICE_ROLE_KEY
)
  throw Error("Se requiere supabase status -o env local");
const vapid = (await import("web-push")).generateVAPIDKeys();
const settings = {
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
  VAPID_PUBLIC_KEY: vapid.publicKey,
  VAPID_PRIVATE_KEY: vapid.privateKey,
  VAPID_SUBJECT: "mailto:pruebas@turnazo.test",
  NEXT_PUBLIC_SUPABASE_URL: values.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: values.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
  NEXT_PUBLIC_APP_URL: "http://localhost:3196",
  SHOW_TEST_VENUES: "1",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
};
for (const key of [
  "MP_TOKEN_ENCRYPTION_KEY",
  "MP_STATE_SECRET",
  "RATE_LIMIT_SECRET",
  "MP_WEBHOOK_SECRET",
  "PUSH_SEND_SECRET",
  "E2E_OWNER_PASSWORD",
  "E2E_SUPERADMIN_PASSWORD",
  "E2E_SEGUNDO_PASSWORD",
  "E2E_AGENDA_PASSWORD",
  "E2E_CAJA_PASSWORD",
]) {
  settings[key] = randomBytes(32).toString("hex");
}
writeFileSync(
  ".env.local",
  Object.entries(settings)
    .map(([k, v]) => k + "=" + v)
    .join("\n") + "\n",
  { flag: "wx", mode: 0o600 },
);
