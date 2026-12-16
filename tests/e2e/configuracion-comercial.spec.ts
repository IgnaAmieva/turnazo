import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, VENUE_ID, COURT_ID, VENUE_PATH, slotParams, nextWeekday, deleteTestBookings, deleteTestOutboxRows } from "./helpers";

const base = "/panel/complejos/" + VENUE_ID;
test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

test("duplicar cancha carga días y precios y permite modificarlos", async ({ page }) => {
  const db = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const name = "E2E Duplicada " + Date.now();
  await page.goto(base + "/canchas");
  await page.getByRole("link", { name: "Duplicar cancha" }).first().click();
  await expect(page.locator("#court-name")).toHaveValue(/Copia de/);
  await page.locator("#court-name").fill(name);
  await expect(page.locator('input[name="hours"]')).not.toHaveValue("[]");
  await expect(page.locator('input[name="prices"]')).not.toHaveValue("[]");
  await page.locator('input[type=number]').last().fill("4300");
  try {
    await page.getByRole("button", { name: "Guardar cancha" }).click();
    await page.waitForURL(/canchas\/[a-f0-9-]{36}$/, { timeout: 12000 });
    const { data, error } = await db.from("courts").select("id,court_hours(weekday),court_prices(price),bookings!bookings_court_id_fkey(id)")
      .eq("venue_id", VENUE_ID).eq("name", name).single();
    expect(error).toBeNull();
    expect(data?.court_hours).toHaveLength(7);
    expect(data?.court_prices).toContainEqual({ price: 4300 });
    expect(data?.bookings).toEqual([]);
  } finally {
    await db.from("courts").delete().eq("venue_id", VENUE_ID).eq("name", name);
  }
});

test("Georef: debounce, resultados obsoletos, confirmación, error y corrección manual", async ({ page }) => {
  const requests: URL[] = [];
  await page.route("https://apis.datos.gob.ar/**", async route => {
    const url = new URL(route.request().url());
    requests.push(url);
    const city = url.searchParams.get("localidad");
    if (city === "Error") return route.abort();
    if (city === "Lento") await new Promise(resolve => setTimeout(resolve, 2000));
    const row = { nomenclatura: "Calle 200 " + city, ubicacion: { lat: -33.5, lon: -69 } };
    await route.fulfill({ headers: { "access-control-allow-origin": "*" },
      json: { direcciones: city === "Nada" ? [] : city === "Doble" ? [row, { ...row, nomenclatura: "Otra" }] : [row] } });
  });
  await page.goto("/panel/complejos/nuevo");
  const city = page.getByLabel("Localidad", { exact: true });
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await page.locator('[name="address"]').fill("Calle 200");
  await page.getByLabel("Provincia").fill("Mendoza");
  await city.fill("Lento");
  await expect.poll(() => requests.length).toBe(1);
  await city.fill("Cambio");
  await city.fill("Doble");
  await expect(page.getByText("Otra", { exact:true })).toBeVisible();
  await expect(page.locator('[name="lat"]')).toHaveValue("");
  expect(requests.length).toBe(2);
  expect(requests[1].searchParams.get("provincia")).toBe("Mendoza");
  await page.getByText("Calle 200 Doble").click();
  await expect(page.locator('[name="lat"]')).toHaveValue("-33.5");
  await city.fill("Nada");
  await expect(page.getByText(/Sin coincidencias/)).toBeVisible();
  await expect(page.locator('[name="lat"]')).toHaveValue("");
  await city.fill("Error");
  await expect(page.getByText(/No pudimos buscar/)).toBeVisible();
  await page.locator(".leaflet-container").click({ position: { x: 120, y: 80 } });
  await expect(page.locator('[name="lat"]')).not.toHaveValue("");
  await expect(page.locator('[name="address"]')).toHaveValue("Calle 200");
  await page.goto(base);
  await page.getByLabel("Localidad", { exact: true }).fill("Valida");
  await page.getByText("Calle 200 Valida").click();
  await expect(page.locator('[name="lng"]')).toHaveValue("-69");
});

test("invitado conserva horario, reserva una vez y cancela con su enlace privado", async ({ browser, request, baseURL }) => {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 }, storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  const name = "E2E Invitado móvil";
  const db = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  await deleteTestBookings(request, [name]);
  try {
    const when = slotParams(nextWeekday(1, 12), 11, 90);
    const path = VENUE_PATH + "/reservar?" + new URLSearchParams({ cancha: COURT_ID, ...when });
    await page.goto(path);
    await expect(page.getByRole("link", { name: "Iniciar sesión" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Crear cuenta", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Reservar sin cuenta" }).click();
    expect(new URL(page.url()).searchParams.get("inicio")).toBe(when.inicio);
    await page.locator('[name="customer_name"]').fill(name);
    await page.locator('[name="customer_phone"]').fill("2622 999999");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();
    await page.waitForURL(/\/turnos\/[a-f0-9]+/);
    const rows = await db.from("bookings").select("player_id,status").eq("court_id",COURT_ID).eq("customer_name",name);
    expect(rows.data).toEqual([{ player_id:null, status:"confirmed" }]);
    await expect(page.getByText(/Abonado:.*Saldo:/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Enviar reserva por WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/549/);
    await page.getByRole("button", { name: /cancelar turno/i }).click();
    await expect(page.getByText(/este turno fue cancelado/i)).toBeVisible();
  } finally {
    await ctx.close();
    await deleteTestBookings(request, [name]);
    await deleteTestOutboxRows(request);
  }
});

test("PWA simulada con altura reducida permite llegar a Guardar", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", {value:true}));
  await page.goto(base + "/fijos/nuevo");
  await page.setViewportSize({width:375,height:360});
  await page.getByTestId("form-fijo").locator("input[type=time]").focus();
  await page.getByTestId("guardar-fijo").click({trial:true});
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
});
