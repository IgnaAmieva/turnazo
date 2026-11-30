'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import type { SubscriptionActionState } from '@/app/actions/subscription';

type Action = (prev: SubscriptionActionState, formData: FormData) => Promise<SubscriptionActionState>;

const fieldClass =
  'w-full rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink placeholder-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25';
const primaryBtn =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-extrabold text-on-primary hover:opacity-90 disabled:opacity-60';
const dangerOutline =
  'inline-flex min-h-11 items-center rounded-full border border-danger/60 bg-surface px-5 text-sm font-extrabold text-danger hover:bg-danger-soft';
const ghostBtn =
  'inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-5 text-sm font-extrabold text-ink hover:bg-surface-2';

/** "Activar suscripción": pide el mail de Mercado Pago y lleva a MP a cargar la tarjeta. */
export function ActivateSubscription({ action, defaultEmail, priceLabel, firstChargeLabel }: {
  action: Action; defaultEmail: string; priceLabel: string; firstChargeLabel: string;
}) {
  const [state, formAction, pending] = useActionState<SubscriptionActionState, FormData>(action, {});
  useEffect(() => {
    if (state.redirectUrl) window.location.assign(state.redirectUrl);
  }, [state.redirectUrl]);

  return (
    <form action={formAction} className="space-y-3" data-testid="activar-form">
      <div>
        <label htmlFor="payer_email" className="mb-1.5 block text-sm font-medium text-ink">
          Mail de tu cuenta de Mercado Pago
        </label>
        <input id="payer_email" name="payer_email" type="email" required autoComplete="email" maxLength={254}
          defaultValue={defaultEmail} className={fieldClass} data-testid="payer-email" />
        <p className="mt-1 text-xs text-ink-muted">
          Tiene que ser el mail con el que entrás a Mercado Pago; si no, Mercado Pago no acepta la suscripción.
        </p>
      </div>
      <p className="text-sm text-ink">
        {priceLabel} por mes. {firstChargeLabel}
      </p>
      {state.error && (
        <p role="alert" data-testid="suscripcion-error" className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending || !!state.redirectUrl} className={primaryBtn} data-testid="activar">
        {pending || state.redirectUrl ? 'Abriendo Mercado Pago…' : 'Activar suscripción'}
      </button>
    </form>
  );
}

/**
 * Botón con hoja de confirmación (Dar de baja / Arrepentimiento). Queda montado
 * aunque la acción ya no esté disponible (available = false) para que el
 * mensaje de "Listo" siga a la vista después de que la página se actualiza.
 */
export function ConfirmSubscriptionAction({ action, label, title, body, confirmLabel, testId, available = true }: {
  action: Action; label: string; title: string; body: string; confirmLabel: string; testId: string; available?: boolean;
}) {
  const [state, formAction, pending] = useActionState<SubscriptionActionState, FormData>(action, {});
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const [handled, setHandled] = useState<SubscriptionActionState | null>(null);
  if (state.ok && handled !== state) {
    setHandled(state);
    setOpen(false);
  }

  return (
    <>
      {state.ok && state.message && (
        <p role="status" data-testid={`${testId}-hecho`} className="mb-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink">
          {state.message}
        </p>
      )}
      {available && (
        <button type="button" onClick={() => setOpen(true)} className={dangerOutline} data-testid={testId}>
          {label}
        </button>
      )}
      <dialog ref={dialogRef} onClose={() => setOpen(false)} aria-labelledby={`${testId}-titulo`}
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-3xl border border-line bg-surface p-5 text-ink shadow-xl backdrop:bg-black/50">
        {open && (
          <form action={formAction} className="space-y-4">
            <h2 id={`${testId}-titulo`} className="text-lg font-extrabold">{title}</h2>
            <p className="text-sm">{body}</p>
            {state.error && (
              <p role="alert" data-testid={`${testId}-error`} className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">
                {state.error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className={ghostBtn}>Volver</button>
              <button type="submit" disabled={pending} data-testid={`${testId}-si`}
                className="inline-flex min-h-11 items-center rounded-full bg-danger px-5 text-sm font-extrabold text-bg hover:opacity-90 disabled:opacity-60">
                {pending ? 'Guardando…' : confirmLabel}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
