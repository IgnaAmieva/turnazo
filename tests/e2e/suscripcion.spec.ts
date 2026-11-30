/**
 * Suscripción del complejo (030), solo con el complejo de prueba (VENUE_ID):
 * - "Tu suscripción" en el panel: prueba con días que quedan, mail precargado,
 *   Activar sin token de plataforma (mensaje claro, sin ir a MP), gracia,
 *   vencida y Dar de baja con confirmación.
 * - Columna "Pago" en /admin.
 * La fila de la suscripción del complejo de prueba se guarda al empezar y se
 * restaura al final. Si la 030 no está aplicada, el archivo se saltea.
 */
import { test, expect, type Browser } from "@playwright/test";
import { SUPABASE_URL, VENUE_ID, OWNER_EMAIL, serviceHeaders, superadminCookies, contrastOf, waitIdle } from "./helpers";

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

test.afterAll(async () => {
  if (!applied || !snapshot) return;
  await svc(`audit_log?venue_id=eq.${VENUE_ID}&entity=eq.subscription&created_at=gte.${startedAt}`, { method: "DELETE" });
  await svc(`notification_outbox?venue_id=eq.${VENUE_ID}&type=like.subscription_*&created_at=gte.${startedAt}`, { method: "DELETE" });
  const { venue_id: _v, created_at: _c, updated_at: _u, ...rest } = snapshot;
  await setSub(rest);
});

test("prueba: días que quedan, mail precargado y Activar sin token de plataforma", async ({ page }) => {
  await setSub({ ...CLEAN, status: "trial", paid_until: days(20.5), trial_ends_at: days(20.5) });
  await page.goto(`/panel/complejos/${VENUE_ID}`);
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
