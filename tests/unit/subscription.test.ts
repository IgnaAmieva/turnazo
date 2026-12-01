/**
 * Suscripción del complejo (030): lógica pura de la pantalla y de /admin,
 * cliente de MP (fetch mockeado, nunca llama a la API real), procesamiento
 * de avisos del webhook (MP y base mockeados) y textos de los push.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  subscriptionView, preapprovalStartDate, paymentColumn, formatArs, type SubscriptionRow,
} from "@/lib/subscription";
import {
  buildPreapprovalBody, createPreapproval, getPreapproval, cancelPreapproval,
  getAuthorizedPayment, parseAuthorizedPayment, refundPlatformPayment, updatePreapprovalAmount,
} from "@/lib/mp/subscriptions";
import { MP_API_BASE } from "@/lib/mp/orders";
import { buildPushPayload } from "@/lib/push";

vi.mock("@/lib/push", async (orig) => ({
  ...(await orig<typeof import("@/lib/push")>()),
  triggerPushSend: vi.fn(async () => {}),
}));

const NOW = new Date("2026-12-01T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const VENUE = "b2c3d4e5-0000-0000-0000-000000000001";

function row(over: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    status: "trial", price_ars: 40000,
    trial_ends_at: iso(20 * DAY), paid_until: iso(20 * DAY), grace_ends_at: null,
    contracted_at: null, mp_preapproval_id: null, mp_preapproval_status: null,
    ...over,
  };
}

describe("subscriptionView", () => {
  it("prueba: días que quedan, se puede activar y dar de baja, sin arrepentimiento", () => {
    const v = subscriptionView(row({ paid_until: iso(20 * DAY - 3600_000) }), NOW);
    expect(v.trialDaysLeft).toBe(20);
    expect(v.canActivate).toBe(true);
    expect(v.canCancel).toBe(true);
    expect(v.canWithdraw).toBe(false);
    expect(v.nextChargeAt).toBeNull();
    expect(v.hidden).toBe(false);
  });

  it("prueba con suscripción autorizada: próximo cobro = fin de la prueba; arrepentimiento 10 días", () => {
    const v = subscriptionView(row({
      mp_preapproval_id: "pre1", mp_preapproval_status: "authorized", contracted_at: iso(-2 * DAY),
    }), NOW);
    expect(v.canActivate).toBe(false);
    expect(v.nextChargeAt).toBe(iso(20 * DAY));
    expect(v.canWithdraw).toBe(true);
    expect(v.withdrawUntil).toBe(iso(8 * DAY));
  });

  it("arrepentimiento vence a los 10 días corridos", () => {
    const v = subscriptionView(row({ status: "active", mp_preapproval_status: "authorized", contracted_at: iso(-10 * DAY - 1000) }), NOW);
    expect(v.canWithdraw).toBe(false);
    expect(v.withdrawUntil).toBeNull();
  });

  it("gracia: visible hasta grace_ends_at", () => {
    const v = subscriptionView(row({ status: "grace", paid_until: iso(-2 * DAY), grace_ends_at: iso(5 * DAY), mp_preapproval_status: "authorized" }), NOW);
    expect(v.visibleUntil).toBe(iso(5 * DAY));
    expect(v.hidden).toBe(false);
    expect(v.canCancel).toBe(true);
  });

  it("vencida: oculta, se puede activar, no dar de baja", () => {
    const v = subscriptionView(row({ status: "expired", paid_until: iso(-10 * DAY), mp_preapproval_status: "cancelled" }), NOW);
    expect(v.hidden).toBe(true);
    expect(v.canActivate).toBe(true);
    expect(v.canCancel).toBe(false);
    expect(v.nextChargeAt).toBeNull();
  });

  it("baja: visible hasta paid_until, después oculta; se puede volver a activar", () => {
    const before = subscriptionView(row({ status: "cancelled", paid_until: iso(3 * DAY), mp_preapproval_status: "cancelled" }), NOW);
    expect(before.hidden).toBe(false);
    expect(before.visibleUntil).toBe(iso(3 * DAY));
    expect(before.canActivate).toBe(true);
    expect(before.canCancel).toBe(false);
    const after = subscriptionView(row({ status: "cancelled", paid_until: iso(-1000) }), NOW);
    expect(after.hidden).toBe(true);
  });
});

describe("preapprovalStartDate", () => {
  it("con prueba o meses por delante: el primer cobro es al terminar lo cubierto", () => {
    expect(preapprovalStartDate(iso(5 * DAY), NOW)).toBe(iso(5 * DAY));
  });
  it("ya vencido o falta menos de una hora: sin fecha (MP cobra al autorizar)", () => {
    expect(preapprovalStartDate(iso(-DAY), NOW)).toBeNull();
    expect(preapprovalStartDate(iso(30 * 60_000), NOW)).toBeNull();
  });
});

describe("paymentColumn (/admin)", () => {
  const base = { paid_until: iso(10 * DAY), grace_ends_at: null, billing_hidden: false, mp_subscribed: false, price_ars: 40000 };
  it("sin fila", () => {
    expect(paymentColumn(null).label).toBe("Sin suscripción");
  });
  it("prueba con fecha, débito en MP y precio distinto", () => {
    const c = paymentColumn({ ...base, status: "trial", mp_subscribed: true, price_ars: 45000 });
    expect(c.label).toBe("Prueba gratis");
    expect(c.detail).toMatch(/^hasta el \d+\/\d+ · débito en MP · \$45\.000$/);
  });
  it("gracia y vencida", () => {
    expect(paymentColumn({ ...base, status: "grace", grace_ends_at: iso(3 * DAY) }).detail).toMatch(/^se oculta el /);
    const exp = paymentColumn({ ...base, status: "expired", billing_hidden: true });
    expect(exp.label).toBe("Vencida");
    expect(exp.detail).toBe("oculto");
  });
});

describe("formatArs", () => {
  it("miles con punto", () => expect(formatArs(40000)).toBe("$40.000"));
});

// ---------------------------------------------------------------------------
// Cliente de MP
// ---------------------------------------------------------------------------

const fetchMock = vi.fn();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("MP_PLATFORM_ACCESS_TOKEN", "APP_USR-platform");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("preaprobación", () => {
  const input = {
    venueId: VENUE, venueName: "Complejo E2E", payerEmail: "dueno@test.com",
    amount: 40000, startDate: iso(20 * DAY), backUrl: "https://x.test/panel/complejos/v/suscripcion",
  };

  it("body: mensual en ARS, external_reference = complejo, start_date = fin de la prueba", () => {
    const b = buildPreapprovalBody(input);
    expect(b).toMatchObject({
      external_reference: VENUE, payer_email: "dueno@test.com", status: "pending",
      auto_recurring: { frequency: 1, frequency_type: "months", start_date: iso(20 * DAY), transaction_amount: 40000, currency_id: "ARS" },
    });
    expect(b.reason).toBe("Depoturnos · Complejo E2E");
    expect("start_date" in buildPreapprovalBody({ ...input, startDate: null }).auto_recurring).toBe(false);
  });

  it("create: POST con el token de plataforma; devuelve id e init_point", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { id: "pre1", init_point: "https://mp.test/checkout?preapproval_id=pre1", status: "pending" }));
    const r = await createPreapproval(input);
    expect(r).toEqual({ ok: true, id: "pre1", initPoint: "https://mp.test/checkout?preapproval_id=pre1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${MP_API_BASE}/preapproval`);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer APP_USR-platform");
  });

  it("sin MP_PLATFORM_ACCESS_TOKEN no llama a MP", async () => {
    vi.stubEnv("MP_PLATFORM_ACCESS_TOKEN", "");
    const r = await createPreapproval(input);
    expect(r).toMatchObject({ ok: false, code: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("error de MP: código y estado", async () => {
    fetchMock.mockResolvedValueOnce(json(400, { message: "bad", cause: [{ code: "invalid_payer_email", description: "x" }] }));
    const r = await createPreapproval(input);
    expect(r).toMatchObject({ ok: false, status: 400, code: "invalid_payer_email" });
  });

  it("get: external_reference numérico o string se normaliza a string", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: "pre1", status: "authorized", external_reference: VENUE }));
    expect(await getPreapproval("pre1")).toEqual({ ok: true, preapproval: { id: "pre1", status: "authorized", venueId: VENUE } });
    fetchMock.mockResolvedValueOnce(json(200, { id: "pre2", status: "pending", external_reference: 123 }));
    const r = await getPreapproval("pre2");
    expect(r.ok && r.preapproval.venueId).toBe("123");
  });

  it("cancel y cambio de monto: PUT", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    await cancelPreapproval("pre1");
    await updatePreapprovalAmount("pre1", 45000);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ auto_recurring: { transaction_amount: 45000, currency_id: "ARS" } });
  });
});

describe("cobros mensuales", () => {
  it("parse: payment.id/status, monto string → número, raw sin datos del pagador", () => {
    const p = parseAuthorizedPayment({
      id: 6114264375, preapproval_id: "pre1", external_reference: VENUE, transaction_amount: "40000.00",
      status: "processed", payer: { email: "x@y" }, payment: { id: 19951521071, status: "approved", status_detail: "accredited" },
    }, "fallback");
    expect(p).toMatchObject({ id: "6114264375", preapprovalId: "pre1", venueId: VENUE, amount: 40000, paymentId: "19951521071", paymentStatus: "approved" });
    expect(JSON.stringify(p.raw)).not.toContain("x@y");
  });

  it("sin pago todavía (programado)", () => {
    const p = parseAuthorizedPayment({ id: 1, status: "scheduled" }, "1");
    expect(p.paymentId).toBeNull();
    expect(p.paymentStatus).toBeNull();
  });

  it("refund: idempotente por id de pago", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { id: 9 }));
    expect(await refundPlatformPayment("777")).toEqual({ ok: true, alreadyRefunded: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${MP_API_BASE}/v1/payments/777/refunds`);
    expect(init.headers["X-Idempotency-Key"]).toBe("sub-refund-777");
  });

  it("get authorized payment: GET /authorized_payments/{id}", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: 5, payment: { id: 6, status: "rejected" } }));
    const r = await getAuthorizedPayment("5");
    expect(fetchMock.mock.calls[0][0]).toBe(`${MP_API_BASE}/authorized_payments/5`);
    expect(r.ok && r.payment.paymentStatus).toBe("rejected");
  });
});

// ---------------------------------------------------------------------------
// Webhook: procesamiento de los avisos de suscripción (base mockeada)
// ---------------------------------------------------------------------------

function fakeAdmin(rpcResult: Record<string, unknown>, lookupVenue: string | null = null) {
  const rpc = vi.fn(async () => ({ data: rpcResult, error: null }));
  const maybeSingle = vi.fn(async () => ({ data: lookupVenue ? { venue_id: lookupVenue } : null, error: null }));
  const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }));
  return { client: { rpc, from } as never, rpc, from };
}

describe("processSubscriptionEvent", () => {
  it("preaprobación autorizada → subscription_set_preapproval con el estado de MP", async () => {
    const { processSubscriptionEvent } = await import("@/lib/mp/process-subscription");
    fetchMock.mockResolvedValueOnce(json(200, { id: "pre1", status: "authorized", external_reference: VENUE }));
    const admin = fakeAdmin({ ok: true });
    const r = await processSubscriptionEvent("subscription_preapproval", "pre1", admin.client);
    expect(r).toEqual({ outcome: "processed", detail: "authorized" });
    expect(admin.rpc).toHaveBeenCalledWith("subscription_set_preapproval", { p_venue_id: VENUE, p_preapproval_id: "pre1", p_mp_status: "authorized" });
  });

  it("segunda suscripción autorizada (doble clic) → se cancela en MP", async () => {
    const { processSubscriptionEvent } = await import("@/lib/mp/process-subscription");
    fetchMock
      .mockResolvedValueOnce(json(200, { id: "pre2", status: "authorized", external_reference: VENUE }))
      .mockResolvedValueOnce(json(200, {}));
    const admin = fakeAdmin({ error: "already_subscribed" });
    const r = await processSubscriptionEvent("subscription_preapproval", "pre2", admin.client);
    expect(r.detail).toBe("duplicate_cancelled");
    expect(fetchMock.mock.calls[1][0]).toBe(`${MP_API_BASE}/preapproval/pre2`);
    expect(fetchMock.mock.calls[1][1].method).toBe("PUT");
  });

  it("cobro aprobado → subscription_record_mp_payment con el id del pago real", async () => {
    const { processSubscriptionEvent } = await import("@/lib/mp/process-subscription");
    fetchMock.mockResolvedValueOnce(json(200, {
      id: 55, preapproval_id: "pre1", external_reference: VENUE, transaction_amount: 40000,
      payment: { id: 999, status: "approved" },
    }));
    const admin = fakeAdmin({ ok: true });
    const r = await processSubscriptionEvent("subscription_authorized_payment", "55", admin.client);
    expect(r).toEqual({ outcome: "processed", detail: "approved" });
    expect(admin.rpc).toHaveBeenCalledWith("subscription_record_mp_payment", expect.objectContaining({
      p_venue_id: VENUE, p_mp_payment_id: "999", p_status: "approved", p_amount: 40000,
    }));
  });

  it("cobro sin external_reference: busca el complejo por la preaprobación", async () => {
    const { processSubscriptionEvent } = await import("@/lib/mp/process-subscription");
    fetchMock.mockResolvedValueOnce(json(200, { id: 56, preapproval_id: "pre1", payment: { id: 1000, status: "rejected" } }));
    const admin = fakeAdmin({ ok: true }, VENUE);
    const r = await processSubscriptionEvent("subscription_authorized_payment", "56", admin.client);
    expect(r.outcome).toBe("processed");
    expect(admin.from).toHaveBeenCalledWith("venue_subscriptions");
  });

  it("cobro todavía en proceso → se ignora sin tocar la base", async () => {
    const { processSubscriptionEvent } = await import("@/lib/mp/process-subscription");
    fetchMock.mockResolvedValueOnce(json(200, { id: 57, external_reference: VENUE, payment: { id: 1001, status: "in_process" } }));
    const admin = fakeAdmin({ ok: true });
    const r = await processSubscriptionEvent("subscription_authorized_payment", "57", admin.client);
    expect(r).toEqual({ outcome: "ignored", detail: "payment_in_process" });
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it("cobro que MP todavía no muestra (404 a los 2 s del débito) → reintenta y lo registra", async () => {
    const { processSubscriptionEvent, AUTHORIZED_PAYMENT_RETRY_MS } = await import("@/lib/mp/process-subscription");
    fetchMock
      .mockResolvedValueOnce(json(404, { message: "not found" }))
      .mockResolvedValueOnce(json(200, { id: 58, preapproval_id: "pre1", external_reference: VENUE, transaction_amount: 100, payment: { id: 1002, status: "approved" } }));
    const admin = fakeAdmin({ ok: true });
    const waits: number[] = [];
    const r = await processSubscriptionEvent("subscription_authorized_payment", "58", admin.client, async (ms) => { waits.push(ms); });
    expect(r).toEqual({ outcome: "processed", detail: "approved" });
    expect(waits).toEqual([AUTHORIZED_PAYMENT_RETRY_MS[0]]);
    expect(admin.rpc).toHaveBeenCalledWith("subscription_record_mp_payment", expect.objectContaining({ p_mp_payment_id: "1002", p_amount: 100 }));
  });

  it("404 que no se resuelve → error después de los reintentos (MP vuelve a avisar)", async () => {
    const { processSubscriptionEvent, AUTHORIZED_PAYMENT_RETRY_MS } = await import("@/lib/mp/process-subscription");
    for (let i = 0; i <= AUTHORIZED_PAYMENT_RETRY_MS.length; i++) fetchMock.mockResolvedValueOnce(json(404, { message: "not found" }));
    const admin = fakeAdmin({ ok: true });
    const waits: number[] = [];
    const r = await processSubscriptionEvent("subscription_authorized_payment", "59", admin.client, async (ms) => { waits.push(ms); });
    expect(r.outcome).toBe("error");
    expect(waits).toEqual(AUTHORIZED_PAYMENT_RETRY_MS);
    expect(fetchMock).toHaveBeenCalledTimes(AUTHORIZED_PAYMENT_RETRY_MS.length + 1);
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it("otro error de MP (500) no se reintenta acá", async () => {
    const { processSubscriptionEvent } = await import("@/lib/mp/process-subscription");
    fetchMock.mockResolvedValueOnce(json(500, {}));
    const admin = fakeAdmin({ ok: true });
    const waits: number[] = [];
    const r = await processSubscriptionEvent("subscription_authorized_payment", "60", admin.client, async (ms) => { waits.push(ms); });
    expect(r.outcome).toBe("error");
    expect(waits).toEqual([]);
  });

  it("MP caído → error (el webhook responde 500 y MP reintenta)", async () => {
    const { processSubscriptionEvent } = await import("@/lib/mp/process-subscription");
    fetchMock.mockResolvedValueOnce(json(500, {}));
    const admin = fakeAdmin({ ok: true });
    const r = await processSubscriptionEvent("subscription_preapproval", "pre1", admin.client);
    expect(r.outcome).toBe("error");
  });
});

describe("push de la suscripción", () => {
  it.each([
    ["subscription_trial_7d", /7 días/],
    ["subscription_trial_1d", /1 día/],
    ["subscription_payment_failed", /medio de pago/],
    ["subscription_grace", /deja de mostrarse el \d+\/\d+/],
    ["subscription_expired", /reservas siguen en pie/],
  ])("%s", (type, re) => {
    const p = buildPushPayload(type, { venue_name: "Complejo E2E", grace_ends_at: iso(7 * DAY) });
    expect(p.body).toMatch(/Complejo E2E/);
    expect(p.body).toMatch(re);
    expect(p.url).toBe("/panel/complejos");
  });
});
