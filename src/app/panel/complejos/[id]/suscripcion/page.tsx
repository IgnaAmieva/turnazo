import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getOwnerVenue } from '@/lib/supabase/panel-queries';
import { getPanelVenue } from '@/lib/supabase/panel-access';
import { OwnerOnly } from '@/components/panel/pending-032';
import {
  activateSubscriptionAction, cancelSubscriptionAction, withdrawSubscriptionAction,
} from '@/app/actions/subscription';
import { ActivateSubscription, ConfirmSubscriptionAction } from '@/components/panel/subscription-actions';
import { formatArs, preapprovalStartDate, subscriptionStatus, subscriptionView, type SubscriptionRow } from '@/lib/subscription';
import { APP_TIMEZONE } from '@/lib/constants';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ volviste?: string }> };

const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', { timeZone: APP_TIMEZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
const fmtShort = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', { timeZone: APP_TIMEZONE, day: 'numeric', month: 'numeric', year: '2-digit' }).format(new Date(iso));

const KIND_LABEL: Record<string, string> = {
  mercadopago: 'Mercado Pago', cash: 'Efectivo', transfer: 'Transferencia', gift: 'Meses de regalo', refund: 'Devolución',
};
const PAY_STATUS: Record<string, string> = { approved: 'Acreditado', rejected: 'Rechazado', refunded: 'Devuelto' };

/** "Tu suscripción": estado, días de prueba, próximo cobro, activar / baja / arrepentimiento e historial. */
export default async function SuscripcionPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { volviste } = await searchParams;
  // Solo el dueño; el empleado ve un aviso (nunca se le habilita)
  if ((await getPanelVenue(id))?.role === 'manager') return <OwnerOnly title="Suscripción" />;
  const venue = await getOwnerVenue(id);
  if (!venue) notFound();

  const supabase = await createClient();
  const [{ data: { user } }, { data: sub }, { data: payments }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from('venue_subscriptions')
      .select('status, price_ars, trial_ends_at, paid_until, grace_ends_at, contracted_at, mp_preapproval_id, mp_preapproval_status')
      .eq('venue_id', id).maybeSingle(),
    supabase.from('subscription_payments')
      .select('id, kind, status, amount_ars, months, covered_from, covered_until, created_at')
      .eq('venue_id', id).order('created_at', { ascending: false }).limit(24),
  ]);

  return (
    <div className="mx-auto max-w-2xl pb-10">
      <div className="mb-6 flex items-center gap-3">
        <Link href={`/panel/complejos/${id}`} className="text-sm text-ink-muted hover:text-ink">← {venue.name}</Link>
        <span className="text-ink-muted">/</span>
        <h1 className="truncate text-xl font-semibold text-ink">Tu suscripción</h1>
      </div>

      {!sub ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-sm text-ink" data-testid="sin-suscripcion">
          La suscripción empieza cuando aprobamos tu complejo: ahí arrancan tus 2 meses gratis.
        </p>
      ) : (
        <SubscriptionDetail venueId={id} sub={sub as SubscriptionRow} email={user?.email ?? ''} returned={volviste === '1'} />
      )}

      {sub && (
        <section className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-sm" aria-labelledby="historial">
          <h2 id="historial" className="text-lg font-extrabold text-ink">Pagos</h2>
          {!payments || payments.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted" data-testid="sin-pagos">Todavía no hay pagos.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line" data-testid="pagos">
              {payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm text-ink" data-testid="pago">
                  <span>
                    {fmtShort(p.created_at)} · {KIND_LABEL[p.kind] ?? p.kind}
                    {p.covered_until && p.status === 'approved' && (
                      <span className="text-ink-muted"> · cubre hasta el {fmtShort(p.covered_until)}</span>
                    )}
                  </span>
                  <span className="font-extrabold">
                    {p.kind === 'gift' ? `${p.months} mes${p.months === 1 ? '' : 'es'}` : formatArs(Number(p.amount_ars))}
                    <span className="ml-2 font-medium text-ink-muted">{PAY_STATUS[p.status] ?? p.status}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function SubscriptionDetail({ venueId, sub, email, returned }: {
  venueId: string; sub: SubscriptionRow; email: string; returned: boolean;
}) {
  const v = subscriptionView(sub);
  const st = subscriptionStatus(v.status);
  const price = formatArs(Number(sub.price_ars));
  const firstCharge = preapprovalStartDate(sub.paid_until)
    ? `El primer cobro es el ${fmtDate(sub.paid_until)}; hasta ese día no pagás nada.`
    : 'El primer cobro se hace al confirmar en Mercado Pago.';

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm" aria-label="Estado" data-testid="suscripcion" data-estado={v.status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold ring-1 ring-inset ${st.className}`} data-testid="suscripcion-estado">
          {st.label}
        </span>
        <span className="text-sm text-ink">{price} por mes</span>
      </div>

      {returned && sub.mp_preapproval_status !== 'authorized' && (
        <p role="status" className="mt-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink" data-testid="volviste">
          Si confirmaste en Mercado Pago, en unos minutos la suscripción aparece activa acá.
        </p>
      )}

      <div className="mt-3 space-y-1 text-sm text-ink" data-testid="suscripcion-detalle">
        {v.status === 'trial' && v.trialDaysLeft !== null && (
          <p data-testid="dias-prueba">
            {v.trialDaysLeft === 0
              ? 'Tu prueba gratis termina hoy.'
              : `Te quedan ${v.trialDaysLeft} día${v.trialDaysLeft === 1 ? '' : 's'} gratis (hasta el ${fmtDate(sub.paid_until)}).`}
          </p>
        )}
        {v.nextChargeAt && <p data-testid="proximo-cobro">Próximo cobro: {price} el {fmtDate(v.nextChargeAt)}.</p>}
        {v.status === 'active' && !v.nextChargeAt && (
          <p>Pagado hasta el {fmtDate(sub.paid_until)}.</p>
        )}
        {v.status === 'grace' && v.visibleUntil && (
          <p className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-warning" data-testid="aviso-gracia">
            No se pudo cobrar la suscripción. Si no se acredita el pago antes del {fmtDate(v.visibleUntil)}, tu complejo deja de mostrarse.
            Tus reservas no se tocan.
          </p>
        )}
        {v.status === 'expired' && (
          <p className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-danger" data-testid="aviso-vencida">
            Tu complejo no se muestra en Depoturnos. Activá la suscripción para volver a aparecer. Tus reservas siguen en pie.
          </p>
        )}
        {v.status === 'cancelled' && (
          <p data-testid="aviso-baja">
            {v.hidden
              ? 'Diste de baja la suscripción: tu complejo ya no se muestra.'
              : `Diste de baja la suscripción: no se te cobra más y tu complejo se muestra hasta el ${fmtDate(sub.paid_until)}.`}
          </p>
        )}
      </div>

      <div className="mt-4 space-y-4">
        {v.canActivate && (
          <ActivateSubscription action={activateSubscriptionAction.bind(null, venueId)} defaultEmail={email}
            priceLabel={price} firstChargeLabel={firstCharge} />
        )}
        <div className="flex flex-wrap gap-2">
          <ConfirmSubscriptionAction action={cancelSubscriptionAction.bind(null, venueId)} testId="baja" available={v.canCancel}
              label="Dar de baja" title="Dar de baja la suscripción" confirmLabel="Sí, dar de baja"
              body={`No se te cobra más. Tu complejo sigue apareciendo hasta el ${fmtDate(sub.paid_until)} y después deja de mostrarse. Tus reservas no se tocan.`} />
          <ConfirmSubscriptionAction action={withdrawSubscriptionAction.bind(null, venueId)} testId="arrepentimiento"
              available={v.canWithdraw && v.withdrawUntil !== null}
              label="Arrepentimiento" title="Botón de arrepentimiento" confirmLabel="Sí, me arrepiento"
              body={`Podés arrepentirte hasta el ${v.withdrawUntil ? fmtDate(v.withdrawUntil) : ''}. Cancelamos la suscripción y te devolvemos lo cobrado por Mercado Pago. Si te quedaban días de prueba gratis, los conservás.`} />
        </div>
      </div>
    </section>
  );
}
