"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { endRecurringAction } from "@/app/actions/fijos";
import { showSaved } from "@/components/panel/saved-toast";
import { todayInMendoza } from "@/lib/slots";
import type { PanelActionState } from "@/app/actions/panel";

/** "Dar de baja" una serie: desde qué día deja de repetirse (por defecto, hoy). */
export default function EndRecurringButton({ venueId, recurringId, name }: { venueId: string; recurringId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [state, action, pending] = useActionState<PanelActionState, FormData>(async (prev, fd) => {
    const res = await endRecurringAction(prev, fd);
    if (!res?.error) { setOpen(false); showSaved("Turno fijo dado de baja"); router.refresh(); }
    return res;
  }, null);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} data-testid="baja-fijo"
        className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-line px-4 text-sm font-extrabold text-danger hover:bg-surface-2">
        Dar de baja
      </button>
    );
  }
  return (
    <form action={action} className="flex shrink-0 flex-col items-end gap-2" aria-label={`Dar de baja el turno fijo de ${name}`}>
      <input type="hidden" name="venue_id" value={venueId} />
      <input type="hidden" name="recurring_id" value={recurringId} />
      <label className="text-xs text-ink-muted">
        Desde
        <input type="date" name="from" defaultValue={todayInMendoza()} required
          className="ml-1 min-h-11 rounded-xl border border-line bg-surface px-2 text-sm text-ink" />
      </label>
      {state?.error && <p role="alert" className="text-xs text-danger">{state.error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-full px-3 text-sm text-ink-muted">Volver</button>
        <button type="submit" disabled={pending} data-testid="baja-fijo-confirmar"
          className="min-h-11 rounded-full border-2 border-danger bg-surface px-4 text-sm font-extrabold text-danger disabled:opacity-60">
          {pending ? "…" : "Confirmar"}
        </button>
      </div>
    </form>
  );
}
