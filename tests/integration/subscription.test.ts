/**
 * Migración 030 + acciones de la suscripción, contra la base real y SOLO con
 * el complejo de prueba (VENUE_ID de los E2E, dueño dueno@turnazo.test).
 *
 * - La fila de la suscripción del complejo de prueba se guarda al empezar y se
 *   restaura al final; los pagos, avisos y auditoría que crea el test se borran.
 * - Mercado Pago está mockeado (fetch): nunca se llama a la API real.
 * - subscription_tick() es global: solo se corre si ningún otro complejo tiene
 *   algo que pasar en ese momento (si no, el test se saltea).
 * - Si la 030 todavía no está aplicada, todo el archivo se saltea.
 */
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);
const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);
const owner = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);

const VENUE = "b2c3d4e5-0000-0000-0000-000000000001";
const COURT = "c3d4e5f6-0000-0000-0000-000000000001";
const TAG = `test-030-${Date.now()}`;
const DAY = 24 * 3600 * 1000;

const current = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => current.client }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "localhost:3001" }) }));

import {
  activateSubscriptionAction, cancelSubscriptionAction, withdrawSubscriptionAction,
} from "@/app/actions/subscription";

const probe = await admin.from("venue_subscriptions").select("venue_id").limit(1);
const applied = !probe.error;

let snapshot: Record<string, unknown> | null = null;

/** Mercado Pago simulado: solo las llamadas a api.mercadopago.com; Supabase va a la red real. */
const realFetch = globalThis.fetch;
function mockMp(respond: (url: string, init: RequestInit) => Response) {
  const calls: [string, RequestInit][] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith("https://api.mercadopago.com")) return realFetch(input, init);
    calls.push([url, init]);
    return respond(url, init);
  });
  return calls;
}
const startedAt = new Date().toISOString();

async function sub() {
  const { data, error } = await admin.from("venue_subscriptions").select("*").eq("venue_id", VENUE).single();
  if (error) throw error;
  return data as Record<string, string | number | null>;
}
async function setSub(patch: Record<string, unknown>) {
  const { error } = await admin.from("venue_subscriptions").update(patch).eq("venue_id", VENUE);
  if (error) throw error;
  const { error: e2 } = await admin.rpc("_subscription_sync_hidden", { p_venue_id: VENUE });
  if (e2) throw e2;
}
async function hidden() {
  const { data } = await admin.from("venues").select("billing_hidden").eq("id", VENUE).single();
  return (data as { billing_hidden: boolean }).billing_hidden;
}

describe.skipIf(!applied)("suscripción (030) con el complejo de prueba", () => {
  beforeAll(async () => {
    const { data, error } = await admin.from("venue_subscriptions").select("*").eq("venue_id", VENUE).maybeSingle();
    if (error) throw error;
    snapshot = data;
    if (!snapshot) throw new Error("el complejo de prueba no tiene fila en venue_subscriptions (¿no estaba aprobado al aplicar la 030?)");
    const { error: e } = await owner.auth.signInWithPassword({
      email: "dueno@turnazo.test", password: process.env.E2E_OWNER_PASSWORD!,
    });
    if (e) throw e;
    current.client = owner;
  });

  afterAll(async () => {
    if (!snapshot) return;
    await admin.from("subscription_payments").delete().eq("venue_id", VENUE).gte("created_at", startedAt);
    await admin.from("notification_outbox").delete().eq("venue_id", VENUE).like("type", "subscription_%").gte("created_at", startedAt);
    await admin.from("audit_log").delete().eq("venue_id", VENUE).eq("entity", "subscription").gte("created_at", startedAt);
    const { venue_id: _v, created_at: _c, updated_at: _u, ...rest } = snapshot;
    await setSub(rest);
    expect(await hidden()).toBe(false);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("el complejo de prueba está en prueba y visible; el dueño ve su fila, anon no", async () => {
    await setSub({ status: "trial", paid_until: new Date(Date.now() + 30 * DAY).toISOString(), mp_preapproval_id: null, mp_preapproval_status: null, contracted_at: null, cancelled_at: null, cancel_reason: null, grace_ends_at: null });
    expect(await hidden()).toBe(false);
    const own = await owner.from("venue_subscriptions").select("status").eq("venue_id", VENUE).single();
    expect(own.data?.status).toBe("trial");
    const pub = await anon.from("venue_subscriptions").select("status").eq("venue_id", VENUE);
    expect(pub.data ?? []).toHaveLength(0);
  });

  it("cobro aprobado: +1 mes desde paid_until, activa; repetido no suma", async () => {
    const before = await sub();
    const args = { p_venue_id: VENUE, p_mp_payment_id: `${TAG}-ok`, p_status: "approved", p_amount: 40000 };
    const r1 = await admin.rpc("subscription_record_mp_payment", args);
    expect(r1.error).toBeNull();
    const after = await sub();
    expect(after.status).toBe("active");
    const expected = new Date(String(before.paid_until));
    expected.setUTCMonth(expected.getUTCMonth() + 1);
    expect(Math.abs(new Date(String(after.paid_until)).getTime() - expected.getTime())).toBeLessThan(2 * DAY);
    const r2 = await admin.rpc("subscription_record_mp_payment", args);
    expect((r2.data as { duplicate?: boolean }).duplicate).toBe(true);
    expect((await sub()).paid_until).toBe(after.paid_until);
  });

  it("cobro rechazado: queda en el historial y avisa al dueño", async () => {
    await admin.rpc("subscription_record_mp_payment", { p_venue_id: VENUE, p_mp_payment_id: `${TAG}-rej`, p_status: "rejected", p_amount: 40000 });
    const { data: pays } = await owner.from("subscription_payments").select("status").eq("mp_payment_id", `${TAG}-rej`);
    expect(pays?.[0]?.status).toBe("rejected");
    const { data: out } = await admin.from("notification_outbox").select("type").eq("venue_id", VENUE).eq("type", "subscription_payment_failed").gte("created_at", startedAt);
    expect(out?.length).toBeGreaterThan(0);
  });

  it("vencida: se oculta de lo público y no acepta reservas nuevas; un pago la vuelve a mostrar", async () => {
    await setSub({ status: "expired", paid_until: new Date(Date.now() - 10 * DAY).toISOString() });
    expect(await hidden()).toBe(true);
    const pub = await anon.from("venues").select("id").eq("id", VENUE);
    expect(pub.data ?? []).toHaveLength(0);
    const courts = await anon.from("courts").select("id").eq("id", COURT);
    expect(courts.data ?? []).toHaveLength(0);

    const start = new Date(Date.now() + 5 * DAY);
    const ins = await admin.from("bookings").insert({
      venue_id: VENUE, court_id: COURT, kind: "booking",
      period: `[${start.toISOString()},${new Date(start.getTime() + 90 * 60_000).toISOString()})`,
      customer_name: "E2E Sub 030", customer_phone: "5492622000030",
    });
    expect(ins.error?.message).toContain("venue_unavailable");

    await admin.rpc("subscription_record_mp_payment", { p_venue_id: VENUE, p_mp_payment_id: `${TAG}-back`, p_status: "approved", p_amount: 40000 });
    const s = await sub();
    expect(s.status).toBe("active");
    expect(new Date(String(s.paid_until)).getTime()).toBeGreaterThan(Date.now() + 25 * DAY);
    expect(await hidden()).toBe(false);
  });

  it("un dueño no puede usar las funciones del superadmin", async () => {
    const r = await owner.rpc("superadmin_subscriptions");
    expect(r.error?.code).toBe("42501");
    const c = await owner.rpc("superadmin_subscription_credit", { p_venue_id: VENUE, p_kind: "gift", p_months: 12 });
    expect(c.error?.code).toBe("42501");
  });

  it("anon no puede llamar a las funciones del webhook", async () => {
    const r = await anon.rpc("subscription_record_mp_payment", { p_venue_id: VENUE, p_mp_payment_id: `${TAG}-anon`, p_status: "approved", p_amount: 1 });
    expect(r.error).not.toBeNull();
  });

  it("acción Activar: crea la preaprobación en MP (mockeado) con start_date = fin de lo cubierto", async () => {
    await setSub({ status: "trial", paid_until: new Date(Date.now() + 20 * DAY).toISOString(), mp_preapproval_id: null, mp_preapproval_status: null });
    vi.stubEnv("MP_PLATFORM_ACCESS_TOKEN", "APP_USR-test");
    const calls = mockMp(() => new Response(JSON.stringify({ id: `${TAG}-pre`, init_point: "https://mp.test/checkout" }), { status: 201 }));
    const fd = new FormData();
    fd.set("payer_email", "dueno@turnazo.test");
    const r = await activateSubscriptionAction(VENUE, {}, fd);
    vi.unstubAllGlobals();
    expect(r).toEqual({ ok: true, redirectUrl: "https://mp.test/checkout" });
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("https://api.mercadopago.com/preapproval");
    const body = JSON.parse(calls[0][1].body as string);
    expect(body.external_reference).toBe(VENUE);
    expect(body.auto_recurring.transaction_amount).toBe(40000);
    expect(new Date(body.auto_recurring.start_date).getTime()).toBeGreaterThan(Date.now() + 19 * DAY);
  });

  it("acción Activar sin token de plataforma: mensaje claro, no llama a MP", async () => {
    vi.stubEnv("MP_PLATFORM_ACCESS_TOKEN", "");
    const fd = new FormData();
    fd.set("payer_email", "dueno@turnazo.test");
    const r = await activateSubscriptionAction(VENUE, {}, fd);
    expect(r.error).toMatch(/todavía no está habilitado/);
  });

  it("webhook: preaprobación autorizada fija contracted_at", async () => {
    const r = await admin.rpc("subscription_set_preapproval", { p_venue_id: VENUE, p_preapproval_id: `${TAG}-pre`, p_mp_status: "authorized" });
    expect(r.error).toBeNull();
    const s = await sub();
    expect(s.mp_preapproval_status).toBe("authorized");
    expect(s.contracted_at).not.toBeNull();
  });

  it("acción Arrepentimiento: cancela en MP, da de baja, devuelve lo cobrado y recorta lo cubierto", async () => {
    await admin.rpc("subscription_record_mp_payment", { p_venue_id: VENUE, p_mp_payment_id: `${TAG}-wd`, p_status: "approved", p_amount: 40000 });
    vi.stubEnv("MP_PLATFORM_ACCESS_TOKEN", "APP_USR-test");
    const calls = mockMp(() => new Response("{}", { status: 200 }));
    const r = await withdrawSubscriptionAction(VENUE, {}, new FormData());
    vi.unstubAllGlobals();
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Te devolvemos \$40\.000/);
    expect(calls.some(([u, i]) => u.endsWith(`/preapproval/${TAG}-pre`) && i.method === "PUT")).toBe(true);
    expect(calls.some(([u]) => u.endsWith(`/v1/payments/${TAG}-wd/refunds`))).toBe(true);
    const s = await sub();
    expect(s.status).toBe("cancelled");
    expect(s.cancel_reason).toBe("withdrawal");
    const { data: pay } = await admin.from("subscription_payments").select("status").eq("mp_payment_id", `${TAG}-wd`).single();
    expect(pay?.status).toBe("refunded");
  });

  it("acción Dar de baja: sigue visible hasta paid_until; segunda vez avisa", async () => {
    await setSub({ status: "active", paid_until: new Date(Date.now() + 15 * DAY).toISOString(), mp_preapproval_id: null, mp_preapproval_status: null, cancelled_at: null, cancel_reason: null });
    const r = await cancelSubscriptionAction(VENUE, {}, new FormData());
    expect(r.ok).toBe(true);
    expect((await sub()).status).toBe("cancelled");
    expect(await hidden()).toBe(false);
    const again = await cancelSubscriptionAction(VENUE, {}, new FormData());
    expect(again.error).toBeTruthy();
  });

  it("subscription_tick: gracia → vencida (solo si ningún otro complejo tiene algo que pasar)", async () => {
    const now = new Date().toISOString();
    const in8 = new Date(Date.now() + 8 * DAY).toISOString();
    const { data: others } = await admin.from("venue_subscriptions").select("venue_id, status, paid_until, grace_ends_at")
      .neq("venue_id", VENUE).or(`and(status.in.(trial,active,cancelled),paid_until.lte.${in8}),and(status.eq.grace,grace_ends_at.lte.${now})`);
    if ((others ?? []).length > 0) {
      console.warn("[test 030] tick salteado: hay otros complejos con transiciones pendientes");
      return;
    }
    await setSub({ status: "grace", paid_until: new Date(Date.now() - 8 * DAY).toISOString(), grace_ends_at: new Date(Date.now() - DAY).toISOString(), cancelled_at: null, cancel_reason: null });
    const r = await admin.rpc("subscription_tick");
    expect(r.error).toBeNull();
    expect((await sub()).status).toBe("expired");
    expect(await hidden()).toBe(true);
  });
});
