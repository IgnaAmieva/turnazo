/**
 * Mercado Pago — Suscripciones sin plan (preapproval), cobradas a la cuenta de
 * la plataforma con MP_PLATFORM_ACCESS_TOKEN (no con los tokens OAuth de los dueños).
 *
 * Referencia oficial (leída 2026-11-30):
 *   POST /preapproval        reason, external_reference, payer_email (oblig.),
 *                            auto_recurring { frequency, frequency_type,
 *                            start_date, transaction_amount, currency_id },
 *                            back_url, status. Respuesta: id, status, init_point.
 *   GET  /preapproval/{id}   id, status, external_reference, next_payment_date…
 *   PUT  /preapproval/{id}   status / auto_recurring.transaction_amount.
 *   GET  /authorized_payments/{id}
 *                            id, preapproval_id, external_reference, status,
 *                            transaction_amount, payment { id, status, status_detail }.
 *   POST /v1/payments/{id}/refunds  (X-Idempotency-Key)
 * Los ejemplos de la documentación mezclan string y número en
 * external_reference y transaction_amount: se normalizan acá.
 *
 * Nunca se loguea el token ni el body completo.
 */
import { MP_API_BASE } from "@/lib/mp/orders";

export type MpSubError = { ok: false; status: number; code: string; message: string };

export function platformToken(): string | null {
  const t = process.env.MP_PLATFORM_ACCESS_TOKEN;
  return t && t.trim() ? t.trim() : null;
}

async function mpSubRequest(
  method: "GET" | "POST" | "PUT",
  path: string,
  opts: { body?: unknown; idempotencyKey?: string } = {},
): Promise<{ ok: true; data: Record<string, unknown> } | MpSubError> {
  const token = platformToken();
  if (!token) return { ok: false, status: 0, code: "not_configured", message: "falta MP_PLATFORM_ACCESS_TOKEN" };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (opts.idempotencyKey) headers["X-Idempotency-Key"] = opts.idempotencyKey;

  let res: Response;
  try {
    res = await fetch(`${MP_API_BASE}${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch (err) {
    return { ok: false, status: 0, code: "network_error", message: err instanceof Error ? err.message : "fetch failed" };
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const cause = data.cause as { code?: string; description?: string }[] | undefined;
    return {
      ok: false,
      status: res.status,
      code: String(cause?.[0]?.code ?? data.error ?? data.code ?? "mp_error"),
      message: String(cause?.[0]?.description ?? data.message ?? "unknown"),
    };
  }
  return { ok: true, data };
}

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------------------
// Preaprobación
// ---------------------------------------------------------------------------

export type CreatePreapprovalInput = {
  venueId: string;
  venueName: string;
  payerEmail: string;
  amount: number;
  /** ISO; null = MP cobra al autorizar */
  startDate: string | null;
  backUrl: string;
};

export function buildPreapprovalBody(input: CreatePreapprovalInput) {
  return {
    reason: `Depoturnos · ${input.venueName}`.slice(0, 120),
    external_reference: input.venueId,
    payer_email: input.payerEmail,
    back_url: input.backUrl,
    status: "pending",
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      ...(input.startDate ? { start_date: input.startDate } : {}),
      transaction_amount: Math.round(input.amount * 100) / 100,
      currency_id: "ARS",
    },
  };
}

export async function createPreapproval(
  input: CreatePreapprovalInput,
): Promise<{ ok: true; id: string; initPoint: string } | MpSubError> {
  const r = await mpSubRequest("POST", "/preapproval", { body: buildPreapprovalBody(input) });
  if (!r.ok) return r;
  const id = str(r.data.id);
  const initPoint = str(r.data.init_point);
  if (!id || !initPoint) return { ok: false, status: 200, code: "bad_response", message: "sin id o init_point" };
  return { ok: true, id, initPoint };
}

export type Preapproval = { id: string; status: string; venueId: string | null };

export async function getPreapproval(id: string): Promise<{ ok: true; preapproval: Preapproval } | MpSubError> {
  const r = await mpSubRequest("GET", `/preapproval/${encodeURIComponent(id)}`);
  if (!r.ok) return r;
  return {
    ok: true,
    preapproval: {
      id: str(r.data.id) ?? id,
      status: str(r.data.status) ?? "unknown",
      venueId: str(r.data.external_reference),
    },
  };
}

export async function cancelPreapproval(id: string): Promise<{ ok: true } | MpSubError> {
  const r = await mpSubRequest("PUT", `/preapproval/${encodeURIComponent(id)}`, { body: { status: "cancelled" } });
  return r.ok ? { ok: true } : r;
}

export async function updatePreapprovalAmount(id: string, amount: number): Promise<{ ok: true } | MpSubError> {
  const r = await mpSubRequest("PUT", `/preapproval/${encodeURIComponent(id)}`, {
    body: { auto_recurring: { transaction_amount: Math.round(amount * 100) / 100, currency_id: "ARS" } },
  });
  return r.ok ? { ok: true } : r;
}

// ---------------------------------------------------------------------------
// Cobros mensuales
// ---------------------------------------------------------------------------

export type AuthorizedPayment = {
  id: string;
  preapprovalId: string | null;
  venueId: string | null;
  amount: number | null;
  /** Estado del pago real (approved / rejected / in_process…); null si MP todavía no cobró */
  paymentId: string | null;
  paymentStatus: string | null;
  raw: Record<string, unknown>;
};

export function parseAuthorizedPayment(data: Record<string, unknown>, fallbackId: string): AuthorizedPayment {
  const payment = (data.payment ?? null) as Record<string, unknown> | null;
  return {
    id: str(data.id) ?? fallbackId,
    preapprovalId: str(data.preapproval_id),
    venueId: str(data.external_reference),
    amount: num(data.transaction_amount),
    paymentId: payment ? str(payment.id) : null,
    paymentStatus: payment ? str(payment.status) : null,
    // Solo lo necesario para auditar (sin datos del pagador)
    raw: {
      id: data.id ?? null,
      status: data.status ?? null,
      preapproval_id: data.preapproval_id ?? null,
      debit_date: data.debit_date ?? null,
      retry_attempt: data.retry_attempt ?? null,
      payment: payment ? { id: payment.id ?? null, status: payment.status ?? null, status_detail: payment.status_detail ?? null } : null,
    },
  };
}

export async function getAuthorizedPayment(id: string): Promise<{ ok: true; payment: AuthorizedPayment } | MpSubError> {
  const r = await mpSubRequest("GET", `/authorized_payments/${encodeURIComponent(id)}`);
  if (!r.ok) return r;
  return { ok: true, payment: parseAuthorizedPayment(r.data, id) };
}

/** Devolución total de un cobro de la suscripción (arrepentimiento). Idempotente. */
export async function refundPlatformPayment(paymentId: string): Promise<{ ok: true; alreadyRefunded: boolean } | MpSubError> {
  const r = await mpSubRequest("POST", `/v1/payments/${encodeURIComponent(paymentId)}/refunds`, {
    body: {},
    idempotencyKey: `sub-refund-${paymentId}`,
  });
  if (r.ok) return { ok: true, alreadyRefunded: false };
  // Ya devuelto antes: lo damos por hecho
  if (r.status === 400 && /refund/i.test(r.message) && /already|total/i.test(r.message)) {
    return { ok: true, alreadyRefunded: true };
  }
  return r;
}
