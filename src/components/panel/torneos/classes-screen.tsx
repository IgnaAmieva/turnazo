'use client';

/**
 * Clases / entrenamientos: lista con días, horario, cancha, lugares/ocupados
 * (+ / − cuando alguien se suma o deja), precio y profe. Alta y edición en
 * su propia página (ClassForm).
 */
import Link from '@/components/panel/panel-link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { classTakenAction, deleteClassAction, saveClassAction } from '@/app/actions/torneos';
import { DAY_LETTERS, classSpotsLeft, daysLabel, hhmm } from '@/lib/torneos';
import { formatArgentinePhone } from '@/lib/phone';
import { pesos } from '@/lib/caja';
import type { ClassRow } from '@/lib/supabase/torneos-queries';
import { SportIcon } from '@/components/sport-art';

export default function ClassesList({ venueId, classes }: { venueId: string; classes: ClassRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (classes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-10 text-center" data-testid="sin-clases">
        <p aria-hidden="true" className="text-4xl">🎾</p>
        <p className="mt-2 font-extrabold">Todavía no cargaste clases</p>
        <p className="mt-1 text-sm text-ink-muted">Tocá “+ Clase”: días, horario, cancha y el WhatsApp del profe. La cancha queda bloqueada en ese horario.</p>
      </div>
    );
  }
  const step = (id: string, d: number) => start(async () => {
    setError(null);
    const r = await classTakenAction(venueId, id, d);
    if (r.error) setError(r.error); else router.refresh();
  });
  return (
    <>
      <ul className="space-y-3" data-testid="lista-clases">
        {classes.map((c) => {
          const left = classSpotsLeft(c);
          return (
            <li key={c.id} className="rounded-2xl border border-line bg-surface p-4" data-testid="clase">
              <Link href={`/panel/complejos/${venueId}/torneos/clases/${c.id}`} className="block">
                <span className="block text-xs font-extrabold uppercase tracking-wide text-[#2563eb] dark:text-[#93c5fd]">Entrenamiento · {hhmm(c.start_time)} a {hhmm(c.end_time)}</span>
                <span className="flex items-center gap-2 text-lg font-extrabold">
                  <span data-testid="clase-deporte" data-deporte={c.sport_slug} className="shrink-0"><SportIcon slug={c.sport_slug} className="h-6 w-6" /></span>
                  {c.name}
                </span>
                <span className="block text-sm text-ink-muted">{daysLabel(c.days)} · {c.court_name} · Prof. {c.coach_name} · {pesos(c.price)}</span>
              </Link>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-sm"><strong data-testid="clase-ocupados">{c.taken}</strong> de {c.capacity} ocupados · {left === 0 ? <strong>Completo</strong> : `quedan ${left}`}</span>
                <span className="flex gap-1">
                  <button type="button" disabled={pending || c.taken === 0} onClick={() => step(c.id, -1)} aria-label={`Uno menos en ${c.name}`}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-line text-lg font-extrabold disabled:opacity-40">−</button>
                  <button type="button" disabled={pending || left === 0} onClick={() => step(c.id, 1)} aria-label={`Uno más en ${c.name}`} data-testid="clase-mas"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-lg font-extrabold text-on-primary disabled:opacity-40">+</button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-2 text-sm font-bold text-danger">{error}</p>}
    </>
  );
}

export function ClassForm({ venueId, venueName, courts, klass }: {
  venueId: string; venueName: string; courts: { id: string; name: string; sport_name?: string }[]; klass: ClassRow | null;
}) {
  const router = useRouter();
  const c = klass;
  const [days, setDays] = useState<number[]>(c?.days ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const field = 'box-border min-w-0 max-w-full min-h-12 h-12 w-full rounded-xl border border-line bg-surface px-4 text-base focus:border-primary focus:outline-none';

  const submit = (fd: FormData) => start(async () => {
    setErrors({}); setError(null);
    fd.delete('days');
    for (const d of days) fd.append('days', String(d));
    const r = await saveClassAction(venueId, c?.id ?? null, fd);
    if (r.fieldErrors) { setErrors(r.fieldErrors); return; }
    if (r.error) { setError(r.error); return; }
    if (r.conflicts && r.conflicts.length > 0) { setConflicts(r.conflicts); return; }
    router.push(`/panel/complejos/${venueId}/torneos?tab=clases`);
  });
  const remove = () => start(async () => {
    if (!c) return;
    const r = await deleteClassAction(venueId, c.id);
    if (r.error) setError(r.error); else router.push(`/panel/complejos/${venueId}/torneos?tab=clases`);
  });

  if (conflicts) {
    return (
      <div className="mx-auto max-w-xl space-y-3" data-testid="clase-choques">
        <h1 className="text-2xl font-extrabold">Clase guardada</h1>
        <p className="rounded-2xl bg-warning-soft p-4 text-sm text-warning">
          Esos días la cancha ya tenía turnos, así que no se bloqueó: {conflicts.map((d) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`).join(', ')}.
          Revisalos en la agenda.
        </p>
        <Link href={`/panel/complejos/${venueId}/torneos?tab=clases`} className="flex min-h-12 items-center justify-center rounded-2xl bg-primary font-extrabold text-on-primary">Listo</Link>
      </div>
    );
  }

  return (
    <form action={submit} className="@container mx-auto min-w-0 max-w-xl space-y-4 pb-8" data-testid="clase-form">
      <div>
        <p className="truncate text-xs text-ink-muted">{venueName}</p>
        <h1 className="text-2xl font-extrabold">{c ? 'Editar entrenamiento' : 'Nuevo entrenamiento'}</h1>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-bold">Nombre</span>
        <input name="name" defaultValue={c?.name ?? ''} required maxLength={60} placeholder="Clase de 4ª y 5ª" className={field} data-testid="clase-nombre" />
        {errors.name && <span role="alert" className="text-sm text-danger">{errors.name}</span>}
      </label>
      <fieldset>
        <legend className="mb-1 text-sm font-bold">Días</legend>
        <div className="grid grid-cols-7 gap-1">
          {DAY_LETTERS.map((d) => {
            const on = days.includes(d.iso);
            return (
              <button key={d.iso} type="button" aria-pressed={on} aria-label={d.name} data-testid={`dia-${d.iso}`}
                onClick={() => setDays((s) => on ? s.filter((x) => x !== d.iso) : [...s, d.iso].sort())}
                className={`min-h-12 rounded-xl border font-extrabold ${on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface'}`}>
                {d.letter}
              </button>
            );
          })}
        </div>
        {errors.days && <span role="alert" className="text-sm text-danger">{errors.days}</span>}
      </fieldset>
      <div className="grid grid-cols-1 @min-[21rem]:grid-cols-2 gap-3 items-start [&>*]:min-w-0">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Desde</span>
          <input type="time" name="start_time" required defaultValue={c ? hhmm(c.start_time) : '20:00'} step={1800} className={field} data-testid="clase-desde" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Hasta</span>
          <input type="time" name="end_time" required defaultValue={c ? hhmm(c.end_time) : '21:30'} step={1800} className={field} data-testid="clase-hasta" />
        </label>
      </div>
      {errors.start_time && <span role="alert" className="text-sm text-danger">{errors.start_time}</span>}
      <label className="block">
        <span className="mb-1 block text-sm font-bold">Cancha</span>
        <select name="court_id" required defaultValue={c?.court_id ?? courts[0]?.id} className={field} data-testid="clase-cancha">
          {courts.map((ct) => <option key={ct.id} value={ct.id}>{ct.sport_name ? `${ct.name} · ${ct.sport_name}` : ct.name}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-1 @min-[21rem]:grid-cols-2 gap-3 items-start [&>*]:min-w-0">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Lugares</span>
          <input name="capacity" inputMode="numeric" required defaultValue={c?.capacity ?? 6} className={field} data-testid="clase-lugares" />
          {errors.capacity && <span role="alert" className="text-sm text-danger">{errors.capacity}</span>}
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Ocupados</span>
          <input name="taken" inputMode="numeric" required defaultValue={c?.taken ?? 0} className={field} data-testid="clase-ocupados-input" />
          {errors.taken && <span role="alert" className="text-sm text-danger">{errors.taken}</span>}
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-bold">Precio por mes</span>
        <span className="flex items-center gap-2"><span className="font-bold">$</span>
          <input name="price" inputMode="decimal" defaultValue={c ? String(c.price) : ''} placeholder="20000" className={field} data-testid="clase-precio" />
        </span>
        {errors.price && <span role="alert" className="text-sm text-danger">{errors.price}</span>}
      </label>
      <div className="grid grid-cols-1 @min-[21rem]:grid-cols-2 gap-3 items-start [&>*]:min-w-0">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Profe</span>
          <input name="coach_name" required maxLength={60} defaultValue={c?.coach_name ?? ''} placeholder="Martín" className={field} data-testid="clase-profe" />
          {errors.coach_name && <span role="alert" className="text-sm text-danger">{errors.coach_name}</span>}
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">WhatsApp</span>
          <input name="coach_phone" type="tel" required defaultValue={c ? formatArgentinePhone(c.coach_phone) : ''} placeholder="2622 55-1234" className={field} data-testid="clase-whatsapp" />
          {errors.coach_phone && <span role="alert" className="text-sm text-danger">{errors.coach_phone}</span>}
        </label>
      </div>
      <p className="text-xs text-ink-muted">La cancha queda bloqueada en ese horario (12 semanas, se renueva sola). Cuando alguien se suma, tocás + en “ocupados”.</p>
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{error}</p>}
      <button type="submit" disabled={pending || courts.length === 0} data-testid="publicar-clase"
        className="min-h-14 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent disabled:opacity-60">
        {pending ? 'Guardando…' : c ? 'Guardar cambios' : 'Publicar entrenamiento'}
      </button>
      {c && (
        <button type="button" onClick={remove} disabled={pending} data-testid="borrar-clase"
          className="min-h-11 w-full text-sm font-bold text-danger underline underline-offset-4">Borrar entrenamiento (libera la cancha)</button>
      )}
    </form>
  );
}
