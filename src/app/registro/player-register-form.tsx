'use client';

import Link from 'next/link';
import { useActionState, useRef } from 'react';
import { registerPlayerAction, type AuthActionState } from '@/app/actions/auth';
import { TurnstileSlot, useTurnstile } from '@/components/turnstile';

const INPUT = `w-full min-h-11 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink
  placeholder-ink-muted shadow-sm focus:border-primary focus:outline-none focus:ring-2
  focus:ring-primary/25 disabled:opacity-50`;

/** Alta de la cuenta de jugador (036): nombre, teléfono, email y contraseña. */
export default function PlayerRegisterForm() {
  const [state, formAction, isPending] = useActionState<AuthActionState, FormData>(registerPlayerAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  const captcha = useTurnstile(formRef, state, 'registro');
  const busy = isPending || captcha.waiting;

  if (state.message) {
    return <div className="rounded-xl bg-surface-2 border border-line p-4 text-brand text-sm">{state.message}</div>;
  }

  const field = (id: string, label: string, type: string, autoComplete: string, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink mb-1.5">{label}</label>
      <input id={id} name={id} type={type} autoComplete={autoComplete} required disabled={isPending} className={INPUT}
        aria-invalid={state.fieldErrors?.[id] ? true : undefined} {...extra} />
      {state.fieldErrors?.[id] && <p className="mt-1 text-xs text-danger" data-testid={`error-${id}`}>{state.fieldErrors[id][0]}</p>}
    </div>
  );

  return (
    <form ref={formRef} action={formAction} onSubmit={(e) => { captcha.guardSubmit(e); }} className="space-y-4" data-testid="registro-jugador">
      {state.error && (
        <div role="alert" data-testid="registro-error" className="rounded-xl bg-danger-soft border border-danger/40 p-3 text-danger text-sm">{state.error}</div>
      )}
      {field('nombre', 'Nombre y apellido', 'text', 'name', { maxLength: 80 })}
      {field('telefono', 'Celular', 'tel', 'tel', { inputMode: 'tel', placeholder: '261 555 1234' })}
      {field('email', 'Email', 'email', 'email')}
      {field('password', 'Contraseña', 'password', 'new-password')}
      {field('confirm', 'Repetir contraseña', 'password', 'new-password')}
      <div>
        <label className="flex min-h-11 items-start gap-3 text-sm text-ink">
          <input id="terms" name="terms" type="checkbox" required disabled={isPending} data-testid="acepto-terminos"
            className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
          <span>
            Acepto los{' '}
            <Link href="/terminos#jugadores" target="_blank" className="font-semibold underline underline-offset-2">términos</Link>
            {' '}y la{' '}
            <Link href="/privacidad" target="_blank" className="font-semibold underline underline-offset-2">política de privacidad</Link>
          </span>
        </label>
        {state.fieldErrors?.terms && <p className="mt-1 text-xs text-danger" data-testid="terms-error">{state.fieldErrors.terms[0]}</p>}
      </div>
      <TurnstileSlot boxRef={captcha.boxRef} status={captcha.status} errorKind={captcha.errorKind} retry={captcha.retry} />
      <button type="submit" disabled={busy}
        className="w-full min-h-11 rounded-xl bg-primary py-2.5 text-sm font-extrabold text-on-primary shadow-sm hover:opacity-90 disabled:opacity-60">
        {isPending ? 'Creando cuenta…' : captcha.waiting ? 'Verificando…' : 'Crear cuenta'}
      </button>
    </form>
  );
}
