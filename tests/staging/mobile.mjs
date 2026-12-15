import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const root = "http://localhost:3196";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
assert.equal(process.env.NEXT_PUBLIC_APP_URL, root);
const id = "b2c3d4e5-0000-0000-0000-000000000001";
const browser = await chromium.launch();
const newPage = () =>
  browser.newPage({
    baseURL: root,
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });

async function verify(page, url, label) {
  const response = await page.goto(url);
  assert.equal(response?.status(), 200, url);
  if (url.endsWith("ranking")) {
    await page
      .getByText("Femenino", { exact: true })
      .filter({ visible: true })
      .first()
      .click();
  }
  await page
    .getByText(label)
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: 10000 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    url,
  );
  console.log("OK", url);
}

// Ejecutar el día de la carga, antes de alterar las ventas o las reservas.
const labels = {
  agenda: "Ana Demo",
  stock: "Agua",
  caja: /6\.000/,
  torneos: "Copa del Valle",
  "torneos?tab=clases": "Iniciación",
  "torneos?tab=ranking": "Luz Demo",
};
try {
  const publicPage = await newPage();
  await verify(publicPage, "/tunuyan/padel/" + id, "Complejo Padelero Tunuyán");
  await publicPage.close();
  for (const [name, key, sections] of [
    ["dueno", "OWNER", Object.keys(labels)],
    ["agenda", "AGENDA", ["agenda"]],
    ["caja", "CAJA", ["caja", "stock"]],
  ]) {
    const page = await newPage();
    await page.goto("/login");
    await page.fill('[name="email"]', name + "@turnazo.test");
    await page.fill(
      '[name="password"]',
      process.env["E2E_" + key + "_PASSWORD"],
    );
    await page.getByRole("button", { name: /entrar/i }).click();
    await page.waitForURL(/\/panel/);
    console.log("OK", name);
    for (const section of sections) {
      const tomorrow =
        section === "agenda" &&
        new Date(Date.now() - 10800000).getUTCHours() >= 17;
      const date = tomorrow
        ? "?fecha=" + new Date(Date.now() + 75600000).toISOString().slice(0, 10)
        : "";
      await verify(
        page,
        "/panel/complejos/" + id + "/" + section + date,
        labels[section],
      );
    }
    await page.close();
  }
} finally {
  await browser.close();
}
