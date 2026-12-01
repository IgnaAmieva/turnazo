'use client';

/**
 * Lo que ve el jugador (033):
 *  - Día de torneo: tarjeta con la copa animada, la categoría, los lugares que
 *    quedan y "Anotarme" (la dupla: los dos nombres, el celular y la categoría).
 *  - Entrenamiento: tarjeta azul; al tocarla, los datos y "Hablar con el profe"
 *    (WhatsApp con el mensaje listo).
 *  - Ranking del complejo, con filtros por rama y categoría.
 *  - Aviso al entrar: el torneo abierto más cercano; se cierra con ✕ y no vuelve
 *    a aparecer para ese torneo.
 */
import Link from 'next/link';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '@/components/panel/sheet';
import { TurnstileSlot, useTurnstile } from '@/components/turnstile';
import { registerTeamAction, type TorneoResult } from '@/app/actions/torneos';
import { usePlayerMemory } from '@/lib/player-memory';
import { CATEGORIES, RAMAS, cat, categoryLabel, classSpotsLeft, daysLabel, hhmm, points, profeMessage, ramaLabel, sortRanking, tournamentDates, winsLabel, type Rama, torneoLabel, torneoCats } from '@/lib/torneos';
import { buildWhatsAppUrl, formatArgentinePhone } from '@/lib/phone';
import { venueLogoUrl } from '@/lib/venue-logo';
import type { ClassRow, NextTournament, RankingPlayer, Tournament } from '@/lib/supabase/torneos-queries';

const money = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`;
const field = 'min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink focus:border-primary focus:outline-none';

export function Cup({ size = 'text-4xl' }: { size?: string }) {
  return <span aria-hidden="true" className={`copa-anim inline-block ${size}`}>🏆</span>;
}

// ---------------------------------------------------------------------------
// Torneo
// ---------------------------------------------------------------------------

export function TournamentCard({ t, venueName }: { t: Tournament; venueName: string }) {
  const [open, setOpen] = useState(false);
  const left = Math.max(0, t.capacity - t.taken);
  const flyer = venueLogoUrl(t.flyer_path);
  const canJoin = left > 0 && !t.closed;
  return (
    <section className="mt-4 overflow-hidden rounded-3xl bg-primary text-on-primary" data-testid="torneo-dia" aria-label={`Torneo ${t.name}`}>
      {flyer && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={flyer} alt={`Flyer de ${t.name}`} className="max-h-56 w-full object-cover" />
      )}
      <div className="p-4">
        <div className="flex items-center gap-3">
          <Cup />
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wide text-accent">Hay torneo</p>
            <h3 className="text-xl font-extrabold leading-tight">{t.name}</h3>
          </div>
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-[#FDE68A] px-2.5 py-1 text-xs font-extrabold text-[#5b3d00]">{torneoLabel(t)}</span>
          <span className="font-extrabold" data-testid="torneo-lugares">{left > 0 ? `quedan ${left} lugar${left !== 1 ? 'es' : ''}` : 'Completo'}</span>
          <span className="w-full opacity-90">{tournamentDates(t.start_date, t.end_date)} · {money(t.price)} {t.sport === 'futbol' ? 'el equipo' : 'la pareja'}</span>
        </p>
        {canJoin ? (
          <button type="button" onClick={() => setOpen(true)} data-testid="anotarme"
            className="mt-3 min-h-12 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent">Anotarme</button>
        ) : (
          <p className="mt-3 rounded-2xl bg-white/10 px-4 py-3 text-center text-sm font-bold">{t.closed ? 'La inscripción está cerrada.' : 'El torneo está completo.'}</p>
        )}
      </div>
      {open && <RegisterSheet t={t} venueName={venueName} onClose={() => setOpen(false)} />}
    </section>
  );
}

function RegisterSheet({ t, venueName, onClose }: { t: Tournament; venueName: string; onClose: () => void }) {
  const [state, action, pending] = useActionState<TorneoResult | null, FormData>(registerTeamAction.bind(null, t.id), null);
  const formRef = useRef<HTMLFormElement>(null);
  const captcha = useTurnstile(formRef, state, 'torneo');
  const mem = usePlayerMemory();
  const cats = torneoCats(t);
  const errors = state?.fieldErrors ?? {};

  return (
    <Sheet open onClose={onClose} title={`Anotarme en ${t.name}`} testId="hoja-anotarme">
      {state?.ok ? (
        <div className="space-y-3 text-center" data-testid="anotados">
          <Cup size="text-5xl" />
          <h2 className="text-xl font-extrabold">¡Listo, quedaron anotados!</h2>
          <p className="text-sm text-ink-muted">{t.name} · {tournamentDates(t.start_date, t.end_date)}. {venueName} les va a escribir por WhatsApp para coordinar el pago y los horarios.</p>
          <button type="button" onClick={onClose} className="min-h-12 w-full rounded-2xl bg-primary font-extrabold text-on-primary">Listo</button>
        </div>
      ) : (
        <form ref={formRef} action={action} onSubmit={(e) => { if (!captcha.guardSubmit(e)) return; }} className="space-y-3">
          <div className="pr-10">
            <p className="text-xs font-extrabold uppercase tracking-wide text-ink-muted">Torneo · {venueName}</p>
            <h2 className="text-xl font-extrabold">{t.name}</h2>
            <p className="text-sm text-ink-muted">{torneoLabel(t)} · {money(t.price)} {t.sport === 'futbol' ? 'el equipo' : 'la pareja'}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-sm font-bold">{t.sport === 'futbol' ? 'Nombre del equipo' : 'Vos'}</span>
              <input name="player1" required maxLength={60} autoComplete={t.sport === 'futbol' ? 'off' : 'name'} defaultValue={t.sport === 'futbol' ? '' : mem?.nombre ?? ''} className={field} data-testid="jugador1" />
              {errors.player1 && <span role="alert" className="text-sm text-danger">{errors.player1}</span>}
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold">{t.sport === 'futbol' ? 'Capitán' : 'Tu compañero/a'}</span>
              <input name="player2" required maxLength={60} defaultValue={t.sport === 'futbol' ? mem?.nombre ?? '' : ''} className={field} data-testid="jugador2" />
              {errors.player2 && <span role="alert" className="text-sm text-danger">{errors.player2}</span>}
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-bold">Tu celular</span>
            <input name="phone" type="tel" required autoComplete="tel" defaultValue={mem?.celular ? formatArgentinePhone(mem.celular) : ''} placeholder="2622 123456" className={field} data-testid="dupla-celular" />
            {errors.phone && <span role="alert" className="text-sm text-danger">{errors.phone}</span>}
          </label>
          {cats.length > 0 && <fieldset>
            <legend className="mb-1 text-sm font-bold">{t.sport === 'tenis' ? 'Nivel de la pareja' : 'Categoría de la pareja'}</legend>
            <div className="flex gap-2">
              {cats.map((c) => (
                <label key={c} className="flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-line font-extrabold has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-on-primary">
                  <input type="radio" name="category" value={c} defaultChecked={c === cats[0]} className="sr-only" data-testid={`dupla-cat-${c}`} />
                  {cat(c)}
                </label>
              ))}
            </div>
          </fieldset>}
          {state?.error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" data-testid="anotarme-error">{state.error}</p>}
          <TurnstileSlot boxRef={captcha.boxRef} status={captcha.status} errorKind={captcha.errorKind} retry={captcha.retry} />
          <button type="submit" disabled={pending || captcha.waiting} data-testid="anotarme-enviar"
            className="min-h-12 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent disabled:opacity-60">
            {pending ? 'Anotando…' : captcha.waiting ? 'Verificando…' : 'Anotarnos'}
          </button>
          <p className="text-center text-xs text-ink-muted">El pago se arregla con el complejo.</p>
        </form>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Entrenamientos
// ---------------------------------------------------------------------------

export function ClassCard({ c, venueName }: { c: ClassRow; venueName: string }) {
  const [open, setOpen] = useState(false);
  const left = classSpotsLeft(c);
  const msg = profeMessage({ profe: c.coach_name, days: c.days, start: c.start_time, venue: venueName });
  const blue = 'text-[#1d4ed8] dark:text-[#93c5fd]';
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="entrenamiento"
        className={`mt-3 flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left
          ${left > 0 ? 'border-[#3b82f6] bg-[#eff6ff] dark:bg-[#172554]' : 'border-dashed border-line bg-surface'}`}>
        <span aria-hidden="true" className="text-3xl">🎾</span>
        <span className="min-w-0 flex-1">
          <span className={`block text-xs font-extrabold uppercase tracking-wide ${blue}`}>Entrenamiento · {hhmm(c.start_time)} a {hhmm(c.end_time)}</span>
          <span className="block truncate text-lg font-extrabold text-ink">{c.name}</span>
          <span className="block text-xs text-ink-muted">Prof. {c.coach_name} · {c.court_name} · {left > 0 ? <strong className={blue}>quedan {left} lugar{left !== 1 ? 'es' : ''}</strong> : 'Completo'}</span>
        </span>
        <span aria-hidden="true" className={`text-xl ${blue}`}>→</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={c.name} testId="hoja-entrenamiento">
        <div className="space-y-3">
          <div className="pr-10">
            <p className="text-xs font-extrabold uppercase tracking-wide text-[#1d4ed8] dark:text-[#93c5fd]">Entrenamiento · {venueName}</p>
            <h2 className="text-2xl font-extrabold">{c.name}</h2>
          </div>
          <ul className="overflow-hidden rounded-2xl border border-line text-sm">
            <li className="flex min-h-12 items-center gap-3 border-b border-line px-4"><span aria-hidden="true">🗓</span>{daysLabel(c.days)} · {hhmm(c.start_time)} a {hhmm(c.end_time)}</li>
            <li className="flex min-h-12 items-center gap-3 border-b border-line px-4"><span aria-hidden="true">👥</span>{c.capacity} lugares · {left > 0 ? <strong className="text-[#1d4ed8] dark:text-[#93c5fd]">quedan {left}</strong> : <strong>Completo</strong>}</li>
            <li className="flex min-h-12 items-center gap-3 border-b border-line px-4"><span aria-hidden="true">🧑‍🏫</span>Prof. {c.coach_name} · {formatArgentinePhone(c.coach_phone)}</li>
            <li className="flex min-h-12 items-center gap-3 px-4"><span aria-hidden="true">💲</span>{c.price > 0 ? `${money(c.price)} por mes` : 'Consultá el precio'}</li>
          </ul>
          <div className="rounded-2xl border border-line p-3 text-sm">
            <p className="text-xs font-bold text-ink-muted">Mensaje que se le manda al profe:</p>
            <p className="mt-1" data-testid="mensaje-profe">“{msg}”</p>
          </div>
          <a href={buildWhatsAppUrl(c.coach_phone, msg)} target="_blank" rel="noopener noreferrer" data-testid="hablar-profe"
            className="flex min-h-12 items-center justify-center rounded-2xl bg-[#25D366] text-lg font-extrabold text-[#0b2e17]">
            💬 Hablar con el profe
          </a>
        </div>
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------------------
// Ranking (público)
// ---------------------------------------------------------------------------

export function PublicRanking({ players }: { players: RankingPlayer[] }) {
  const ramas = RAMAS.filter((r) => players.some((p) => p.rama === r.value));
  const [rama, setRama] = useState<Rama>(ramas[0]?.value ?? 'masculino');
  const [category, setCategory] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const cats = CATEGORIES.filter((c) => players.some((p) => p.rama === rama && p.category === c));
  const rows = useMemo(() => sortRanking(players.filter((p) => p.rama === rama && (category === null || p.category === category))), [players, rama, category]);
  if (players.length === 0) return null;
  const chip = 'flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-extrabold';
  const shown = all ? rows : rows.slice(0, 10);
  return (
    <section className="mt-8" aria-labelledby="ranking-titulo" data-testid="ranking-publico">
      <h2 id="ranking-titulo" className="text-xl font-extrabold text-ink">Ranking</h2>
      {ramas.length > 1 && (
        <div className="mt-2 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" role="group" aria-label="Rama">
          {ramas.map((r) => (
            <button key={r.value} type="button" aria-pressed={rama === r.value} onClick={() => { setRama(r.value); setCategory(null); }}
              className={`min-h-11 rounded-xl font-extrabold ${rama === r.value ? 'bg-primary text-on-primary' : 'text-ink-muted'}`}>{r.label}</button>
          ))}
        </div>
      )}
      <p className="mb-1.5 mt-3 text-sm font-extrabold text-ink" id="ranking-pub-cat">
        Categoría{ramas.length === 1 ? <span className="font-normal text-ink-muted"> · {ramas[0].label}</span> : null}
      </p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-labelledby="ranking-pub-cat">
        <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)}
          className={`${chip} ${category === null ? 'border-primary bg-accent text-on-accent' : 'border-line bg-surface text-ink'}`}>Todas</button>
        {cats.map((c) => (
          <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
            className={`${chip} ${category === c ? 'border-primary bg-accent text-on-accent' : 'border-line bg-surface text-ink'}`}>{cat(c)}</button>
        ))}
      </div>
      <ol className="mt-2 overflow-hidden rounded-2xl border border-line bg-surface">
        {shown.map((p, i) => (
          <li key={p.id} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-b-0" data-testid="ranking-fila">
            <span className={`w-6 text-center text-lg font-extrabold ${i < 3 ? 'text-warning' : 'text-ink-muted'}`}>{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-extrabold text-ink">{p.name} <span className="text-xs font-normal text-ink-muted">· {cat(p.category)}</span></span>
              <span className="block truncate text-xs text-ink-muted">{winsLabel(p.wins)}</span>
            </span>
            <span className="text-lg font-extrabold text-ink">{points(p.points)}</span>
          </li>
        ))}
      </ol>
      {rows.length > 10 && !all && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 min-h-11 text-sm font-bold text-ink underline underline-offset-4">Ver los {rows.length}</button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Aviso al entrar
// ---------------------------------------------------------------------------

const seenKey = (id: string) => `depoturnos-torneo-visto-${id}`;

/**
 * El torneo abierto más cercano. Se cierra con ✕ (o al tocar "Anotarme" /
 * "Ver todos") y no vuelve a aparecer para ese torneo en este dispositivo.
 */
export function TournamentNotice({ t, href, allHref }: { t: NextTournament; href: string; allHref: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = true;
    try { seen = localStorage.getItem(seenKey(t.id)) === '1'; } catch { seen = false; }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- solo en el cliente: localStorage no existe en el servidor
    if (!seen) setShow(true);
  }, [t.id]);
  const dismiss = () => { try { localStorage.setItem(seenKey(t.id), '1'); } catch { /* sin almacenamiento: igual se cierra */ } setShow(false); };
  if (!show) return null;
  const left = Math.max(0, t.capacity - t.taken);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" data-testid="aviso-torneo-app">
      <div role="dialog" aria-modal="true" aria-label={`Torneo ${t.name}`} className="relative w-full max-w-sm rounded-3xl bg-primary p-6 text-on-primary shadow-xl">
        <button type="button" onClick={dismiss} aria-label="Cerrar" data-testid="cerrar-aviso-torneo"
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full text-xl hover:bg-white/10">✕</button>
        <Cup size="text-5xl" />
        <p className="mt-2 text-xs font-extrabold uppercase tracking-wide text-accent">Torneo · {t.venue_name}</p>
        <h2 className="text-2xl font-extrabold leading-tight">{t.name}</h2>
        <p className="mt-2 text-sm opacity-90">{torneoLabel(t)} · {tournamentDates(t.start_date, t.end_date)} · {money(t.price)} {t.sport === 'futbol' ? 'el equipo' : 'la pareja'}</p>
        <p className="mt-2 font-extrabold text-accent">Quedan {left} lugar{left !== 1 ? 'es' : ''}</p>
        <Link href={href} onClick={dismiss} data-testid="aviso-anotarme"
          className="mt-4 flex min-h-12 items-center justify-center rounded-2xl bg-accent text-lg font-extrabold text-on-accent">Anotarme</Link>
        <Link href={allHref} onClick={dismiss} className="mt-2 flex min-h-11 items-center justify-center text-sm opacity-90 underline-offset-4 hover:underline">
          Ver todos los torneos
        </Link>
      </div>
    </div>
  );
}
