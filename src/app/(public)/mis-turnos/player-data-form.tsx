'use client';

import { useActionState, useEffect } from 'react';
import { updatePlayerDataAction, type PlayerDataState } from '@/app/actions/auth';
import { rememberPlayer } from '@/lib/player-memory';
import { formatArgentinePhone } from '@/lib/phone';

const INPUT = `w-full min-h-11 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink shadow-sm
  focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25`;

/** Nombre y celular de la cuenta; al guardar, también quedan para el formulario de reserva. */
export default function PlayerDataForm({ nombre, telefono }: { nombre: string; telefono: string }) {
  const [state, action, pending] = useActionState<PlayerDataState, FormData>(updatePlayerDataAction, {});

  // Lo de la cuenta también queda para el formulario de reserva (en este dispositivo)
  useEffect(() => {
    if (nombre && telefono) rememberPlayer({ nombre, celular: formatArgentinePhone(telefono) });
  }, [nombre, telefono]);

  return (
    <form action={action} className="grid gap-3" data-testid="datos-form">
      <div>
        <label htmlFor="nombre" className="mb-1 block text-sm font-medium text-ink">Nombre y apellido</label>
        <input id="nombre" name="nombre" defaultValue={nombre} required maxLength={80} autoComplete="name" className={INPUT} />
        {state.fieldErrors?.nombre && <p className="mt-1 text-xs text-danger">{state.fieldErrors.nombre[0]}</p>}
      </div>
      <div>
        <label htmlFor="telefono" className="mb-1 block text-sm font-medium text-ink">Celular</label>
        <input id="telefono" name="telefono" type="tel" inputMode="tel" defaultValue={telefono} required autoComplete="tel" className={INPUT} />
        {state.fieldErrors?.telefono && <p className="mt-1 text-xs text-danger">{state.fieldErrors.telefono[0]}</p>}
      </div>
      {state.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} data-testid="datos-guardar"
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-extrabold text-on-primary disabled:opacity-60">
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {state.saved && <span role="status" data-testid="datos-guardados" className="text-sm font-semibold text-ink">Guardado</span>}
      </div>
    </form>
  );
}
