'use client';

/**
 * Inscriptos de un torneo: lista de duplas con "Pagó" / "Debe". Tocar una abre
 * la hoja: WhatsApp, marcar pagó (efectivo / transferencia) y "Mover de
 * categoría" (si la nueva no juega en este torneo: pasarlos a otro abierto de
 * esa categoría o sacarlos, y avisarles por WhatsApp).
 */
import Link from '@/components/panel/panel-link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Sheet, UndoToast } from '@/components/panel/sheet';
import { addTeamAction, moveTeamAction, teamPaidAction, closeTournamentAction } from '@/app/actions/torneos';
import { CATEGORIES, cat, categoryLabel, moveMessage, tournamentDates, STATE_LABEL, tournamentState, torneoLabel, torneoCats, unitLabel } from '@/lib/torneos';
import { formatArgentinePhone, buildWhatsAppUrl } from '@/lib/phone';
import { pesos } from '@/lib/caja';
import type { Team, Tournament } from '@/lib/supabase/torneos-queries';

export default function TeamsScreen({ venueId, venueName, tournament: t, teams, others, today, justCreated }: {
  venueId: string; venueName: string; tournament: Tournament; teams: Team[];
  /** Otros torneos del complejo, para "Mover de categoría" */
  others: Tournament[];
  today: string;
  justCreated?: boolean;
}) {
  const router = useRouter();
  // Se guarda el id, no la dupla: así la hoja muestra siempre lo último (si se abre justo después de "Pagó", ya pagó)
  const [openId, setOpenId] = useState<string | null>(null);
  // Al revalidar, la dupla movida deja la lista. Conservar solo su confirmación hasta cerrar.
  const [receipt, setReceipt] = useState<{ team: Team; message: string } | null>(null);
  const open = receipt?.team ?? (openId ? teams.find((x) => x.id === openId) ?? null : null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState(false);
  const [toast, setToast] = useState<string | null>(justCreated ? 'Torneo publicado' : null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const state = tournamentState(t, t.taken, today);
  const label = torneoLabel(t);
  const show = (m: string) => { setToast(m); setTimeout(() => setToast(null), 4000); };

  return (
    <div className="mx-auto max-w-2xl pb-8" data-testid="inscriptos">
      <Link href={`/panel/complejos/${venueId}/torneos`} className="inline-flex min-h-11 items-center text-sm text-ink-muted">← Torneos</Link>
      <p className="truncate text-xs text-ink-muted">{t.name} · {label} · {tournamentDates(t.start_date, t.end_date)}</p>
      <h1 className="text-2xl font-extrabold">Inscriptos · <span data-testid="ocupados">{t.taken}/{t.capacity}</span></h1>
      <p className="mb-3 text-sm text-ink-muted">
        <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-extrabold ${state === 'abierta' ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}>{STATE_LABEL[state]}</span>
        {pesos(t.price)} {t.sport === 'futbol' ? 'el equipo' : 'la pareja'}
      </p>

      <div className="mb-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setAdding(true)} disabled={t.taken >= t.capacity} data-testid="anotar-pareja"
          className="min-h-12 rounded-2xl border border-line bg-surface font-extrabold disabled:opacity-50">
          + Anotar {unitLabel(t.sport, 1)}
        </button>
        <button type="button" onClick={() => setNotice(true)} disabled={teams.length === 0} data-testid="mandar-aviso"
          className="min-h-12 rounded-2xl border border-line bg-surface font-extrabold disabled:opacity-50">
          Mandar aviso
        </button>
      </div>

      {teams.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-8 text-center text-ink-muted">
          Todavía no se anotó nadie. Los jugadores se anotan desde la app, o anotalos vos con “+ Anotar {unitLabel(t.sport, 1)}”.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {teams.map((tm) => (
            <li key={tm.id} className="flex items-center border-b border-line last:border-b-0">
              <button type="button" onClick={() => setOpenId(tm.id)} data-testid="dupla"
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-2 text-left hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-extrabold">{tm.player1} / {tm.player2}</span>
                  <span className="block text-xs text-ink-muted">{tm.category ? `${cat(tm.category)} · ` : ''}{formatArgentinePhone(tm.phone)}{tm.created_by ? '' : ' · desde la app'}</span>
                </span>
                {tm.paid_at
                  ? <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-extrabold text-on-accent" data-testid="pago">Pagó</span>
                  : <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-extrabold text-warning" data-testid="debe">Debe</span>}
              </button>
              <a href={buildWhatsAppUrl(tm.phone, `¡Hola ${tm.player1.split(' ')[0]}! Te escribimos de ${venueName} por el torneo ${t.name}.`)}
                target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp a ${tm.player1}`} data-testid="dupla-whatsapp"
                className="mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-lg">💬</a>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-muted">Tocás una dupla para marcar que pagó, escribirle o moverla de categoría. Lo cobrado entra solo en la Caja, como “Torneo”.</p>

      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <Link href={`/panel/complejos/${venueId}/torneos/${t.id}/editar`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Editar torneo</Link>
        {state !== 'terminado' && (
          <button type="button" disabled={pending} className="min-h-11 font-bold underline underline-offset-4"
            onClick={() => start(async () => {
              const r = await closeTournamentAction(venueId, t.id, !t.closed);
              if (r.error) setError(r.error); else { router.refresh(); show(t.closed ? 'Inscripción abierta' : 'Inscripción cerrada'); }
            })}>
            {t.closed ? 'Abrir la inscripción' : 'Cerrar la inscripción'}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-bold text-danger">{error}</p>}

      {open && (
        <TeamSheet key={open.id} venueId={venueId} venueName={venueName} tournament={t} team={open} others={others} today={today}
          moved={receipt} setMoved={({ message }) => setReceipt({ team: open, message })}
          onClose={() => { setOpenId(null); setReceipt(null); }}
          onDone={(m) => { setOpenId(null); setReceipt(null); router.refresh(); show(m); }} />
      )}
      <AddTeamSheet open={adding} venueId={venueId} tournament={t} onClose={() => setAdding(false)}
        onDone={() => { setAdding(false); router.refresh(); show('Pareja anotada'); }} />
      <Sheet open={notice} onClose={() => setNotice(false)} title="Mandar aviso" testId="hoja-aviso">
        <h2 className="pr-10 text-lg font-extrabold">Mandar aviso</h2>
        <p className="mb-3 text-sm text-ink-muted">Se abre WhatsApp con el mensaje listo para cada pareja.</p>
        <ul className="space-y-2">
          {teams.map((tm) => (
            <li key={tm.id}>
              <a href={buildWhatsAppUrl(tm.phone, `¡Hola ${tm.player1.split(' ')[0]}! Te escribimos de ${venueName} por el torneo ${t.name} (${tournamentDates(t.start_date, t.end_date)}).`)}
                target="_blank" rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4 font-bold">
                <span className="truncate">{tm.player1} / {tm.player2}</span><span aria-hidden="true">💬</span>
              </a>
            </li>
          ))}
        </ul>
      </Sheet>
      {toast && <UndoToast message={toast} testId="aviso-torneo" />}
    </div>
  );
}

function TeamSheet({ venueId, venueName, tournament: t, team, others, today, onClose, onDone, moved, setMoved }: {
  moved: { message: string } | null; setMoved: (value: { message: string }) => void;
  venueId: string; venueName: string; tournament: Tournament; team: Team; others: Tournament[]; today: string;
  onClose: () => void; onDone: (msg: string) => void;
}) {
  const [category, setCategory] = useState<number | null>(team.category);
  const [choice, setChoice] = useState<string>(''); // id de torneo o 'sacar'
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Sin categorías (fútbol, tenis sin nivel) no hay nada que mover
  const hasCats = t.cat_min !== null && t.cat_max !== null && category !== null;
  const inRange = (o: Tournament) => category !== null && o.cat_min !== null && o.cat_max !== null && category >= o.cat_min && category <= o.cat_max;
  const plays = !hasCats || inRange(t);
  const targets = others.filter((o) => o.id !== t.id && o.sport === t.sport && o.rama === t.rama && inRange(o)
    && tournamentState(o, o.taken, today) === 'abierta');

  const paid = (p: boolean, method?: 'efectivo' | 'transferencia') => start(async () => {
    setError(null);
    const r = await teamPaidAction(venueId, team.id, p, method);
    if (r.error) setError(r.error); else onDone(p ? `Pagó ${pesos(t.price)}` : 'Marcado como que debe');
  });

  const move = () => start(async () => {
    setError(null);
    const target = plays ? null : choice && choice !== 'sacar' ? choice : null;
    const r = await moveTeamAction(venueId, team.id, category!, target, !plays && choice === 'sacar');
    if (r.error || !r.result) { setError(r.error ?? 'No se pudo mover.'); return; }
    const dst = targets.find((o) => o.id === target);
    setMoved({
      message: moveMessage({
        player1: team.player1, venue: venueName, from: t.name, category: category!, result: r.result,
        target: dst ? { name: dst.name, dates: tournamentDates(dst.start_date, dst.end_date) } : null,
      }),
    });
  });

  return (
    <Sheet open onClose={onClose} title={`${team.player1} / ${team.player2}`} testId="hoja-dupla">
      {moved ? (
        <div className="space-y-3" data-testid="movida">
          <h2 className="pr-10 text-lg font-extrabold">Listo</h2>
          <p className="text-sm text-ink-muted">Avisales por WhatsApp:</p>
          <p className="rounded-xl bg-surface-2 p-3 text-sm">“{moved.message}”</p>
          <a href={buildWhatsAppUrl(team.phone, moved.message)} target="_blank" rel="noopener noreferrer" data-testid="avisar-cambio"
            className="flex min-h-12 items-center justify-center rounded-2xl bg-[#25D366] font-extrabold text-[#0b2e17]">
            💬 Avisar por WhatsApp
          </a>
          <button type="button" onClick={() => onDone('Dupla movida')} className="min-h-11 w-full font-bold underline underline-offset-4">Cerrar</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="pr-10">
            <p className="text-xs text-ink-muted">{t.sport === 'futbol' ? 'Equipo' : 'Dupla'}{team.category ? ` · anotada en ${cat(team.category)}` : ''}</p>
            <h2 className="text-xl font-extrabold">{team.player1} / {team.player2}</h2>
            <p className="text-sm text-ink-muted">{formatArgentinePhone(team.phone)} · {team.paid_at ? `Pagó${team.paid_method ? ` (${team.paid_method})` : ''}` : 'Debe'}</p>
          </div>
          <a href={buildWhatsAppUrl(team.phone, `¡Hola ${team.player1.split(' ')[0]}! Te escribimos de ${venueName} por el torneo ${t.name}.`)}
            target="_blank" rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center rounded-2xl border border-line font-extrabold">💬 WhatsApp</a>
          {/* Cobro: botones iguales, uno por forma de pago; si ya pagó, el usado queda marcado y aparece "Marcar que debe" */}
          <div className={`grid gap-2 ${team.paid_at ? 'grid-cols-3' : 'grid-cols-2'}`} data-testid="cobro-dupla">
            {(['efectivo', 'transferencia'] as const).map((m) => {
              const used = !!team.paid_at && team.paid_method === m;
              return (
                <button key={m} type="button" disabled={pending || !!team.paid_at} aria-pressed={used} onClick={() => paid(true, m)}
                  data-testid={m === 'efectivo' ? 'marcar-pago' : 'marcar-pago-transferencia'}
                  className="min-h-14 rounded-2xl border border-line bg-surface px-2 text-sm font-extrabold leading-tight
                    aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent disabled:[&:not([aria-pressed=true])]:opacity-50">
                  {used ? '✓ ' : ''}Pagó {m}
                </button>
              );
            })}
            {team.paid_at && (
              <button type="button" disabled={pending} onClick={() => paid(false)} data-testid="marcar-debe"
                className="min-h-14 rounded-2xl border border-line bg-surface px-2 text-sm font-extrabold leading-tight">Marcar que debe</button>
            )}
          </div>

          {hasCats && <fieldset>
            <legend className="mb-2 font-extrabold">Mover de categoría</legend>
            <div className="grid grid-cols-4 gap-2">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => { setCategory(c); setChoice(''); }}
                  data-testid={`mover-${c}`}
                  className={`min-h-11 rounded-xl border font-extrabold ${category === c ? 'border-primary bg-primary text-on-primary' : 'border-line'}`}>
                  {cat(c)}
                </button>
              ))}
            </div>
          </fieldset>}

          {category !== team.category && !plays && category !== null && (
            <div className="space-y-2 rounded-2xl border border-line p-3" data-testid="no-juega">
              <p className="text-sm">La {cat(category)} no juega en este torneo ({categoryLabel(t.cat_min!, t.cat_max!)}). ¿Qué hacemos?</p>
              {targets.map((o) => (
                <label key={o.id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary">
                  <input type="radio" name="destino" value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} className="h-5 w-5 accent-[var(--color-primary)]" />
                  <span>
                    <span className="block font-extrabold">Pasarlos al {o.name} {categoryLabel(o.cat_min!, o.cat_max!)}</span>
                    <span className="block text-xs text-ink-muted">{tournamentDates(o.start_date, o.end_date)} · quedan {o.capacity - o.taken} lugares</span>
                  </span>
                </label>
              ))}
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary">
                <input type="radio" name="destino" value="sacar" checked={choice === 'sacar'} onChange={() => setChoice('sacar')} className="h-5 w-5 accent-[var(--color-primary)]" data-testid="sacarlos" />
                <span className="font-extrabold">Sacarlos de este torneo</span>
              </label>
              {targets.length === 0 && <p className="text-xs text-ink-muted">No hay otro torneo abierto de {cat(category!)} con lugar.</p>}
              <p className="text-xs text-ink-muted">Les avisamos por WhatsApp el cambio.</p>
            </div>
          )}

          {error && <p role="alert" className="text-sm font-bold text-danger">{error}</p>}
          {category !== team.category && (
            <button type="button" onClick={move} disabled={pending || (!plays && !choice)} data-testid="mover"
              className="min-h-12 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent disabled:opacity-50">
              {pending ? 'Moviendo…' : !plays && choice === 'sacar' ? 'Sacarlos del torneo' : `Mover a ${cat(category!)}`}
            </button>
          )}
          {category !== team.category && !plays && !choice && (
            <p className="-mt-2 text-center text-sm text-ink-muted" data-testid="elegi-que-hacemos">Elegí qué hacemos con la pareja</p>
          )}
        </div>
      )}
    </Sheet>
  );
}

function AddTeamSheet({ open, venueId, tournament: t, onClose, onDone }: {
  open: boolean; venueId: string; tournament: Tournament; onClose: () => void; onDone: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cats = torneoCats(t);
  const field = 'min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base focus:border-primary focus:outline-none';
  const submit = (fd: FormData) => start(async () => {
    setErrors({}); setError(null);
    const r = await addTeamAction(venueId, t.id, fd);
    if (r.fieldErrors) { setErrors(r.fieldErrors); return; }
    if (r.error) { setError(r.error); return; }
    onDone();
  });
  return (
    <Sheet open={open} onClose={onClose} title={`Anotar ${unitLabel(t.sport, 1)}`} testId="hoja-anotar">
      <form action={submit} className="space-y-3">
        <h2 className="pr-10 text-lg font-extrabold">Anotar {unitLabel(t.sport, 1)}</h2>
        <TeamFields errors={errors} cats={cats} field={field} sport={t.sport} />
        {error && <p role="alert" className="text-sm font-bold text-danger">{error}</p>}
        <button type="submit" disabled={pending} data-testid="anotar-guardar"
          className="min-h-12 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent disabled:opacity-60">
          {pending ? 'Anotando…' : 'Anotar'}
        </button>
      </form>
    </Sheet>
  );
}

/** Los campos de la dupla (los usa también el "Anotarme" del jugador). */
export function TeamFields({ errors, cats, field, defaultCategory, sport }: {
  errors: Record<string, string>; cats: number[]; field: string; defaultCategory?: number; sport?: string;
}) {
  const futbol = sport === 'futbol';
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">{futbol ? 'Equipo' : 'Jugador 1'}</span>
          <input name="player1" required maxLength={60} autoComplete="name" className={field} data-testid="jugador1" />
          {errors.player1 && <span role="alert" className="text-sm text-danger">{errors.player1}</span>}
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">{futbol ? 'Capitán' : 'Jugador 2'}</span>
          <input name="player2" required maxLength={60} className={field} data-testid="jugador2" />
          {errors.player2 && <span role="alert" className="text-sm text-danger">{errors.player2}</span>}
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-bold">Celular</span>
        <input name="phone" type="tel" required autoComplete="tel" placeholder="2622 123456" className={field} data-testid="dupla-celular" />
        {errors.phone && <span role="alert" className="text-sm text-danger">{errors.phone}</span>}
      </label>
      {cats.length > 0 && <fieldset>
        <legend className="mb-1 text-sm font-bold">Categoría</legend>
        <div className="flex gap-2">
          {cats.map((c) => (
            <label key={c} className="flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-line font-extrabold has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-on-primary">
              <input type="radio" name="category" value={c} defaultChecked={(defaultCategory ?? cats[0]) === c} className="sr-only" data-testid={`dupla-cat-${c}`} />
              {cat(c)}
            </label>
          ))}
        </div>
        {errors.category && <span role="alert" className="text-sm text-danger">{errors.category}</span>}
      </fieldset>}
    </>
  );
}
