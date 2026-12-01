import Link from 'next/link';
import { categoryLabel, ramaLabel, shortDate, STATE_LABEL, tournamentDates, tournamentState, torneoLabel, unitLabel } from '@/lib/torneos';
import { SportIcon } from '@/components/sport-art';
import { pesos } from '@/lib/caja';
import type { Tournament } from '@/lib/supabase/torneos-queries';

/** Lista de torneos del panel: abiertos y completos arriba, terminados abajo (apagados). */
export default function TournamentList({ venueId, tournaments, today }: { venueId: string; tournaments: Tournament[]; today: string }) {
  if (tournaments.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-10 text-center" data-testid="sin-torneos">
        <p aria-hidden="true" className="text-4xl">🏆</p>
        <p className="mt-2 font-extrabold">Todavía no armaste torneos</p>
        <p className="mt-1 text-sm text-ink-muted">Tocá “+ Torneo”: nombre, categoría, fecha y cupo. Los jugadores se anotan desde la app.</p>
      </div>
    );
  }
  const rows = tournaments.map((t) => ({ t, s: tournamentState(t, t.taken, today) }));
  const active = rows.filter((r) => r.s !== 'terminado');
  const past = rows.filter((r) => r.s === 'terminado').reverse().slice(0, 10);
  return (
    <ul className="space-y-3" data-testid="lista-torneos">
      {active.map(({ t, s }) => (
        <li key={t.id}>
          <Link href={`/panel/complejos/${venueId}/torneos/${t.id}`} data-testid="torneo"
            className="block rounded-2xl border border-line bg-surface p-4 hover:border-primary">
            <span className="flex items-center justify-between gap-2 text-xs">
              <span className={`rounded-full px-2 py-0.5 font-extrabold ${s === 'abierta' ? 'bg-accent text-on-accent' : 'bg-warning-soft text-warning'}`}>{STATE_LABEL[s]}</span>
              <span className="text-ink-muted">{tournamentDates(t.start_date, t.end_date)}</span>
            </span>
            <span className="mt-2 flex items-center gap-2 text-lg font-extrabold">
              <span data-testid="torneo-deporte" data-deporte={t.sport} className="shrink-0"><SportIcon slug={t.sport} className="h-5 w-5" /></span>{t.name}
            </span>
            <span className="mt-1 flex flex-wrap gap-1.5 text-xs font-extrabold">
              <span className="rounded-full bg-primary px-2 py-0.5 text-on-primary">{torneoLabel(t)}</span>
              <span className="rounded-full bg-surface-2 px-2 py-0.5">{pesos(t.price)} {t.sport === 'futbol' ? 'el equipo' : 'la pareja'}</span>
            </span>
            <span className="mt-3 flex justify-between text-xs text-ink-muted">
              <span>{t.taken} de {t.capacity} {unitLabel(t.sport)}</span>
              {t.taken < t.capacity && <span>quedan {t.capacity - t.taken}</span>}
            </span>
            <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <span className="block h-full bg-primary" style={{ width: `${Math.min(100, Math.round((t.taken / t.capacity) * 100))}%` }} />
            </span>
          </Link>
        </li>
      ))}
      {past.map(({ t }) => (
        <li key={t.id}>
          <Link href={`/panel/complejos/${venueId}/torneos/${t.id}`} className="block rounded-2xl border border-line bg-surface-2 p-4 opacity-80">
            <span className="block text-xs text-ink-muted">Terminado · {shortDate(t.end_date)}</span>
            <span className="block font-extrabold">{t.name} · {torneoLabel(t)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
