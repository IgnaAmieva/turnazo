import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { SUPABASE_URL } from "../local-only";
import { userCookies } from "./helpers";

test("alta móvil de un propietario nuevo: conserva datos, evita doble envío y queda pendiente", async ({ browser, baseURL }) => {
  const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const email = `alta-${randomUUID()}@turnazo.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  expect(error).toBeNull();
  const id = data.user!.id;
  const context = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 } });
  try {
    const { cookies, accessToken } = await userCookies(email, baseURL);
    const owner = createClient(SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
    expect((await owner.rpc("is_superadmin")).data).toBe(false);
    expect((await owner.rpc("auth_role")).data).toBe("owner");
    await context.addCookies(cookies);
    const page = await context.newPage();
    await page.goto("/panel/complejos/nuevo");
    await expect(page.locator(".leaflet-container")).toBeVisible();
    const fields = { name: "Club de prueba", address: "Calle de Prueba 123", phone: "2622000999",
      payment_alias: "club.prueba", payment_link: "https://example.org/pago" };
    for (const [key, value] of Object.entries(fields)) await page.locator(`input[name="${key}"]`).fill(value);
    await page.getByTestId("wa-editor").fill("Mensaje de prueba");
    const submit = page.getByRole("button", { name: "Crear complejo", exact: true });
    await submit.click();
    await expect(page.getByText("Marcá en el mapa dónde está el complejo.", { exact: true })).toBeVisible();
    for (const [key, value] of Object.entries(fields)) await expect(page.locator(`input[name="${key}"]`)).toHaveValue(value);
    await expect(page.getByTestId("wa-editor")).toHaveText("Mensaje de prueba");
    await page.locator(".leaflet-container").click();
    const lat = await page.locator('[name="lat"]').inputValue();
    expect(lat).not.toBe("");
    await page.locator('[name="payment_alias"]').fill("a".repeat(101));
    await submit.click();
    const alert = page.locator("form").getByRole("alert");
    await expect(alert).toContainText(/alias/i);
    await expect(alert).toBeFocused();
    await expect(page.locator('[name="lat"]')).toHaveValue(lat);
    await page.locator('[name="payment_alias"]').fill(fields.payment_alias);
    await page.locator('[name="payment_link"]').fill("https://example.org/" + "a".repeat(501));
    await submit.click();
    await expect(alert).toContainText(/link de pago/i);
    await page.locator('[name="payment_link"]').fill(fields.payment_link);
    await page.locator('[name="phone"]').fill("123 --- 45");
    await submit.click();
    await expect(alert).toContainText(/8 dígitos/);
    await expect(page.locator('[name="lat"]')).toHaveValue(lat);
    await page.locator('[name="phone"]').fill("+54 9 2622 000999");
    let submissions = 0;
    await page.route("**/panel/complejos/nuevo", async route => {
      if (route.request().method() === "POST") {
        submissions++;
        await new Promise(resolve => setTimeout(resolve, 350));
      }
      await route.continue();
    });
    await submit.evaluate((button: HTMLElement) => { button.click(); button.click(); });
    await expect(page.getByRole("button", { name: "Creando…" })).toBeDisabled();
    await expect(page.getByRole("status").filter({ hasText: "Complejo creado" })).toContainText(/pendiente de aprobación/i);
    await expect(page.getByTestId("mi-complejo")).toHaveCount(1);
    expect(submissions).toBe(1);
    const rows = await owner.from("venues")
      .select("name,status,phone,address,payment_alias,payment_link,whatsapp_template")
      .eq("owner_id", id);
    expect(rows.data).toEqual([{ ...fields, status: "pending", phone: "5492622000999", whatsapp_template: "Mensaje de prueba" }]);
    const anonymous = createClient(SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const visible = await anonymous.from("venues").select("id").eq("name", fields.name);
    expect(visible.error).toBeNull();
    expect(visible.data).toEqual([]);
  } finally {
    await context.close();
    await admin.from("venues").delete().eq("owner_id", id);
    await admin.auth.admin.deleteUser(id);
  }
});
