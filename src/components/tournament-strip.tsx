'use client';

/**
 * Franja de torneos dentro de la tarjeta de cancha del inicio (para
 * publicitarlos): 🏆 nombre · complejo · días, el estado ("Inscripción
 * abierta" / "En juego · ver torneo") y "Ver →" a la página del torneo.
 * Con más de uno, rotan solos cada 4 s (puntitos abajo) y se pasan deslizando
 * (scroll-snap). Tocar o deslizar frena la rotación. Máximo ~56 px de alto.
 * Sin torneos, no se muestra (la renderiza el inicio solo si hay alguno).
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SportIcon } from '@/components/sport-art';

export type StripItem = { id: string; title: string; venue: string; dates: string; status: string;
  /** Deporte del torneo (038): su ícono al lado del trofeo */
  sport?: string };

const ROTATE_MS = 4000;

export function TournamentStrip({ items }: { items: StripItem[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const many = items.length > 1;

  // Rotación automática (no con "reducir movimiento")
  useEffect(() => {
    if (!many || paused) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => {
      const el = track.current;
      if (!el) return;
      const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % items.length;
      el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
    }, ROTATE_MS);
    return () => window.clearInterval(t);
  }, [many, paused, items.length]);

  return (
    <div className="relative mt-2" data-testid="franja-torneos" aria-roledescription="carrusel" aria-label="Torneos">
      <div
        ref={track}
        onScroll={(e) => { const el = e.currentTarget; setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}
        onPointerDown={() => setPaused(true)}
        onFocus={() => setPaused(true)}
        className="flex snap-x snap-mandatory overflow-x-auto rounded-2xl bg-[var(--court-ink)] text-[var(--court-strip-ink)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((t, i) => (
          <div key={t.id} data-testid="torneo-franja" aria-hidden={many && i !== index ? true : undefined}
            className="flex h-12 w-full shrink-0 snap-start items-center gap-2 pb-1 pl-3 pr-1.5">
            <span aria-hidden="true" className="text-xl leading-none">🏆</span>
            {t.sport && <span data-testid="torneo-franja-deporte" data-deporte={t.sport} className="-ml-1 shrink-0"><SportIcon slug={t.sport} className="h-5 w-5" /></span>}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-extrabold">{t.title} · {t.dates}</span>
              <span className="block truncate text-xs opacity-85"><span data-testid="torneo-franja-estado">{t.status}</span> · {t.venue}</span>
            </span>
            <Link href={`/torneos/${t.id}`} data-testid="torneo-franja-ver" tabIndex={many && i !== index ? -1 : undefined}
              className="inline-flex h-9 shrink-0 items-center rounded-xl bg-accent px-3 text-sm font-extrabold text-on-accent hover:opacity-90">
              Ver →
            </Link>
          </div>
        ))}
      </div>
      {many && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0.5 flex h-1 justify-center gap-1 text-[var(--court-strip-ink)]" data-testid="franja-puntos">
          {items.map((t, i) => (
            <span key={t.id} aria-hidden="true"
              className={`h-1 rounded-full bg-current transition-all ${i === index ? 'w-3 opacity-90' : 'w-1 opacity-40'}`} />
          ))}
        </div>
      )}
    </div>
  );
}
