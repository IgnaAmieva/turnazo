/**
 * Páginas públicas pre-armadas (ISR, rama rendimiento): el HTML que se guarda y
 * se sirve a todos NO puede depender de la sesión. Inicio, lista, complejo y
 * /torneos: con la sesión del jugador (o del dueño) el navegador muestra el
 * ícono de la cuenta, pero el HTML que manda el servidor —con o sin cookies—
 * no trae email, nombre, celular, "Tu cuenta", "Mi panel" ni "Superadmin".
 * La cuenta se resuelve en el navegador después de cargar (AccountButton).
 * Limpia el jugador que crea.
 */
import path from "path";
import { test, expect, request as pwRequest } from "@playwright/test";
import { LOCALITY, OWNER_EMAIL, SPORT, SUPABASE_URL, VENUE_PATH, userCookies } from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));

const BASE = "http://localhost:3001";
const PLAYER_EMAIL = "jugador-isr@turnazo.test";
const PLAYER_NAME = "Jugadora Isr Prueba";
const PLAYER_PHONE = "2622 000777";
const PAGES = ["/", `/${LOCALITY}/${SPORT}`, VENUE_PATH, "/torneos"];

async function admin() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false } });
}
async function deletePlayer() {
  const a = await admin();
  const { data } = await a.auth.admin.listUsers({ perPage: 1000 });
  const u = data?.users.find((x) => x.email === PLAYER_EMAIL);
  if (u) await a.auth.admin.deleteUser(u.id);
}

/** HTML tal como lo manda el servidor (sin JS), con las cookies dadas o sin ninguna. */
async function serverHtml(url: string, cookies: { name: string; value: string }[] = []) {
  const ctx = await pwRequest.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  const res = await ctx.get(url, { headers: cookies.length ? { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") } : {} });
  expect(res.status(), url).toBe(200);
  const html = await res.text();
  await ctx.dispose();
  return html;
}

const PERSONAL = (email: string) => [
  email, PLAYER_NAME, PLAYER_PHONE, PLAYER_PHONE.replace(" ", ""),
  'data-testid="cuenta"', "Tu cuenta", "Mi panel", "Superadmin", 'data-testid="cuenta-menu"',
];

test.describe.configure({ mode: "serial" });

test.describe("páginas pre-armadas sin datos de la sesión", () => {
  test.beforeAll(async () => {
    await deletePlayer();
    const { error } = await (await admin()).auth.admin.createUser({
      email: PLAYER_EMAIL, password: `x-${Math.random().toString(36).slice(2)}-E2E!`, email_confirm: true,
      user_metadata: { tipo: "jugador", nombre: PLAYER_NAME, telefono: PLAYER_PHONE },
    });
    expect(error).toBeNull();
  });
  test.afterAll(deletePlayer);

  for (const who of ["jugador", "dueño"] as const) {
    test(`${who}: el navegador muestra su cuenta, el HTML del servidor no trae nada suyo`, async ({ browser }) => {
      const email = who === "jugador" ? PLAYER_EMAIL : OWNER_EMAIL;
      const { cookies } = await userCookies(email);
      const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
      await ctx.addCookies(cookies);
      const page = await ctx.newPage();

      for (const url of PAGES) {
        // 1) Con la sesión, en el navegador: aparece el ícono de la cuenta (se resolvió después de cargar)
        await page.goto(url);
        await expect(page.getByTestId("cuenta"), url).toBeVisible();
        await expect(page.getByTestId("entrar")).toHaveCount(0);

        // 2) El HTML del servidor, con las mismas cookies y sin ninguna: nada de la persona
        const withSession = await serverHtml(url, cookies);
        const anonymous = await serverHtml(url);
        for (const html of [withSession, anonymous]) {
          for (const marker of PERSONAL(email)) expect(html.includes(marker), `${url} trae "${marker}"`).toBe(false);
        }
        // "Mis turnos" puede estar como link fijo, pero no depende de la sesión
        const count = (h: string) => h.split("Mis turnos").length;
        expect(count(withSession), url).toBe(count(anonymous));
      }

      // 3) Sin sesión en el navegador: "Entrar"
      const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
      const p2 = await anon.newPage();
      await p2.goto("/");
      await expect(p2.getByTestId("entrar")).toBeVisible();
      await anon.close();
      await ctx.close();
    });
  }
});
