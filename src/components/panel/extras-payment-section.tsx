"use client";

import { useActionState } from "react";
import type { PanelActionState } from "@/app/actions/panel";
import { useSavedNotice } from "@/components/panel/saved-toast";

/** Extras que suma el jugador al reservar: ¿se pagan con la seña o en el complejo? */
export function ExtrasPaymentSection({ action, current, onlinePayments }: {
  action: (state: PanelActionState, formData: FormData) => Promise<PanelActionState>;
  current: "complejo" | "sena";
  onlinePayments: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  useSavedNotice(pending, state);

  const option = (value: "complejo" | "sena", title: string, hint: string) => (
    <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary">
      <input type="radio" name="extras_payment" value={value} defaultChecked={current === value} className="mt-1 h-5 w-5 accent-[var(--color-primary)]" />
      <span>
        <span className="block font-bold text-ink">{title}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
    </label>
  );

  return (
    <div className="rounded-2xl border border-line bg-surface p-6" data-testid="extras-pago">
      <h2 className="mb-1 text-lg font-semibold text-ink">Extras al reservar</h2>
      <p className="mb-4 text-sm text-ink-muted">
        Lo que el jugador suma desde la app (los productos con “Mostrar en la app al reservar”).
      </p>
      <form action={formAction} className="max-w-2xl space-y-3">
        {state?.error && <p className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">{state.error}</p>}
        {option("complejo", "Se pagan en el complejo", "Los cobrás vos cuando llega; quedan en “Falta cobrar” hasta que marcás el turno Cobrado.")}
        {option("sena", "Se pagan con la seña", onlinePayments
          ? "Se suman a la seña online. Si el turno no lleva seña, se pagan en el complejo."
          : "Necesita Mercado Pago conectado. Mientras tanto, se pagan en el complejo.")}
        <button type="submit" disabled={pending}
          className="min-h-11 rounded-xl bg-primary px-5 text-sm font-extrabold text-on-primary disabled:opacity-60">
          {pending ? "Guardando…" : "Guardar"}
        </button>
      </form>
    </div>
  );
}
