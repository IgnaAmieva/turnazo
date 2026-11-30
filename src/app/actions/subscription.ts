'use server';

/**
 * Suscripción del complejo (030), acciones del dueño:
 *   - Activar: crea la preaprobación en MP (token de plataforma) y devuelve el
 *     link de MP donde el dueño carga la tarjeta. El estado lo trae el webhook.
 *   - Dar de baja: cancela la preaprobación en MP y después owner_cancel_subscription.
 *   - Arrepentimiento (10 días desde la contratación): cancela en MP,
 *     owner_withdraw_subscription y devuelve los cobros en MP.
 * La base vuelve a verificar que el complejo sea del dueño en cada función.
 */
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { originFrom } from '@/lib/mi-turno';
import { preapprovalStartDate, subscriptionView, formatArs, type SubscriptionRow } from '@/lib/subscription';
import { cancelPreapproval, createPreapproval, platformToken, refundPlatformPayment } from '@/lib/mp/subscriptions';

export type SubscriptionActionState = {
  error?: string;
  ok?: boolean;
  /** Activar: link de Mercado Pago para cargar la tarjeta */
  redirectUrl?: string;
  message?: string;
};

const VenueId = z.string().guid();
const Email = z.string().trim().toLowerCase().email().max(254);

const SUB_COLUMNS =
  'status, price_ars, trial_ends_at, paid_until, grace_ends_at, contracted_at, mp_preapproval_id, mp_preapproval_status';

const GENERIC = 'No se pudo completar. Probá de nuevo en un rato.';
const MP_DOWN = 'Mercado Pago no respondió. Probá de nuevo en un rato.';
const NOT_CONFIGURED = 'El cobro de la suscripción todavía no está habilitado. Escribinos y lo resolvemos.';

async function loadOwned(venueId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión venció. Volvé a entrar.' } as const;

  const { data: venue } = await supabase
    .from('venues').select('id, name').eq('id', venueId).eq('owner_id', user.id).maybeSingle();
  if (!venue) return { error: 'No encontramos el complejo.' } as const;

  const { data: sub, error } = await supabase
    .from('venue_subscriptions').select(SUB_COLUMNS).eq('venue_id', venueId).maybeSingle();
  if (error) {
    console.error('[subscription] load', error.code, error.message);
    return { error: GENERIC } as const;
  }
  if (!sub) return { error: 'La suscripción empieza cuando aprobamos tu complejo.' } as const;
  return { supabase, user, venue, sub: sub as SubscriptionRow } as const;
}

/** Cancela la preaprobación en MP si todavía puede cobrar. */
async function cancelInMp(sub: SubscriptionRow): Promise<string | null> {
  if (!sub.mp_preapproval_id || sub.mp_preapproval_status === 'cancelled') return null;
  if (!platformToken()) return NOT_CONFIGURED;
  const r = await cancelPreapproval(sub.mp_preapproval_id);
  if (!r.ok) {
    console.error('[subscription] cancel preapproval', r.status, r.code);
    return MP_DOWN;
  }
  return null;
}

export async function activateSubscriptionAction(
  venueId: string, _prev: SubscriptionActionState, formData: FormData,
): Promise<SubscriptionActionState> {
  if (!VenueId.safeParse(venueId).success) return { error: 'Pedido inválido.' };
  const email = Email.safeParse(formData.get('payer_email'));
  if (!email.success) return { error: 'Escribí el mail con el que entrás a Mercado Pago.' };

  const ctx = await loadOwned(venueId);
  if ('error' in ctx) return { error: ctx.error };
  const { supabase, user, venue, sub } = ctx;

  if (!subscriptionView(sub).canActivate) return { error: 'Tu suscripción ya está activa.' };
  if (!platformToken()) return { error: NOT_CONFIGURED };

  const origin = originFrom(await headers());
  const r = await createPreapproval({
    venueId,
    venueName: venue.name,
    payerEmail: email.data,
    amount: Number(sub.price_ars),
    startDate: preapprovalStartDate(sub.paid_until),
    backUrl: `${origin}/panel/complejos/${venueId}/suscripcion?volviste=1`,
  });
  if (!r.ok) {
    console.error('[subscription] create preapproval', r.status, r.code);
    return { error: r.status >= 400 && r.status < 500 ? 'Mercado Pago no aceptó el pedido. Revisá el mail y probá de nuevo.' : MP_DOWN };
  }

  const { error: auditErr } = await supabase.from('audit_log').insert({
    profile_id: user.id, venue_id: venueId, entity: 'subscription', entity_id: venueId,
    action: 'subscription_checkout', new_data: { preapproval_id: r.id, amount: Number(sub.price_ars) },
  });
  if (auditErr) {
    console.error('[subscription] audit', auditErr.code, auditErr.message);
    return { error: GENERIC };
  }

  return { ok: true, redirectUrl: r.initPoint };
}

export async function cancelSubscriptionAction(
  venueId: string, _prev: SubscriptionActionState, _formData: FormData,
): Promise<SubscriptionActionState> {
  if (!VenueId.safeParse(venueId).success) return { error: 'Pedido inválido.' };
  const ctx = await loadOwned(venueId);
  if ('error' in ctx) return { error: ctx.error };
  const { supabase, sub } = ctx;

  if (!subscriptionView(sub).canCancel) return { error: 'La suscripción ya no está activa.' };
  const mpErr = await cancelInMp(sub);
  if (mpErr) return { error: mpErr };

  const { data, error } = await supabase.rpc('owner_cancel_subscription', { p_venue_id: venueId });
  if (error) {
    console.error('[subscription] owner_cancel', error.code, error.message);
    return { error: GENERIC };
  }
  const res = (data ?? {}) as { error?: string };
  if (res.error === 'already_cancelled') return { error: 'La suscripción ya estaba dada de baja.' };
  if (res.error) return { error: GENERIC };

  revalidatePath(`/panel/complejos/${venueId}/suscripcion`);
  return { ok: true, message: 'Listo: diste de baja la suscripción. No se te cobra más.' };
}

export async function withdrawSubscriptionAction(
  venueId: string, _prev: SubscriptionActionState, _formData: FormData,
): Promise<SubscriptionActionState> {
  if (!VenueId.safeParse(venueId).success) return { error: 'Pedido inválido.' };
  const ctx = await loadOwned(venueId);
  if ('error' in ctx) return { error: ctx.error };
  const { supabase, sub } = ctx;

  if (!subscriptionView(sub).canWithdraw) return { error: 'Ya pasaron los 10 días del arrepentimiento.' };
  const mpErr = await cancelInMp(sub);
  if (mpErr) return { error: mpErr };

  const { data, error } = await supabase.rpc('owner_withdraw_subscription', { p_venue_id: venueId });
  if (error) {
    console.error('[subscription] owner_withdraw', error.code, error.message);
    return { error: GENERIC };
  }
  const res = (data ?? {}) as { error?: string; refunds?: { mp_payment_id: string; amount: number }[] };
  if (res.error === 'withdrawal_expired') return { error: 'Ya pasaron los 10 días del arrepentimiento.' };
  if (res.error) return { error: GENERIC };

  // Devoluciones en MP con el token de plataforma
  const admin = createAdminClient();
  let refunded = 0;
  let pending = 0;
  for (const rf of res.refunds ?? []) {
    const r = await refundPlatformPayment(rf.mp_payment_id);
    if (!r.ok) {
      pending += Number(rf.amount);
      console.error('[subscription] refund failed', rf.mp_payment_id, r.status, r.code);
      continue;
    }
    refunded += Number(rf.amount);
    const { error: mErr } = await admin.rpc('subscription_mark_refunded', { p_mp_payment_id: rf.mp_payment_id });
    if (mErr) console.error('[subscription] mark_refunded', rf.mp_payment_id, mErr.code, mErr.message);
  }

  revalidatePath(`/panel/complejos/${venueId}/suscripcion`);
  const parts = ['Listo: cancelaste la suscripción.'];
  if (refunded > 0) parts.push(`Te devolvemos ${formatArs(refunded)} por Mercado Pago.`);
  if (pending > 0) parts.push(`La devolución de ${formatArs(pending)} quedó pendiente: te la hacemos y te avisamos.`);
  return { ok: true, message: parts.join(' ') };
}
