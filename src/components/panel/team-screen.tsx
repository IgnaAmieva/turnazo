'use client';

import { useActionState, useState, useTransition } from 'react';
import { inviteMemberAction, removeMemberAction, revokeInviteAction } from '@/app/actions/team';
import { UndoToast } from '@/components/panel/sheet';
import { initials } from '@/lib/venue-logo';
import type { TeamInvite, TeamMember } from '@/lib/supabase/stock-queries';

function hace(iso: string, now: number): string {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (min < 60) return min <= 1 ? 'recién' : `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} día${d !== 1 ? 's' : ''}`;
}

/** El mensaje para mandarle a quien se invita (mail o WhatsApp). */
export function inviteMessage(venueName: string, email: string, loginUrl: string) {
  return `¡Hola! Te sumé como encargado de ${venueName} en Depoturnos. ` +
    `Entrá con este mail (${email}) en ${loginUrl} — si todavía no tenés cuenta, creala con ese mismo mail — y vas a ver la agenda, el stock y la caja.`;
}

export default function TeamScreen({ venueId, venueName, me, members, invites, loginUrl, now }: {
  venueId: string; venueName: string; me: string; members: TeamMember[]; invites: TeamInvite[]; loginUrl: string; now: number;
}) {
  const [state, action, inviting] = useActionState(inviteMemberAction.bind(null, venueId), null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const run = (fn: () => Promise<{ error?: string } | null>, done: string) => start(async () => {
    setError(null);
    const r = await fn();
    if (r?.error) { setError(r.error); return; }
    setToast(done);
    setTimeout(() => setToast(null), 4000);
  });

  const invited = state?.ok ? state.invitedEmail! : null;
  const msg = invited ? inviteMessage(venueName, invited, loginUrl) : '';

  return (
    <div className="mx-auto max-w-2xl" data-testid="equipo">
      <p className="truncate text-xs text-ink-muted">{venueName}</p>
      <h1 className="mb-4 text-2xl font-extrabold">Equipo</h1>

      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {members.map((m) => (
          <li key={m.profile_id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0" data-testid="miembro">
            <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-extrabold
              ${m.role === 'owner' ? 'bg-primary text-accent' : 'bg-surface-2'}`}>{initials(m.name)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-extrabold">{m.name}{m.profile_id === me ? ' (vos)' : ''}</span>
              <span className="block truncate text-xs text-ink-muted">{m.email}</span>
            </span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${m.role === 'owner' ? 'bg-primary text-on-primary' : 'bg-accent text-on-accent'}`}>
              {m.role === 'owner' ? 'Dueño' : 'Encargado'}
            </span>
            {m.role !== 'owner' && (
              <button type="button" disabled={pending} data-testid="sacar"
                onClick={() => run(() => removeMemberAction(venueId, m.profile_id), `Sacaste a ${m.name} del equipo`)}
                className="min-h-11 shrink-0 rounded-full px-3 text-sm font-bold text-danger underline underline-offset-4">
                Sacar
              </button>
            )}
          </li>
        ))}
        {invites.map((i) => (
          <li key={i.id} className="flex gap-3 border-b border-line px-4 py-3 last:border-b-0" data-testid="invitacion">
            <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 font-extrabold">
              {initials(i.email.split('@')[0])}
            </span>
            <span className="min-w-0 flex-1">
              {/* El mail completo en su propio renglón: si es largo, corta en varias líneas */}
              <span className="block break-all font-extrabold" data-testid="invitacion-mail">{i.email}</span>
              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-extrabold text-warning">Pendiente</span>
                <span className="text-xs text-ink-muted">Enviada {hace(i.created_at, now)}</span>
                <button type="button" disabled={pending} data-testid="cancelar-invitacion"
                  onClick={() => run(() => revokeInviteAction(venueId, i.id), 'Invitación cancelada')}
                  className="ml-auto min-h-11 shrink-0 rounded-full px-3 text-sm font-bold text-ink-muted underline underline-offset-4">
                  Cancelar
                </button>
              </span>
            </span>
          </li>
        ))}
      </ul>

      {error && <p role="alert" className="mt-3 text-sm font-bold text-danger">{error}</p>}

      {!open && !invited && (
        <button type="button" onClick={() => setOpen(true)} data-testid="invitar"
          className="mt-4 min-h-12 w-full rounded-2xl bg-primary text-lg font-extrabold text-on-primary">
          + Invitar por mail
        </button>
      )}

      {open && !invited && (
        <form action={action} className="mt-4 space-y-3 rounded-2xl border border-line bg-surface p-4">
          <label className="block">
            <span className="mb-1 block font-bold">Mail de la persona</span>
            <input type="email" name="email" required autoComplete="off" placeholder="lucas@gmail.com" data-testid="invitar-mail"
              className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-lg focus:border-primary focus:outline-none" />
          </label>
          <p className="text-xs text-ink-muted">Entra como <strong>Encargado</strong>. Cuando entre a Depoturnos con ese mail, ya va a ver tu complejo.</p>
          {state?.error && <p role="alert" className="text-sm font-bold text-danger" data-testid="invitar-error">{state.error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={inviting} data-testid="invitar-enviar"
              className="min-h-12 flex-1 rounded-2xl bg-accent font-extrabold text-on-accent disabled:opacity-60">
              {inviting ? 'Invitando…' : 'Invitar'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-12 rounded-2xl px-4 font-bold text-ink-muted">Cancelar</button>
          </div>
        </form>
      )}

      {invited && (
        <div className="mt-4 space-y-3 rounded-2xl border border-primary bg-surface p-4" data-testid="invitado">
          <p className="font-extrabold">Listo: {invited} quedó invitado.</p>
          <p className="text-sm text-ink-muted">Avisale por mail o por WhatsApp para que entre:</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <a href={`mailto:${invited}?subject=${encodeURIComponent(`Te sumé a ${venueName} en Depoturnos`)}&body=${encodeURIComponent(msg)}`}
              className="flex min-h-12 items-center justify-center rounded-2xl bg-primary font-extrabold text-on-primary" data-testid="avisar-mail">
              Mandar mail
            </a>
            <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"
              className="flex min-h-12 items-center justify-center rounded-2xl border border-line font-extrabold" data-testid="avisar-whatsapp">
              Mandar por WhatsApp
            </a>
          </div>
          <a href={`/panel/complejos/${venueId}/equipo`} className="inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4">Listo</a>
        </div>
      )}

      <section className="mt-6 rounded-2xl border border-line bg-surface p-4 text-sm" data-testid="que-puede">
        <h2 className="mb-2 font-extrabold">Qué puede hacer cada uno</h2>
        <p><strong>Dueño:</strong> todo. Además, suscripción, Mercado Pago, precios de canchas y equipo.</p>
        <p className="mt-2"><strong>Encargado:</strong> agenda, turnos, bloqueos, caja y stock. No ve la suscripción ni toca Mercado Pago.</p>
        <p className="mt-2 text-xs text-ink-muted">Podés sacar a alguien cuando quieras. Cada turno, venta y cambio de stock muestra quién lo hizo.</p>
      </section>

      {toast && <UndoToast message={toast} testId="aviso-equipo" />}
    </div>
  );
}
