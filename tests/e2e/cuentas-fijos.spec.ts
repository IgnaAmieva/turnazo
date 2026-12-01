/**
 * Rama mejoras-dic, lo que necesitaba las migraciones 036–038:
 *  - Cuenta de jugador (036): "Mis turnos", datos guardados, el turno reservado
 *    con la sesión iniciada aparece en sus turnos (link_my_booking), sin panel.
 *  - Turnos fijos (037): alta desde el panel, marca "Fijo" en la agenda,
 *    cancelar un día y dar de baja la serie.
 *  - Torneos por deporte (038): mixto, y fútbol rechazado si el complejo no
 *    tiene canchas de fútbol (el de prueba solo tiene pádel).
 * Limpia todo lo que crea: el jugador de prueba (y su perfil), sus turnos, la
 * serie y sus turnos.
 */
import path from "path";
import { test, expect, type Browser } from "@playwright/test";
import {
  COURT_ID, SUPABASE_URL, VENUE_ID, VENUE_PATH,
  deleteTestBookings, deleteTestOutboxRows, getOwnerToken, nextWeekday, serviceHeaders, slotParams, userCookies, SUPABASE_ANON_KEY,
} from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));

const PLAYER_EMAIL = "jugador-e2e@turnazo.test";
const PLAYER_NAME = "Jugador E2E";
const FIJO_NAME = "E2E Fijo";
const COURT_2 = "c3d4e5f6-0000-0000-0000-000000000002";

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

async function playerPage(browser: Browser) {
  const { cookies } = await userCookies(PLAYER_EMAIL);
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 812 } });
  await ctx.addCookies(cookies);
  return { ctx, page: await ctx.newPage() };
}

test.describe.configure({ mode: "serial" });

test.describe("cuenta de jugador", () => {
  test.beforeAll(async () => {
    await deletePlayer();
    const a = await admin();
    const { error } = await a.auth.admin.createUser({
      email: PLAYER_EMAIL,
      password: `x-${Math.random().toString(36).slice(2)}-E2E!`,
      email_confirm: true,
      user_metadata: { tipo: "jugador", nombre: PLAYER_NAME, telefono: "2622 000555" },
    });
    expect(error).toBeNull();
  });

  test.afterAll(async ({ request }) => {
    await deleteTestBookings(request, [PLAYER_NAME]);
    await deleteTestOutboxRows(request);
    await deletePlayer();
  });

  test("el alta de jugador nace con rol 'player' (trigger de la 036)", async ({ request }) => {
    const a = await admin();
    const { data } = await a.auth.admin.listUsers({ perPage: 1000 });
    const id = data!.users.find((x) => x.email === PLAYER_EMAIL)!.id;
    const res = await request.get(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}&select=role`, { headers: serviceHeaders() });
    expect((await res.json())[0].role).toBe("player");
  });

  test("Mis turnos: sin turnos todavía, con sus datos; el panel lo manda a sus turnos", async ({ browser }) => {
    const { ctx, page } = await playerPage(browser);
    await page.goto("/mis-turnos");
    await expect(page.getByRole("heading", { level: 1, name: "Mis turnos" })).toBeVisible();
    await expect(page.getByTestId("sin-turnos")).toBeVisible();
    await expect(page.locator("#nombre")).toHaveValue(PLAYER_NAME);
    await page.goto("/panel");
    await expect(page).toHaveURL(/\/mis-turnos$/);
    // Barra pública: el menú de la cuenta lleva a "Mis turnos"
    await page.goto("/?localidad=tunuyan&deporte=padel");
    await page.getByTestId("cuenta").click();
    await expect(page.getByTestId("cuenta-principal")).toHaveText("Mis turnos");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await ctx.close();
  });

  test("reservar con la sesión iniciada: datos ya cargados y el turno queda en Mis turnos", async ({ browser }) => {
    const { ctx, page } = await playerPage(browser);
    const p = slotParams(nextWeekday(2, 17), 14, 90) // martes 17+ días (el público reserva hasta 30 días);
    // Primero pasa por una página pública: la barra deja listos nombre y celular de la cuenta
    await page.goto("/?localidad=tunuyan&deporte=padel");
    await expect(page.getByTestId("cuenta")).toBeVisible();
    await page.goto(`${VENUE_PATH}/reservar?cancha=${COURT_ID}&fecha=${p.fecha}&inicio=${encodeURIComponent(p.inicio)}&fin=${encodeURIComponent(p.fin)}`);
    await expect(page.getByTestId("datos-recordados")).toContainText(PLAYER_NAME);
    await page.getByRole("button", { name: "Confirmar reserva" }).click();
    await expect(page).toHaveURL(/\/turnos\/[0-9a-f]+/, { timeout: 30_000 });

    await page.goto("/mis-turnos");
    const mine = page.getByTestId("proximos").getByTestId("mi-turno");
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText("14:00");
    await mine.click();
    await expect(page).toHaveURL(/\/turnos\/[0-9a-f]+/);
    await ctx.close();
  });

  test("guardar los datos de la cuenta", async ({ browser }) => {
    const { ctx, page } = await playerPage(browser);
    await page.goto("/mis-turnos");
    await page.locator("#telefono").fill("2622 000 555");
    await page.getByTestId("datos-guardar").click();
    await expect(page.getByTestId("datos-guardados")).toHaveText("Guardado");
    await ctx.close();
  });

  test("sin sesión, /mis-turnos pide entrar; reservar sin cuenta sigue igual (no hay player_id)", async ({ browser, request }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto("/mis-turnos");
    await expect(page).toHaveURL(/\/login$/);
    await ctx.close();
    // Ningún turno sin cuenta quedó marcado
    const res = await request.get(`${SUPABASE_URL}/rest/v1/bookings?venue_id=eq.${VENUE_ID}&player_id=not.is.null&customer_name=neq.${encodeURIComponent(PLAYER_NAME)}&select=id`, { headers: serviceHeaders() });
    expect(await res.json()).toEqual([]);
  });
});

test.describe("turnos fijos", () => {
  // Miércoles 12+ días, Cancha 2, 21:30 (grilla de 90 min desde las 08:00). Tres semanas;
  // el primero dentro de los 30 días que puede reservar el público.
  const first = nextWeekday(3, 12);
  const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const second = addDays(first, 7);
  const last = addDays(first, 14);

  async function cleanup(request: import("@playwright/test").APIRequestContext) {
    await deleteTestBookings(request, [FIJO_NAME]);
    await request.delete(`${SUPABASE_URL}/rest/v1/recurring_bookings?venue_id=eq.${VENUE_ID}&customer_name=eq.${encodeURIComponent(FIJO_NAME)}`,
      { headers: { ...serviceHeaders(), Prefer: "return=minimal" } });
  }
  test.beforeAll(async ({ request }) => { await cleanup(request); });
  test.afterAll(async ({ request }) => { await cleanup(request); });

  test("alta desde el panel: cancha, día, hora, duración, nombre, celular, desde y hasta", async ({ page, request }) => {
    await page.goto(`/panel/complejos/${VENUE_ID}/mas`);
    await page.getByTestId("mas-fijos").click();
    await expect(page.getByRole("heading", { level: 1, name: "Turnos fijos" })).toBeVisible();
    await page.getByTestId("nuevo-fijo").click();
    await page.locator("#court_id").selectOption(COURT_2);
    await page.locator("#weekday").selectOption("3");
    await page.locator("#start_time").fill("21:30");
    await expect(page.locator("#duration_min")).toHaveValue("90");
    await page.locator("#name").fill(FIJO_NAME);
    await page.locator("#phone").fill("2622 000 444");
    await page.locator("#starts_on").fill(first);
    await page.locator("#ends_on").fill(last);
    await page.getByTestId("guardar-fijo").click();
    await expect(page.getByTestId("fijo-creado")).toBeVisible();
    await expect(page.getByTestId("fijo").filter({ hasText: FIJO_NAME })).toHaveAttribute("data-activo", "si");

    // Tres turnos comunes (los cobra la caja), con la serie anotada
    const res = await request.get(`${SUPABASE_URL}/rest/v1/bookings?venue_id=eq.${VENUE_ID}&customer_name=eq.${encodeURIComponent(FIJO_NAME)}&select=status,kind,recurring_id,price_total`, { headers: serviceHeaders() });
    const rows = await res.json() as { status: string; kind: string; recurring_id: string | null; price_total: number }[];
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r.kind).toBe("booking");
      expect(r.status).toBe("confirmed");
      expect(r.recurring_id).not.toBeNull();
    }
  });

  test("el público no puede reservar ese horario", async ({ request }) => {
    const [y, m, d] = first.split("-").map(Number);
    const start = new Date(Date.UTC(y, m - 1, d, 21 + 3, 30)).toISOString();
    const end = new Date(Date.UTC(y, m - 1, d, 23 + 3, 0)).toISOString();
    const res = await request.post(`${SUPABASE_URL}/rest/v1/rpc/create_booking`, {
      headers: serviceHeaders(),
      data: { p_court_id: COURT_2, p_venue_id: VENUE_ID, p_start: start, p_end: end, p_customer_name: "E2E Intruso", p_customer_phone: "2622000333" },
    });
    const body = await res.json() as { booking_id?: string; error?: string };
    expect(body.booking_id).toBeUndefined();
    await deleteTestBookings(request, ["E2E Intruso"]);
  });

  test("agenda: marca 'Fijo'; cancelar solo un día y después dar de baja la serie", async ({ page, request }) => {
    await page.goto(`/panel/complejos/${VENUE_ID}/agenda?fecha=${first}`);
    await page.getByRole("tab", { name: /^Cancha 2/ }).click();
    const card = page.getByTestId("booking-card").filter({ hasText: FIJO_NAME });
    await expect(card.getByTestId("badge-fijo")).toHaveText("Fijo");
    await card.getByRole("button").first().click();
    await page.getByRole("button", { name: /Cancelar solo este día/ }).click();
    await page.getByRole("button", { name: "Confirmar cancelación" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // La semana siguiente sigue estando
    await page.goto(`/panel/complejos/${VENUE_ID}/agenda?fecha=${second}`);
    await page.getByRole("tab", { name: /^Cancha 2/ }).click();
    const next = page.getByTestId("booking-card").filter({ hasText: FIJO_NAME });
    await expect(next).toHaveAttribute("data-estado", "confirmed");
    await next.getByRole("button").first().click();
    await page.getByTestId("baja-fijo").click();
    await page.getByTestId("baja-fijo-confirmar").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const res = await request.get(`${SUPABASE_URL}/rest/v1/bookings?venue_id=eq.${VENUE_ID}&customer_name=eq.${encodeURIComponent(FIJO_NAME)}&select=status&order=period`, { headers: serviceHeaders() });
    expect((await res.json() as { status: string }[]).map((r) => r.status)).toEqual(["cancelled", "cancelled", "cancelled"]);

    // Abrir la agenda no vuelve a crear los días cancelados (panel_recurring_topup)
    await page.goto(`/panel/complejos/${VENUE_ID}/agenda?fecha=${first}`);
    await page.goto(`/panel/complejos/${VENUE_ID}/fijos`);
    // Dada de baja desde la segunda semana: la serie termina el día anterior
    const [, m, d] = addDays(second, -1).split("-").map(Number);
    await expect(page.getByTestId("fijo").filter({ hasText: FIJO_NAME })).toContainText(`hasta`);
    await expect(page.getByTestId("fijo").filter({ hasText: FIJO_NAME })).toContainText(`${d}/${m}`);
    const again = await request.get(`${SUPABASE_URL}/rest/v1/bookings?venue_id=eq.${VENUE_ID}&customer_name=eq.${encodeURIComponent(FIJO_NAME)}&status=eq.confirmed&select=id`, { headers: serviceHeaders() });
    expect(await again.json()).toEqual([]);
  });
});

test.describe("torneos por deporte", () => {
  test("el formulario: Masculino · Femenino · Mixto; sin elegir deporte si el complejo solo tiene pádel", async ({ page }) => {
    await page.goto(`/panel/complejos/${VENUE_ID}/torneos/nuevo`);
    await expect(page.getByTestId("rama-mixto")).toBeVisible();
    await expect(page.locator('[data-testid^="deporte-"]')).toHaveCount(0);
    await page.getByTestId("rama-mixto").click();
    await page.getByTestId("cat-3").click();
    await expect(page.getByTestId("elegiste")).toHaveText("Elegiste: Mixto 3ª");
  });

  test("la base rechaza un torneo de fútbol en un complejo sin canchas de fútbol", async ({ request }) => {
    const token = await getOwnerToken(request);
    const res = await request.post(`${SUPABASE_URL}/rest/v1/rpc/panel_save_tournament_v2`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      data: {
        p_venue_id: VENUE_ID, p_id: null, p_sport: "futbol", p_name: "E2E Fútbol", p_rama: "masculino",
        p_cat_min: null, p_cat_max: null, p_team_size: 5, p_start_date: nextWeekday(6, 30), p_end_date: nextWeekday(6, 30),
        p_capacity: 8, p_price: 0,
      },
    });
    expect((await res.json() as { error?: string }).error).toBe("no_courts_for_sport");
  });
});
