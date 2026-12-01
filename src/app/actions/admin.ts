'use server';

import { headers } from 'next/headers';
import { revalidatePath, updateTag } from 'next/cache';
import { PUBLIC_TAG } from "@/lib/supabase/public-db";
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { triggerPushSend } from '@/lib/push';
import { buildWhatsAppUrl } from '@/lib/phone';
import { originFrom } from '@/lib/mi-turno';
import { ownerWhatsAppText, type AdminAction } from '@/lib/venue-status';
import { updatePreapprovalAmount } from '@/lib/mp/subscriptions';
import { formatArs } from '@/lib/subscription';

export type AdminActionState = {
  error?: string;
  ok?: boolean;
  action?: AdminAction;
  newStatus?: string;
  /** Aprobado / rechazado: link de WhatsApp al dueño con el mensaje armado */
  whatsappUrl?: string | null;
};

const Schema = z.object({
  venueId: z.string().guid(),
  action:  z.enum(['approve', 'reject', 'suspend', 'reactivate']),
  reason:  z.string().trim().max(500).optional(),
});

const ERRORS: Record<string, string> = {
  forbidden:          'No tenés permiso para hacer esto.',
  venue_not_found:    'El complejo ya no existe.',
  invalid_transition: 'El complejo cambió de estado mientras lo mirabas. Recargá la página.',
  reason_required:    'Escribí el motivo del rechazo (al menos 5 letras): se lo mandamos al dueño.',
  reason_too_long:    'El motivo es muy largo (hasta 500 letras).',
};

/**
 * Aprobar / Rechazar / Suspender / Reactivar. Todo lo decide la base
 * (superadmin_set_venue_status): verifica el rol, la transición, escribe en
 * audit_log y encola el push al dueño en la misma transacción.
 */
export async function setVenueStatusAction(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const parsed = Schema.safeParse({
    venueId: formData.get('venue_id'),
    action:  formData.get('action'),
    reason:  formData.get('reason') ?? undefined,
  });
  if (!parsed.success) return { error: 'Pedido inválido.' };
  const { venueId, action, reason } = parsed.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: ERRORS.forbidden };

  const { data, error } = await supabase.rpc('superadmin_set_venue_status', {
    p_venue_id: venueId, p_action: action, p_reason: reason || null,
  });
  if (error) {
    console.error('[admin] set_venue_status', error.code, error.message);
    return { error: error.code === '42501' ? ERRORS.forbidden : 'No se pudo guardar. Probá de nuevo.' };
  }
  const res = (data ?? {}) as { ok?: boolean; error?: string; new_status?: string };
  if (res.error) return { error: ERRORS[res.error] ?? 'No se pudo guardar. Probá de nuevo.' };

  let whatsappUrl: string | null = null;
  if (action === 'approve' || action === 'reject') {
    // El push al dueño ya quedó en notification_outbox: mandarlo ahora (best-effort)
    void triggerPushSend();
    const { data: v } = await supabase.from('venues').select('name, phone').eq('id', venueId).maybeSingle();
    if (v?.phone) {
      const panelUrl = `${originFrom(await headers())}/panel`;
      whatsappUrl = buildWhatsAppUrl(v.phone, ownerWhatsAppText(action, v.name, panelUrl, reason));
    }
  }

  revalidatePath('/admin', 'layout');
  updateTag(PUBLIC_TAG); // la web pública lo ve al toque (caché de 60 s)
  return { ok: true, action, newStatus: res.new_status, whatsappUrl };
}

// ---------------------------------------------------------------------------
// Suscripción del complejo (030): pago manual, meses de regalo y precio
// ---------------------------------------------------------------------------

export type SubscriptionAdminState = { error?: string; ok?: boolean; message?: string };

const SUB_ERRORS: Record<string, string> = {
  forbidden:              'No tenés permiso para hacer esto.',
  subscription_not_found: 'Este complejo todavía no tiene suscripción (empieza al aprobarlo).',
  invalid_kind:           'Elegí efectivo, transferencia o regalo.',
  invalid_months:         'Los meses van de 1 a 12.',
  invalid_amount:         'Escribí el monto que pagó.',
  note_too_long:          'La nota es muy larga (hasta 500 letras).',
  invalid_price:          'Escribí un precio válido.',
};

const CreditSchema = z.object({
  venueId: z.string().guid(),
  kind:    z.enum(['cash', 'transfer', 'gift']),
  months:  z.coerce.number().int().min(1).max(12),
  amount:  z.coerce.number().min(0).max(10_000_000).optional(),
  note:    z.string().trim().max(500).optional(),
});

/** Pago manual (efectivo o transferencia) o meses de regalo: superadmin_subscription_credit. */
export async function creditSubscriptionAction(_prev: SubscriptionAdminState, formData: FormData): Promise<SubscriptionAdminState> {
  const parsed = CreditSchema.safeParse({
    venueId: formData.get('venue_id'),
    kind:    formData.get('kind'),
    months:  formData.get('months'),
    amount:  formData.get('amount') || undefined,
    note:    formData.get('note') ?? undefined,
  });
  if (!parsed.success) return { error: 'Revisá los datos: meses de 1 a 12 y el monto en números.' };
  const { venueId, kind, months, amount, note } = parsed.data;
  if (kind !== 'gift' && !(amount && amount > 0)) return { error: SUB_ERRORS.invalid_amount };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: SUB_ERRORS.forbidden };

  const { data, error } = await supabase.rpc('superadmin_subscription_credit', {
    p_venue_id: venueId, p_kind: kind, p_months: months,
    p_amount: kind === 'gift' ? 0 : amount ?? 0, p_note: note || null,
  });
  if (error) {
    console.error('[admin] subscription_credit', error.code, error.message);
    return { error: error.code === '42501' ? SUB_ERRORS.forbidden : 'No se pudo guardar. Probá de nuevo.' };
  }
  const res = (data ?? {}) as { error?: string; paid_until?: string };
  if (res.error) return { error: SUB_ERRORS[res.error] ?? 'No se pudo guardar. Probá de nuevo.' };

  revalidatePath('/admin', 'layout');
  updateTag(PUBLIC_TAG); // la web pública lo ve al toque (caché de 60 s)
  const until = res.paid_until
    ? new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Mendoza', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(res.paid_until))
    : null;
  const what = kind === 'gift' ? `Regalaste ${months} mes${months === 1 ? '' : 'es'}` : 'Pago registrado';
  return { ok: true, message: until ? `${what}: queda cubierto hasta el ${until}.` : `${what}.` };
}

const PriceSchema = z.object({
  venueId: z.string().guid(),
  price:   z.coerce.number().positive().max(10_000_000),
});

/**
 * Cambiar el precio mensual de un complejo. Si tiene la suscripción de MP
 * autorizada, primero se cambia el monto en MP (rige desde el próximo cobro);
 * si MP falla no se toca la base.
 */
export async function setSubscriptionPriceAction(_prev: SubscriptionAdminState, formData: FormData): Promise<SubscriptionAdminState> {
  const parsed = PriceSchema.safeParse({ venueId: formData.get('venue_id'), price: formData.get('price') });
  if (!parsed.success) return { error: SUB_ERRORS.invalid_price };
  const { venueId, price } = parsed.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: SUB_ERRORS.forbidden };
  // El rol se verifica antes de tocar Mercado Pago (la base lo vuelve a verificar)
  const { data: isAdmin } = await supabase.rpc('is_superadmin');
  if (isAdmin !== true) return { error: SUB_ERRORS.forbidden };

  const { data: sub } = await supabase.from('venue_subscriptions')
    .select('mp_preapproval_id, mp_preapproval_status').eq('venue_id', venueId).maybeSingle();
  if (!sub) return { error: SUB_ERRORS.subscription_not_found };

  let mpNote = '';
  if (sub.mp_preapproval_id && sub.mp_preapproval_status === 'authorized') {
    const r = await updatePreapprovalAmount(sub.mp_preapproval_id, price);
    if (!r.ok) {
      console.error('[admin] update preapproval amount', r.status, r.code);
      return { error: r.code === 'not_configured' ? 'Falta MP_PLATFORM_ACCESS_TOKEN: no se puede cambiar el monto en Mercado Pago.' : 'Mercado Pago no aceptó el cambio. Probá de nuevo.' };
    }
    mpNote = ' También se cambió en Mercado Pago: rige desde el próximo cobro.';
  }

  const { data, error } = await supabase.rpc('superadmin_subscription_set_price', { p_venue_id: venueId, p_price: price });
  if (error) {
    console.error('[admin] subscription_set_price', error.code, error.message);
    return { error: error.code === '42501' ? SUB_ERRORS.forbidden : 'No se pudo guardar. Probá de nuevo.' };
  }
  const res = (data ?? {}) as { error?: string };
  if (res.error) return { error: SUB_ERRORS[res.error] ?? 'No se pudo guardar. Probá de nuevo.' };

  revalidatePath('/admin', 'layout');
  updateTag(PUBLIC_TAG); // la web pública lo ve al toque (caché de 60 s)
  return { ok: true, message: `Precio guardado: ${formatArs(price)} por mes.${mpNote}` };
}
