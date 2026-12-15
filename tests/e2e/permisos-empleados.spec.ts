/**
 * Permisos por empleado (041):
 *  - Equipo: al invitar, casillas por sección (arranca solo con agenda) y se
 *    cambian después desde la lista. Capturas a 375 px en diseno/capturas-permisos/.
 *  - Un empleado (usuario de prueba creado acá) ve en el menú solo lo que
 *    tiene habilitado; si entra por link a otra sección, ve el aviso; lo del
 *    dueño (equipo, cobros, suscripción, Mi complejo) nunca.
 * Sin la 041, los encargados conservan todo lo de antes: se prueba lo que ya
 * vale (canchas y lo del dueño cerrados) y lo demás se saltea.
 * Al final borra el empleado de prueba, su fila en el equipo y las invitaciones.
 */
import path from "path";
import { test, expect, type APIRequestContext, type Browser } from "@playwright/test";
import { VENUE_ID, SUPABASE_URL, serviceHeaders, userCookies } from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));
test.describe.configure({ mode: "serial" });

const PANEL = `/panel/complejos/${VENUE_ID}`;
const INVITE = "e2e-permisos@turnazo.test";
const EMP_EMAIL = "e2e-empleado-permisos@turnazo.test";
const SHOTS = path.join(__dirname, "../../diseno/capturas-permisos");
const rest = (q: string) => `${SUPABASE_URL}/rest/v1/${q}`;
let has041 = false;
let empId = "";

async function admin() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false } });
}

async function cleanup(request: APIRequestContext) {
  await request.delete(rest(`venue_invites?venue_id=eq.${VENUE_ID}&email=eq.${INVITE}`), { headers: serviceHeaders() });
  const db = await admin();
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data?.users ?? []) {
    if (u.email !== EMP_EMAIL) continue;
    await request.delete(rest(`venue_members?profile_id=eq.${u.id}`), { headers: serviceHeaders() });
    await db.auth.admin.deleteUser(u.id);
  }
}

test.beforeAll(async ({ request }) => {
  const res = await request.get(rest("venue_members?select=permissions&limit=1"), { headers: serviceHeaders() });
  has041 = res.ok();
  await cleanup(request);
  // El empleado de prueba: solo agenda (sin la 041, encargado con lo de siempre)
  const db = await admin();
  const { data, error } = await db.auth.admin.createUser({ email: EMP_EMAIL, email_confirm: true });
  if (error || !data.user) throw new Error("No se pudo crear el empleado de prueba");
  empId = data.user.id;
  const row: Record<string, unknown> = { venue_id: VENUE_ID, profile_id: empId, role: "manager" };
  if (has041) row.permissions = ["agenda"];
  const ins = await request.post(rest("venue_members"), { headers: serviceHeaders(), data: row });
  expect(ins.ok()).toBe(true);
});

test.afterAll(async ({ request }) => { await cleanup(request); });

async function employeePage(browser: Browser) {
  const { cookies } = await userCookies(EMP_EMAIL);
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, storageState: { cookies: [], origins: [] } });
  await ctx.addCookies(cookies);
  return ctx.newPage();
}

test("invitar: casillas por sección, arranca solo con agenda, y se cambian después", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`${PANEL}/equipo`);
  await page.getByTestId("invitar").click();
  if (!has041) {
    // Sin la 041: se invita como antes, sin casillas
    await expect(page.getByTestId("invitar-permisos")).toHaveCount(0);
    test.skip(true, "041 sin aplicar: sin casillas todavía");
  }
  const boxes = page.getByTestId("invitar-casillas");
  await expect(boxes.getByRole("checkbox")).toHaveCount(9);
  await expect(boxes.getByTestId("perm-agenda")).toBeChecked();
  for (const k of ["fijos", "canchas", "stock", "caja", "torneos", "clases", "ranking", "historias"]) {
    await expect(boxes.getByTestId(`perm-${k}`)).not.toBeChecked();
  }
  // Nada del dueño en la lista
  await expect(boxes).not.toContainText("Mercado Pago");
  await expect(boxes).not.toContainText("Suscripción");
  await expect(page.getByTestId("invitar-permisos")).toContainText("solo tuyos");

  await page.getByTestId("invitar-mail").fill(INVITE);
  await boxes.getByText("Caja", { exact: true }).click();
  await expect(boxes.getByTestId("perm-caja")).toBeChecked();
  await page.getByTestId("invitar-permisos").screenshot({ path: path.join(SHOTS, "invitar-casillas-375.png") });
  await page.screenshot({ path: path.join(SHOTS, "invitar-375.png"), fullPage: true });
  await page.getByTestId("invitar-enviar").click();
  await expect(page.getByTestId("invitado")).toContainText(INVITE);
  // El mensaje para avisarle dice qué va a poder usar
  await expect(page.getByTestId("avisar-whatsapp")).toHaveAttribute("href", /Agenda%20y%20turnos%2C%20Caja/);

  await page.goto(`${PANEL}/equipo`);
  const inv = page.getByTestId("invitacion").filter({ hasText: INVITE });
  await expect(inv.getByTestId("perm-chip")).toHaveText(["Agenda y turnos", "Caja"]);
  await inv.getByTestId("cambiar-permisos").click();
  await inv.getByTestId("perm-stock").check();
  await inv.getByTestId("perm-caja").uncheck();
  await page.screenshot({ path: path.join(SHOTS, "cambiar-permisos-375.png"), fullPage: true });
  await inv.getByTestId("guardar-permisos").click();
  await expect(page.getByTestId("aviso-equipo")).toContainText("Guardado");
  await page.reload();
  await expect(page.getByTestId("invitacion").filter({ hasText: INVITE }).getByTestId("perm-chip")).toHaveText(["Agenda y turnos", "Stock y ventas"]);

  // El empleado de prueba también aparece con lo suyo, y se le puede cambiar
  const emp = page.getByTestId("miembro").filter({ hasText: EMP_EMAIL });
  await expect(emp).toContainText("Empleado");
  await expect(emp.getByTestId("perm-chip")).toHaveText(["Agenda y turnos"]);
  await page.screenshot({ path: path.join(SHOTS, "equipo-375.png"), fullPage: true });
  await ctx.close();
});

test("el empleado ve en el menú solo lo habilitado y un aviso claro si entra por link", async ({ browser, request }) => {
  const page = await employeePage(browser);
  // Lo del dueño, nunca (con o sin la 041)
  for (const [seg, title] of [["equipo", "Equipo"], ["cobros", "Cobros y suscripción"], ["suscripcion", "Suscripción"], ["", "Mi complejo"]] as const) {
    await page.goto(`${PANEL}${seg ? `/${seg}` : ""}`);
    await expect(page.getByText(title).first()).toBeVisible();
    await expect(page.getByTestId("equipo")).toHaveCount(0);
  }
  // Canchas no estaba habilitado ni antes ni ahora
  await page.goto(`${PANEL}/canchas`);
  await expect(page.getByTestId("sin-permiso")).toContainText("No tenés habilitada esta sección");
  await page.goto(`${PANEL}/mas`);
  for (const t of ["Equipo", "Mi complejo", "Cobros y suscripción", "Canchas y precios"]) {
    await expect(page.getByRole("link", { name: t })).toHaveCount(0);
  }

  test.skip(!has041, "041 sin aplicar: el encargado conserva todo lo de antes");
  // Solo agenda: la barra tiene Agenda y Más
  await page.goto(`${PANEL}/agenda`);
  const bar = page.getByRole("navigation", { name: "Secciones del panel" });
  await expect(page.getByTestId("compartir-turnos")).toHaveCount(0);
  for (const t of ["Stock", "Torneos", "Caja"]) await expect(bar.getByRole("link", { name: t, exact: true })).toHaveCount(0);
  await expect(bar.getByRole("link", { name: "Agenda", exact: true })).toBeVisible();

  for (const seg of ["caja", "stock", "torneos", "fijos", "historia"]) {
    await page.goto(`${PANEL}/${seg}`);
    const aviso = page.getByTestId("sin-permiso");
    await expect(aviso).toContainText("No tenés habilitada esta sección");
    await expect(aviso).toContainText("pedile al dueño");
    await expect(aviso.getByRole("link", { name: "Agenda" })).toBeVisible();
  }
  await page.goto(`${PANEL}/caja`);
  await page.screenshot({ path: path.join(SHOTS, "empleado-sin-caja-375.png"), fullPage: true });
  // El Excel de la caja tampoco
  const excel = await page.request.get(`${PANEL}/caja/excel`);
  expect(excel.status()).toBe(403);

  // El dueño le suma caja: aparece en el menú y entra
  const up = await request.patch(rest(`venue_members?venue_id=eq.${VENUE_ID}&profile_id=eq.${empId}`), {
    headers: serviceHeaders(), data: { permissions: ["agenda", "caja"] },
  });
  expect(up.ok()).toBe(true);
  await page.goto(`${PANEL}/caja`);
  await expect(page.getByTestId("sin-permiso")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Secciones del panel" }).getByRole("link", { name: "Caja", exact: true })).toBeVisible();
  await page.context().close();
});
