import Link from 'next/link';
import type { Metadata } from 'next';
import { getAdminSubscriptions, getAdminVenues, requireSuperadmin } from '@/lib/supabase/admin-queries';
import { SUBSCRIPTION_STATUSES, paymentColumn, type SubscriptionStatus } from '@/lib/subscription';

export const metadata: Metadata = { title: 'Suscripciones' };

/** Primero lo que hay que mirar: pago pendiente, vencidas, prueba, activas, de baja. */
const ORDER: Record<SubscriptionStatus, number> = { grace: 0, expired: 1, trial: 2, active: 3, cancelled: 4 };

/** Superadmin: el estado de pago de cada complejo, con el que hay que mirar arriba. */
export default async function AdminSubscriptionsPage() {
  const { supabase } = await requireSuperadmin();
  const [venues, subs] = await Promise.all([getAdminVenues(supabase, null), getAdminSubscriptions(supabase)]);
  const rows = venues
    .map((v) => ({ v, pay: paymentColumn(subs.get(v.id) ?? null) }))
    .sort((a, b) => (a.pay.status ? ORDER[a.pay.status] : 9) - (b.pay.status ? ORDER[b.pay.status] : 9) || a.v.name.localeCompare(b.v.name));
  const count = (s: SubscriptionStatus) => rows.filter((r) => r.pay.status === s).length;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-extrabold text-ink">Suscripciones</h1>
      <p className="mt-1 text-sm text-ink-muted">
        {SUBSCRIPTION_STATUSES.map((s) => `${count(s)} ${{ trial: 'en prueba', active: 'activas', grace: 'con pago pendiente', expired: 'vencidas', cancelled: 'de baja' }[s]}`).join(' · ')}
      </p>
      {rows.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-line p-8 text-center text-sm text-ink-muted">Todavía no hay complejos.</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {rows.map(({ v, pay }) => (
            <li key={v.id} data-testid="admin-suscripcion" data-pago={pay.status ?? 'none'}
              className="relative flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <div className="min-w-0">
                <Link href={`/admin/complejos/${v.id}`}
                  className="inline-flex min-h-11 items-center text-base font-extrabold text-ink hover:underline after:absolute after:inset-0 after:rounded-2xl after:content-['']">
                  {v.name}
                </Link>
                {pay.detail && <p className="text-sm text-ink">{pay.detail}</p>}
              </div>
              <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold ring-1 ring-inset ${pay.className}`}>{pay.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
