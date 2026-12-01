/**
 * Suscripción del complejo (030), solo con el complejo de prueba (VENUE_ID):
 * - "Tu suscripción" en el panel: prueba con días que quedan, mail precargado,
 *   Activar sin token de plataforma (mensaje claro, sin ir a MP), gracia,
 *   vencida y Dar de baja con confirmación.
 * - Columna "Pago" en /admin y acciones del superadmin (pago manual, regalo, precio).
 * - Vencida: el complejo no aparece en lo público (página, lista, link corto),
 *   tampoco para el dueño con sesión, y una reserva en curso da 'venue_unavailable'.
 * La fila de la suscripción del complejo de prueba se guarda al empezar y se
 * restaura al final. Si la 030 no está aplicada, el archivo se saltea.
 */
import { test, expect, type Browser } from "@playwright/test";
import {
  SUPABASE_URL, VENUE_ID, VENUE_PATH, LOCALITY, SPORT, OWNER_EMAIL, serviceHeaders, superadminCookies,
  contrastOf, waitIdle, nextWeekday, deleteTestBookings,
} from "./helpers";

const PAGE = `/panel/complejos/${VENUE_ID}/suscripcion`;
const DAY = 24 * 3600 * 1000;
const startedAt = new Date().toISOString();
let snapshot: Record<string, unknown> | null = null;
let applied = false;

const svc = (path: string, init: RequestInit = {}) =>
  fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...serviceHeaders(), "Content-Type": "application/json", ...(init.headers ?? {}) } });

async function setSub(patch: Record<string, unknown>) {
  const r = await svc(`venue_subscriptions?venue_id=eq.${VENUE_ID}`, { method: "PATCH", body: JSON.stringify(patch) });
  expect(r.ok).toBe(true);
  const s = await svc("rpc/_subscription_sync_hidden", { method: "POST", body: JSON.stringify({ p_venue_id: VENUE_ID }) });
  expect(s.ok).toBe(true);
}
const days = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const CLEAN = { mp_preapproval_id: null, mp_preapproval_status: null, contracted_at: null, cancelled_at: null, cancel_reason: null, grace_ends_at: null };

test.beforeAll(async () => {
  const r = await svc(`venue_subscriptions?venue_id=eq.${VENUE_ID}&select=*`);
  applied = r.ok;
  if (!applied) return;
  const rows = (await r.json()) as Record<string, unknown>[];
  snapshot = rows[0] ?? null;
  expect(snapshot, "el complejo de prueba tiene que tener su fila de suscripción").not.toBeNull();
});

test.beforeEach(() => {
  test.skip(!applied, "la 030 todavía no está aplicada");
});

test.afterAll(async ({ request }) => {
  if (!applied || !snapshot) return;
  await deleteTestBookings(request, ["E2E Suscripcion*"]);
  await svc(`subscription_payments?venue_id=eq.${VENUE_ID}&created_at=gte.${startedAt}`, { method: "DELETE" });
  await svc(`audit_log?venue_id=eq.${VENUE_ID}&entity=eq.subscription&created_at=gte.${startedAt}`, { method: "DELETE" });
  await svc(`notification_outbox?venue_id=eq.${VENUE_ID}&type=like.subscription_*&created_at=gte.${startedAt}`, { method: "DELETE" });
  const { venue_id: _v, created_at: _c, updated_at: _u, ...rest } = snapshot;
  await setSub(rest);
});

test("prueba: días que quedan, mail precargado y Activar sin token de plataforma", async ({ page }) => {
  await setSub({ ...CLEAN, status: "trial", paid_until: days(20.5), trial_ends_at: days(20.5) });
  await page.goto(`/panel/complejos/${VENUE_ID}/cobros`);
  await page.getByTestId("link-suscripcion").click();
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
  await expect(page.getByTestId("suscripcion")).toHaveAttribute("data-estado", "trial");
  await expect(page.getByTestId("suscripcion-estado")).toHaveText("Prueba gratis");
  await expect(page.getByTestId("dias-prueba")).toContainText("Te quedan 21 días gratis");
  await expect(page.getByTestId("payer-email")).toHaveValue(OWNER_EMAIL);
  await expect(page.getByText("El primer cobro es el")).toBeVisible();
  await expect(page.getByTestId("arrepentimiento")).toHaveCount(0);

  await page.getByTestId("activar").click();
  await expect(page.getByTestId("suscripcion-error")).toContainText("todavía no está habilitado");
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
});

test("gracia y vencida: avisos y botones", async ({ page }) => {
  await setSub({ ...CLEAN, status: "grace", paid_until: days(-2), grace_ends_at: days(5), mp_preapproval_id: "e2e-pre", mp_preapproval_status: "authorized", contracted_at: days(-40) });
  await page.goto(PAGE);
  await expect(page.getByTestId("aviso-gracia")).toContainText("deja de mostrarse");
  await expect(page.getByTestId("activar")).toHaveCount(0);
  await expect(page.getByTestId("baja")).toBeVisible();

  await setSub({ ...CLEAN, status: "expired", paid_until: days(-10) });
  await page.goto(PAGE);
  await expect(page.getByTestId("aviso-vencida")).toContainText("no se muestra");
  await expect(page.getByTestId("activar")).toBeVisible();
  await expect(page.getByTestId("baja")).toHaveCount(0);
  await expect(page.getByText("El primer cobro se hace al confirmar")).toBeVisible();
});

test("Dar de baja con confirmación: queda visible hasta lo pagado", async ({ page }) => {
  await setSub({ ...CLEAN, status: "active", paid_until: days(15) });
  await page.goto(PAGE);
  await page.getByTestId("baja").click();
  await expect(page.getByRole("dialog")).toContainText("No se te cobra más");
  await page.getByTestId("baja-si").click();
  await expect(page.getByTestId("baja-hecho")).toContainText("diste de baja");
  await page.reload();
  await expect(page.getByTestId("suscripcion-estado")).toHaveText("Dada de baja");
  await expect(page.getByTestId("aviso-baja")).toContainText("se muestra hasta el");
  await expect(page.getByTestId("activar")).toBeVisible();
});

test("oscuro: el estado se lee (contraste AA)", async ({ browser }) => {
  await setSub({ ...CLEAN, status: "trial", paid_until: days(10) });
  const ctx = await browser.newContext({ colorScheme: "dark" });
  const page = await ctx.newPage();
  await page.goto(PAGE);
  await waitIdle(page);
  expect(await contrastOf(page.getByTestId("suscripcion-estado"))).toBeGreaterThanOrEqual(4.5);
  await ctx.close();
});

async function adminPage(browser: Browser) {
  const { cookies } = await superadminCookies();
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  await ctx.addCookies(cookies);
  return { ctx, page: await ctx.newPage() };
}

test("/admin: columna Pago del complejo de prueba", async ({ browser }) => {
  await setSub({ ...CLEAN, status: "grace", paid_until: days(-2), grace_ends_at: days(5), mp_preapproval_status: "authorized" });
  const { ctx, page } = await adminPage(browser);
  await page.goto("/admin");
  const item = page.getByTestId("admin-complejo").filter({ has: page.locator(`a[href="/admin/complejos/${VENUE_ID}"]`) });
  const pago = item.getByTestId("pago");
  await expect(pago).toHaveAttribute("data-pago", "grace");
  await expect(pago).toContainText("Pago pendiente");
  await expect(pago).toContainText("se oculta el");
  await expect(pago).toContainText("débito en MP");
  await ctx.close();
});

test("/admin: pago manual, regalo y precio del complejo de prueba", async ({ browser }) => {
  await setSub({ ...CLEAN, status: "trial", paid_until: days(10), trial_ends_at: days(10), price_ars: 40000 });
  const { ctx, page } = await adminPage(browser);
  await page.goto(`/admin/complejos/${VENUE_ID}`);
  const box = page.getByTestId("admin-suscripcion");
  await expect(box.getByTestId("admin-suscripcion-estado")).toHaveText("Prueba gratis");
  await expect(box.getByTestId("admin-sin-pagos")).toBeVisible();

  // Pago manual: 2 meses por transferencia; el monto se precarga con precio × meses
  const pm = box.getByTestId("form-pago-manual");
  await pm.getByLabel("Meses").fill("2");
  await expect(pm.getByTestId("pm-amount")).toHaveValue("80000");
  await pm.getByLabel("Nota (opcional)").fill("E2E transferencia");
  await pm.getByTestId("guardar-pago-manual").click();
  await expect(box.getByTestId("pago-manual-hecho")).toContainText("Pago registrado: queda cubierto hasta el");
  await expect(box.getByTestId("admin-suscripcion-estado")).toHaveText("Activa");
  await expect(box.getByTestId("admin-pago").first()).toContainText("Transferencia");
  await expect(box.getByTestId("admin-pago").first()).toContainText("$80.000");

  // Regalo de 1 mes
  await box.getByTestId("form-regalo").getByTestId("guardar-regalo").click();
  await expect(box.getByTestId("regalo-hecho")).toContainText("Regalaste 1 mes");
  await expect(box.getByTestId("admin-pago").first()).toContainText("1 mes");

  // Precio (sin débito en MP: no llama a Mercado Pago)
  await box.getByTestId("precio-nuevo").fill("45000");
  await box.getByTestId("guardar-precio").click();
  await expect(box.getByTestId("precio-hecho")).toHaveText("Precio guardado: $45.000 por mes.");
  await expect(box.getByTestId("admin-precio")).toHaveText("$45.000 por mes");

  // Errores: pago manual sin monto
  await pm.getByTestId("pm-amount").fill("");
  await pm.getByTestId("pm-amount").evaluate((el) => el.removeAttribute("required"));
  await pm.getByTestId("guardar-pago-manual").click();
  await expect(box.getByTestId("pago-manual-error")).toContainText("monto");
  await ctx.close();

  // Lo vio el dueño en su pantalla
  const r = await svc(`subscription_payments?venue_id=eq.${VENUE_ID}&created_at=gte.${startedAt}&select=kind,months,amount_ars`);
  const rows = (await r.json()) as { kind: string; months: number; amount_ars: number }[];
  expect(rows.map((x) => x.kind).sort()).toEqual(["gift", "transfer"]);
});

test.describe("vencida: oculto en lo público", () => {
  const FECHA = nextWeekday(2, 25); // martes, 25+ días

  test("con sesión del dueño tampoco aparece: página, lista y link corto", async ({ page }) => {
    await setSub({ ...CLEAN, status: "expired", paid_until: days(-10) });
    const res = await page.goto(VENUE_PATH);
    expect(res?.status()).toBe(404);
    await page.goto(`/${LOCALITY}/${SPORT}?fecha=${FECHA}`);
    await waitIdle(page);
    await expect(page.locator(`a[href*="${VENUE_ID}"]`)).toHaveCount(0);
    await page.goto(`/c/${VENUE_ID.slice(0, 8)}/${SPORT}`);
    await expect(page).toHaveURL(/\/(\?.*)?$/);
  });

  test.describe(() => {
    test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test("reserva en curso cuando vence: mensaje claro y sin reintento", async ({ page }) => {
      await setSub({ ...CLEAN, status: "trial", paid_until: days(10) });
      await page.goto(`${VENUE_PATH}?fecha=${FECHA}`);
      await page.locator("section").first().getByTestId("slot-free").filter({ hasText: "17:00" }).first().click();
      await page.getByTestId("barra-reservar").getByRole("button", { name: "Reservar" }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByLabel("Tu nombre").fill("E2E Suscripcion Ana");
      // Un número por corrida: el límite por teléfono (8 intentos por día) no tiene que cortar el test
      await sheet.getByLabel("Tu teléfono").fill(`2622 ${String(Date.now()).slice(-6)}`);

      await setSub({ ...CLEAN, status: "expired", paid_until: days(-10) });
      await sheet.getByRole("button", { name: "Confirmar reserva" }).click();
      const err = sheet.getByTestId("reserva-error");
      await expect(err).toHaveAttribute("data-error-code", "venue_unavailable");
      await expect(err).toContainText("no está tomando reservas por la web");
      await expect(sheet.getByRole("button", { name: /confirmar|reintentar/i })).toHaveCount(0);

      const r = await svc(`bookings?venue_id=eq.${VENUE_ID}&customer_name=like.E2E%20Suscripcion*&select=id`);
      expect(await r.json()).toEqual([]);
    });
  });
});
