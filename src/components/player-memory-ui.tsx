'use client';

import { useEffect, type ReactNode } from 'react';
import { forgetPlayer, rememberPlayer, usePlayerMemory } from '@/lib/player-memory';

/** Guarda la localidad y el deporte que el jugador está mirando (sin UI). */
export function RememberSearch({
  localidad, deporte,
}: { localidad: { slug: string; nombre: string }; deporte: { slug: string; nombre: string } }) {
  useEffect(() => {
    rememberPlayer({ localidad, deporte });
  }, [localidad.slug, localidad.nombre, deporte.slug, deporte.nombre]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Botón "No soy yo": borra nombre, celular, localidad y deporte recordados. */
export function NotMeButton({ className = '', onForget }: { className?: string; onForget?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => { forgetPlayer(); onForget?.(); }}
      data-testid="no-soy-yo"
      className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface px-4
        text-sm font-extrabold text-ink hover:bg-surface-2 ${className}`}
    >
      No soy yo
    </button>
  );
}

/**
 * Inicio (V2a): el título de la portada con "No soy yo" en la misma línea y
 * "Hola, Juan" chiquito arriba, si hay datos recordados. Sin datos, solo el título.
 */
export function CoverGreeting({ children }: { children: ReactNode }) {
  const mem = usePlayerMemory();
  const known = !!(mem?.nombre || mem?.localidad);
  // Siempre la misma estructura (el título no se vuelve a montar cuando aparecen los datos recordados)
  return (
    <div className="flex items-end justify-between gap-2" data-testid={known ? 'hola' : undefined}>
      <div className="min-w-0">
        {mem?.nombre && <p className="text-sm leading-tight">Hola, {mem.nombre.split(/\s+/)[0]}</p>}
        {children}
      </div>
      {known && <button
        type="button"
        onClick={() => forgetPlayer()}
        data-testid="no-soy-yo"
        className="-mr-2 -mb-1 inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-sm font-extrabold underline underline-offset-4 hover:opacity-80"
      >
        No soy yo
      </button>}
    </div>
  );
}

