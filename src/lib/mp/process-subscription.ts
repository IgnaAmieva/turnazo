/**
 * Avisos de Mercado Pago de la suscripción de los complejos (030):
 *   subscription_preapproval        → estado de la preaprobación
 *   subscription_authorized_payment → un cobro mensual (aprobado o rechazado)
 *
 * Nunca se confía en el body del aviso: se consulta a MP con el token de
 * plataforma y lo decide la base (funciones subscription_* de la 030, idempotentes).
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { triggerPushSend } from "@/lib/push";
import {
  cancelPreapproval,
  getAuthorizedPayment,
  getPreapproval,
} from "@/lib/mp/subscriptions";

export const SUBSCRIPTION_TOPICS = ["subscription_preapproval", "subscription_authorized_payment"] as const;
export type SubscriptionTopic = (typeof SUBSCRIPTION_TOPICS)[number];

export function isSubscriptionTopic(t: string | null): t is SubscriptionTopic {
  return t !== null && (SUBSCRIPTION_TOPICS as readonly string[]).includes(t);
}

export type SubscriptionOutcome =
  | { outcome: "processed"; detail?: string }
  | { outcome: "ignored"; detail: string }
  | { outcome: "error"; detail: string };

type Admin = ReturnType<typeof createAdminClient>;

async function venueByPreapproval(admin: Admin, preapprovalId: string): Promise<string | null> {
  const { data } = await admin
    .from("venue_subscriptions")
    .select("venue_id")
    .eq("mp_preapproval_id", preapprovalId)
    .maybeSingle();
  return data?.venue_id ?? null;
}

/**
 * MP avisa del cobro mensual a los ~2 s del débito, a veces antes de que
 * GET /authorized_payments/{id} lo devuelva (404). Pasó con el primer cobro de
 * futmates el 2026-12-01: dos avisos con 404 a las 20:14 y recién el de las
 * 20:32 entró. Antes de responder 500 (MP reintenta mucho después) se
 * reintenta acá un par de veces.
 */
export const AUTHORIZED_PAYMENT_RETRY_MS = [1500, 3000];
const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function processSubscriptionEvent(
  topic: SubscriptionTopic,
  id: string,
  admin: Admin = createAdminClient(),
  wait: (ms: number) => Promise<void> = sleep,
): Promise<SubscriptionOutcome> {
  const tag = `[mp/subscription/${topic}]`;

  if (topic === "subscription_preapproval") {
    const r = await getPreapproval(id);
    if (!r.ok) {
      console.error(tag, "get preapproval", r.status, r.code);
      return { outcome: "error", detail: r.code };
    }
    const venueId = r.preapproval.venueId && UUID.test(r.preapproval.venueId)
      ? r.preapproval.venueId
      : await venueByPreapproval(admin, id);
    if (!venueId) return { outcome: "ignored", detail: "unknown_venue" };

    const { data, error } = await admin.rpc("subscription_set_preapproval", {
      p_venue_id: venueId, p_preapproval_id: id, p_mp_status: r.preapproval.status,
    });
    if (error) {
      console.error(tag, "rpc", error.code, error.message);
      return { outcome: "error", detail: "db" };
    }
    const res = (data ?? {}) as { ok?: boolean; error?: string };
    if (res.error === "already_subscribed") {
      // Segunda suscripción autorizada del mismo complejo (doble clic): se cancela en MP.
      const c = await cancelPreapproval(id);
      if (!c.ok) console.error(tag, "cancel duplicate", c.status, c.code);
      return { outcome: "processed", detail: "duplicate_cancelled" };
    }
    if (res.error) return { outcome: "ignored", detail: res.error };
    return { outcome: "processed", detail: r.preapproval.status };
  }

  // subscription_authorized_payment
  let r = await getAuthorizedPayment(id);
  for (const ms of AUTHORIZED_PAYMENT_RETRY_MS) {
    if (r.ok || r.status !== 404) break;
    console.warn(tag, "cobro todavía no visible en MP (404), reintento en", ms, "ms");
    await wait(ms);
    r = await getAuthorizedPayment(id);
  }
  if (!r.ok) {
    console.error(tag, "get authorized payment", r.status, r.code);
    return { outcome: "error", detail: r.code };
  }
  const p = r.payment;
  // Todavía sin cobro real, o en proceso: llega otro aviso cuando se resuelva.
  if (!p.paymentId || (p.paymentStatus !== "approved" && p.paymentStatus !== "rejected")) {
    return { outcome: "ignored", detail: `payment_${p.paymentStatus ?? "none"}` };
  }
  const venueId = p.venueId && UUID.test(p.venueId)
    ? p.venueId
    : p.preapprovalId ? await venueByPreapproval(admin, p.preapprovalId) : null;
  if (!venueId) return { outcome: "ignored", detail: "unknown_venue" };

  const { data, error } = await admin.rpc("subscription_record_mp_payment", {
    p_venue_id: venueId,
    p_mp_payment_id: p.paymentId,
    p_status: p.paymentStatus,
    p_amount: p.amount ?? 0,
    p_raw: p.raw as never,
  });
  if (error) {
    console.error(tag, "rpc", error.code, error.message);
    return { outcome: "error", detail: "db" };
  }
  const res = (data ?? {}) as { ok?: boolean; error?: string; duplicate?: boolean };
  if (res.error) return { outcome: "ignored", detail: res.error };
  // Cobro rechazado: el aviso al dueño ya quedó en notification_outbox
  if (p.paymentStatus === "rejected" && !res.duplicate) void triggerPushSend();
  return { outcome: "processed", detail: res.duplicate ? "duplicate" : p.paymentStatus };
}
