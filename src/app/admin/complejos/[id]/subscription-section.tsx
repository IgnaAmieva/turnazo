'use client';

import { useActionState, useState } from 'react';
import {
  creditSubscriptionAction, setSubscriptionPriceAction, type SubscriptionAdminState,
} from '@/app/actions/admin';
import { formatArs, subscriptionStatus } from '@/lib/subscription';
import type { AdminVenueSubscription } from '@/lib/supabase/admin-queries';

const TZ = 'America/Argentina/Mendoza';
const fmtDate = (iso: string) => new Intl.DateTimeFormat('es-AR', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
const fmtShort = (iso: string) => new Intl.DateTimeFormat('es-AR', { timeZone: TZ, day: 'numeric', month: 'numeric', year: '2-digit' }).format(new Date(iso));

const KIND: Record<string, string> = {
  mercadopago: 'Mercado Pago', cash: 'Efectivo', transfer: 'Transferencia', gift: 'Regalo', refund: 'Devolución',
};
const PAY_STATUS: Record<string, string> = { approved: 'Acreditado', rejected: 'Rechazado', refunded: 'Devuelto' };

const field = 'w-full rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25';
const label = 'mb-1 block text-sm font-medium text-ink';
const submit = 'inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-extrabold text-on-primary hover:opacity-90 disabled:opacity-60';

function Result({ state, id }: { state: SubscriptionAdminState; id: string }) {
  if (state.error) return <p role="alert" data-testid={`${id}-error`} className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">{state.error}</p>;
  if (state.ok && state.message) return <p role="status" data-testid={`${id}-hecho`} className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink">{state.message}</p>;
  return null;
}

/** Superadmin: estado de pago del complejo, pago manual, meses de regalo, precio e historial. */
export function SubscriptionAdminSection({ venueId, sub }: { venueId: string; sub: AdminVenueSubscription | null }) {
  const [credit, creditAction, creditPending] = useActionState<SubscriptionAdminState, FormData>(creditSubscriptionAction, {});
  const [gift, giftAction, giftPending] = useActionState<SubscriptionAdminState, FormData>(creditSubscriptionAction, {});
  const [price, priceAction, pricePending] = useActionState<SubscriptionAdminState, FormData>(setSubscriptionPriceAction, {});
  const [months, setMonths] = useState(1);

  if (!sub) {
    return (
      <section className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-sm" aria-labelledby="suscripcion" data-testid="admin-suscripcion">
        <h2 id="suscripcion" className="text-lg font-extrabold text-ink">Suscripción</h2>
        <p className="mt-2 text-sm text-ink-muted">Todavía no tiene: empieza (con 2 meses gratis) cuando se aprueba el complejo.</p>
      </section>
    );
  }

  const st = subscriptionStatus(sub.status);
  const monthly = Number(sub.price_ars);

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-sm" aria-labelledby="suscripcion" data-testid="admin-suscripcion">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="suscripcion" className="text-lg font-extrabold text-ink">Suscripción</h2>
        <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold ring-1 ring-inset ${st.className}`} data-testid="admin-suscripcion-estado">
          {st.label}
        </span>
      </div>
      <dl className="mt-2 grid gap-2 text-sm text-ink sm:grid-cols-2">
        <div><dt className="text-ink-muted">Precio</dt><dd data-testid="admin-precio">{formatArs(monthly)} por mes</dd></div>
        <div><dt className="text-ink-muted">Cubierto hasta</dt><dd data-testid="admin-cubierto">{fmtDate(sub.paid_until)}</dd></div>
        <div><dt className="text-ink-muted">Débito en Mercado Pago</dt><dd>{sub.mp_preapproval_status === 'authorized' ? 'Sí' : sub.mp_preapproval_status ? `No (${sub.mp_preapproval_status})` : 'No'}</dd></div>
        {sub.grace_ends_at && sub.status === 'grace' && (
          <div><dt className="text-ink-muted">Se oculta el</dt><dd>{fmtDate(sub.grace_ends_at)}</dd></div>
        )}
      </dl>

      <div className="mt-5 grid gap-5">
        {/* Pago manual */}
        <form action={creditAction} className="space-y-3 rounded-2xl border border-line p-4" data-testid="form-pago-manual">
          <h3 className="font-extrabold text-ink">Marcar pago manual</h3>
          <input type="hidden" name="venue_id" value={venueId} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pm-kind" className={label}>Medio</label>
              <select id="pm-kind" name="kind" defaultValue="transfer" className={field}>
                <option value="transfer">Transferencia</option>
                <option value="cash">Efectivo</option>
              </select>
            </div>
            <div>
              <label htmlFor="pm-months" className={label}>Meses</label>
              <input id="pm-months" name="months" type="number" min={1} max={12} required value={months}
                onChange={(e) => setMonths(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} className={field} />
            </div>
            <div>
              <label htmlFor="pm-amount" className={label}>Monto ($)</label>
              <input id="pm-amount" name="amount" type="number" min={1} step="0.01" required key={months}
                defaultValue={monthly * months} className={field} data-testid="pm-amount" />
            </div>
          </div>
          <div>
            <label htmlFor="pm-note" className={label}>Nota (opcional)</label>
            <input id="pm-note" name="note" maxLength={500} placeholder="Ej: transferencia del 30/11" className={field} />
          </div>
          <Result state={credit} id="pago-manual" />
          <button type="submit" disabled={creditPending} className={submit} data-testid="guardar-pago-manual">
            {creditPending ? 'Guardando…' : 'Registrar pago'}
          </button>
        </form>

        {/* Regalar meses */}
        <form action={giftAction} className="space-y-3 rounded-2xl border border-line p-4" data-testid="form-regalo">
          <h3 className="font-extrabold text-ink">Regalar meses</h3>
          <input type="hidden" name="venue_id" value={venueId} />
          <input type="hidden" name="kind" value="gift" />
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="gift-months" className={label}>Meses</label>
              <input id="gift-months" name="months" type="number" min={1} max={12} required defaultValue={1} className={field} data-testid="gift-months" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="gift-note" className={label}>Nota (opcional)</label>
              <input id="gift-note" name="note" maxLength={500} placeholder="Ej: compensación por el corte del sábado" className={field} />
            </div>
          </div>
          <p className="text-xs text-ink-muted">Si está en prueba, la prueba se alarga.</p>
          <Result state={gift} id="regalo" />
          <button type="submit" disabled={giftPending} className={submit} data-testid="guardar-regalo">
            {giftPending ? 'Guardando…' : 'Regalar'}
          </button>
        </form>

        {/* Precio */}
        <form action={priceAction} className="space-y-3 rounded-2xl border border-line p-4" data-testid="form-precio">
          <h3 className="font-extrabold text-ink">Cambiar precio</h3>
          <input type="hidden" name="venue_id" value={venueId} />
          <div className="max-w-xs">
            <label htmlFor="price" className={label}>Precio por mes ($)</label>
            <input id="price" name="price" type="number" min={1} step="0.01" required defaultValue={monthly} className={field} data-testid="precio-nuevo" />
          </div>
          {sub.mp_preapproval_status === 'authorized' && (
            <p className="text-xs text-ink-muted">Tiene débito en Mercado Pago: el monto se cambia también allá y rige desde el próximo cobro.</p>
          )}
          <Result state={price} id="precio" />
          <button type="submit" disabled={pricePending} className={submit} data-testid="guardar-precio">
            {pricePending ? 'Guardando…' : 'Guardar precio'}
          </button>
        </form>
      </div>

      <h3 className="mt-6 font-extrabold text-ink">Pagos</h3>
      {sub.payments.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted" data-testid="admin-sin-pagos">Todavía no hay pagos.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line" data-testid="admin-pagos">
          {sub.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm text-ink" data-testid="admin-pago">
              <span>
                {fmtShort(p.created_at)} · {KIND[p.kind] ?? p.kind}
                {p.note && <span className="text-ink-muted"> · {p.note}</span>}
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
  );
}
