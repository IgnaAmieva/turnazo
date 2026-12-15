'use client';

import { useActionState, useState, useTransition } from 'react';
import { inviteMemberAction, removeMemberAction, revokeInviteAction, setInvitePermissionsAction, setMemberPermissionsAction } from '@/app/actions/team';
import { DEFAULT_PERMS, PERMS, cleanPerms, permLabel, type Perm } from '@/lib/panel-perms';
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

/** "Agenda y turnos, Caja, Stock y ventas" (los nombres ya tienen "y" adentro: solo comas) */
function listaPerms(perms: readonly Perm[]): string {
  return cleanPerms([...perms]).map(permLabel).join(', ');
}

/** El mensaje para mandarle a quien se invita (mail o WhatsApp). */
export function inviteMessage(venueName: string, email: string, loginUrl: string, perms: readonly Perm[] = DEFAULT_PERMS) {
  const ve = perms.length ? ` y vas a poder usar: ${listaPerms(perms)}.` : '.';
  return `¡Hola! Te sumé al equipo de ${venueName} en Depoturnos. ` +
    `Entrá con este mail (${email}) en ${loginUrl} — si todavía no tenés cuenta, creala con ese mismo mail —${ve}`;
}

/** Las casillas de secciones. name="perm" para el formulario de invitar. */
function PermBoxes({ value, onChange, idPrefix, name }: {
  value: readonly Perm[]; onChange: (v: Perm[]) => void; idPrefix: string; name?: string;
}) {
  return (
    <ul className="space-y-1" data-testid={`${idPrefix}-casillas`}>
      {PERMS.map((p) => {
        const id = `${idPrefix}-${p.key}`;
        const on = value.includes(p.key);
        return (
          <li key={p.key}>
            <label htmlFor={id} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
              <input id={id} type="checkbox" name={name} value={p.key} checked={on} data-testid={`perm-${p.key}`}
                onChange={() => onChange(on ? value.filter((x) => x !== p.key) : PERMS.map((x) => x.key).filter((k) => k === p.key || value.includes(k)))}
                className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--color-primary)]" />
              <span className="min-w-0">
                <span className="block font-bold">{p.label}</span>
                <span className="block text-xs text-ink-muted">{p.hint}</span>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** Lo que tiene habilitado, en chips, y el botón para cambiarlo. */
function PermsRow({ perms, canEdit, onSave, testId }: {
  perms: Perm[]; canEdit: boolean; onSave: (v: Perm[]) => Promise<string | null>; testId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Perm[]>(perms);
  const [err, setErr] = useState<string | null>(null);
  const [saving, start] = useTransition();
  return (
    <div className="mt-2" data-testid={testId}>
      {!editing && (
        <div className="flex flex-wrap items-center gap-1.5">
          {perms.length === 0
            ? <span className="text-xs font-bold text-warning" data-testid="sin-secciones">Sin secciones habilitadas</span>
            : perms.map((p) => (
              <span key={p} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold" data-testid="perm-chip">{permLabel(p)}</span>
            ))}
          {canEdit && (
            <button type="button" onClick={() => { setDraft(perms); setErr(null); setEditing(true); }} data-testid="cambiar-permisos"
              className="min-h-11 rounded-full px-3 text-sm font-bold underline underline-offset-4">
              Cambiar
            </button>
          )}
        </div>
      )}
      {editing && (
        <div className="rounded-2xl border border-line p-2">
          <p className="px-2 pb-1 text-sm font-extrabold">Qué puede usar</p>
          <PermBoxes value={draft} onChange={setDraft} idPrefix={`${testId}-edit`} />
          {err && <p role="alert" className="px-2 text-sm font-bold text-danger">{err}</p>}
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={saving} data-testid="guardar-permisos"
              onClick={() => start(async () => { const e = await onSave(draft); if (e) setErr(e); else setEditing(false); })}
              className="min-h-12 flex-1 rounded-2xl bg-primary font-extrabold text-on-primary disabled:opacity-60">
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="min-h-12 rounded-2xl px-4 font-bold text-ink-muted">Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TeamScreen({ venueId, venueName, me, members, invites, loginUrl, now, hasPerms = true }: {
  venueId: string; venueName: string; me: string; members: TeamMember[]; invites: TeamInvite[]; loginUrl: string; now: number;
  /** false: falta la 041 (no se pueden elegir permisos todavía) */
  hasPerms?: boolean;
}) {
  const [newPerms, setNewPerms] = useState<Perm[]>(DEFAULT_PERMS);
  const [state, action, inviting] = useActionState(inviteMemberAction.bind(null, venueId), null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const savePerms = async (fn: () => Promise<{ error?: string }>, who: string): Promise<string | null> => {
    const r = await fn();
    if (r.error) return r.error;
    setToast(`Guardado: lo que puede usar ${who}`);
    setTimeout(() => setToast(null), 4000);
    return null;
  };

  const run = (fn: () => Promise<{ error?: string } | null>, done: string) => start(async () => {
    setError(null);
    const r = await fn();
    if (r?.error) { setError(r.error); return; }
    setToast(done);
    setTimeout(() => setToast(null), 4000);
  });

  const invited = state?.ok ? state.invitedEmail! : null;
  const msg = invited ? inviteMessage(venueName, invited, loginUrl, hasPerms ? newPerms : undefined) : '';

  return (
    <div className="mx-auto max-w-2xl" data-testid="equipo">
      <p className="truncate text-xs text-ink-muted">{venueName}</p>
      <h1 className="mb-4 text-2xl font-extrabold">Equipo</h1>

      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {members.map((m) => (
          <li key={m.profile_id} className="border-b border-line px-4 py-3 last:border-b-0" data-testid="miembro">
            <div className="flex items-center gap-3">
            <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-extrabold
              ${m.role === 'owner' ? 'bg-primary text-accent' : 'bg-surface-2'}`}>{initials(m.name)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-extrabold">{m.name}{m.profile_id === me ? ' (vos)' : ''}</span>
              <span className="block truncate text-xs text-ink-muted">{m.email}</span>
            </span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${m.role === 'owner' ? 'bg-primary text-on-primary' : 'bg-accent text-on-accent'}`}>
              {m.role === 'owner' ? 'Dueño' : 'Empleado'}
            </span>
            {m.role !== 'owner' && (
              <button type="button" disabled={pending} data-testid="sacar"
                onClick={() => run(() => removeMemberAction(venueId, m.profile_id), `Sacaste a ${m.name} del equipo`)}
                className="min-h-11 shrink-0 rounded-full px-3 text-sm font-bold text-danger underline underline-offset-4">
                Sacar
              </button>
            )}
            </div>
            {m.role !== 'owner' && (
              <div className="pl-14">
                <PermsRow perms={m.permissions} canEdit={hasPerms} testId="permisos-miembro"
                  onSave={(v) => savePerms(() => setMemberPermissionsAction(venueId, m.profile_id, v), m.name)} />
              </div>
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
              <PermsRow perms={i.permissions} canEdit={hasPerms} testId="permisos-invitacion"
                onSave={(v) => savePerms(() => setInvitePermissionsAction(venueId, i.id, v), i.email)} />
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
          {hasPerms ? (
            <fieldset data-testid="invitar-permisos">
              <legend className="mb-1 font-bold">Qué le habilitás</legend>
              <p className="mb-1 text-xs text-ink-muted">Arranca solo con la agenda. Lo podés cambiar cuando quieras.</p>
              <input type="hidden" name="perms_sent" value="1" />
              <PermBoxes value={newPerms} onChange={setNewPerms} idPrefix="invitar" name="perm" />
              <p className="mt-1 text-xs text-ink-muted">Suscripción, Mercado Pago, datos del complejo y equipo son solo tuyos.</p>
            </fieldset>
          ) : (
            <p className="text-xs text-ink-muted">Entra como <strong>empleado</strong> con agenda, turnos fijos, stock, caja y torneos. Cuando entre a Depoturnos con ese mail, ya va a ver tu complejo.</p>
          )}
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
        <p><strong>Dueño:</strong> todo. Además, solo vos: suscripción, Mercado Pago, datos del complejo y equipo.</p>
        <p className="mt-2"><strong>Empleado:</strong> solo las secciones que le habilitaste. Lo demás no le aparece en el menú, y si entra por un link le avisa que no lo tiene habilitado.</p>
        <p className="mt-2 text-xs text-ink-muted">Podés cambiarle las secciones o sacarlo cuando quieras. Cada turno, venta y cambio de stock muestra quién lo hizo.</p>
      </section>

      {toast && <UndoToast message={toast} testId="aviso-equipo" />}
    </div>
  );
}
