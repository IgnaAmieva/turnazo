"use client";

import { startTransition, useActionState, useState } from "react";
import { createRecurringAction } from "@/app/actions/fijos";
import type { PanelActionState } from "@/app/actions/panel";
import { WEEKDAYS, weekdayOf } from "@/lib/fijos";

type Court = { id: string; name: string; sport_name: string; slot_minutes: number };

const INPUT = "box-border w-full min-w-0 max-w-full h-12 min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";
const LABEL = "mb-1 block text-sm font-extrabold text-ink";

/** Formulario del turno fijo: cancha, día, hora, duración, nombre, celular, desde y hasta (opcional). */
export default function RecurringForm({ venueId, courts, initial }: {
  venueId: string; courts: Court[]; initial: { fecha: string; cancha: string; hora: string };
}) {
  const [state, action, pending] = useActionState<PanelActionState, FormData>(createRecurringAction, null);
  const [courtId, setCourtId] = useState(initial.cancha);
  const slot = courts.find((c) => c.id === courtId)?.slot_minutes ?? 90;
  const durations = Array.from(new Set([slot, 60, 90, 120].filter((d) => d >= 30 && d <= 300))).sort((a, b) => a - b);
  const err = (k: string) => state?.fieldErrors?.[k]?.[0];

  return (
    // onSubmit (no action=): si vuelve con un error, lo escrito no se borra
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}
      className="@container grid min-w-0 grid-cols-1 gap-4" data-testid="form-fijo">
      <input type="hidden" name="venue_id" value={venueId} />
      {state?.error && <p role="alert" className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-danger">{state.error}</p>}

      <div>
        <label htmlFor="court_id" className={LABEL}>Cancha</label>
        <select id="court_id" name="court_id" value={courtId} onChange={(e) => setCourtId(e.target.value)} className={INPUT}>
          {courts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.sport_name ? ` · ${c.sport_name}` : ""}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 @min-[21rem]:grid-cols-2 gap-3 items-start [&>*]:min-w-0">
        <div>
          <label htmlFor="weekday" className={LABEL}>Día</label>
          <select id="weekday" name="weekday" defaultValue={weekdayOf(initial.fecha)} className={INPUT}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="start_time" className={LABEL}>Hora</label>
          <input id="start_time" name="start_time" type="time" step={1800} required defaultValue={initial.hora} className={INPUT} />
          {err("start_time") && <p className="mt-1 text-xs text-danger">{err("start_time")}</p>}
        </div>
      </div>

      <div>
        <label htmlFor="duration_min" className={LABEL}>Duración</label>
        <select id="duration_min" name="duration_min" key={slot} defaultValue={slot} className={INPUT}>
          {durations.map((d) => <option key={d} value={d}>{d} minutos</option>)}
        </select>
      </div>

      <div>
        <label htmlFor="name" className={LABEL}>Nombre</label>
        <input id="name" name="name" required maxLength={60} autoComplete="off" className={INPUT} />
        {err("name") && <p className="mt-1 text-xs text-danger">{err("name")}</p>}
      </div>
      <div>
        <label htmlFor="phone" className={LABEL}>Celular</label>
        <input id="phone" name="phone" type="tel" inputMode="tel" required placeholder="261 555 1234" className={INPUT} />
        {err("phone") && <p className="mt-1 text-xs text-danger">{err("phone")}</p>}
      </div>

      <div className="grid grid-cols-1 @min-[21rem]:grid-cols-2 gap-3 items-start [&>*]:min-w-0">
        <div>
          <label htmlFor="starts_on" className={LABEL}>Desde</label>
          <input id="starts_on" name="starts_on" type="date" required defaultValue={initial.fecha} className={INPUT} />
        </div>
        <div>
          <label htmlFor="ends_on" className={LABEL}>Hasta <span className="font-normal text-ink-muted">(opcional)</span></label>
          <input id="ends_on" name="ends_on" type="date" className={INPUT} />
          {err("ends_on") && <p className="mt-1 text-xs text-danger">{err("ends_on")}</p>}
        </div>
      </div>

      <button type="submit" disabled={pending} data-testid="guardar-fijo"
        className="min-h-12 rounded-2xl bg-primary text-base font-extrabold text-on-primary disabled:opacity-60">
        {pending ? "Guardando…" : "Guardar turno fijo"}
      </button>
    </form>
  );
}
