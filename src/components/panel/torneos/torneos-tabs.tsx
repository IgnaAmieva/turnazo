import Link from '@/components/panel/panel-link';

export type TorneosTab = 'torneos' | 'clases' | 'ranking';
const TABS: { key: TorneosTab; label: string }[] = [
  { key: 'torneos', label: 'Torneos' },
  { key: 'clases', label: 'Clases' },
  { key: 'ranking', label: 'Ranking' },
];

/** Arriba de "Torneos": Torneos · Clases · Ranking (con el botón de alta de cada una). */
export function TorneosHeader({ venueId, venueName, tab, tabs = ['torneos', 'clases', 'ranking'] }: {
  venueId: string; venueName: string; tab: TorneosTab; tabs?: readonly TorneosTab[];
}) {
  const shown = TABS.filter((t) => tabs.includes(t.key));
  const base = `/panel/complejos/${venueId}/torneos`;
  const add = tab === 'torneos' ? { href: `${base}/nuevo`, label: '+ Torneo', id: 'nuevo-torneo' }
    : tab === 'clases' ? { href: `${base}/clases/nueva`, label: '+ Clase', id: 'nueva-clase' }
    : { href: `${base}?tab=ranking&nuevo=1`, label: '+ Jugador', id: 'nuevo-jugador' };
  const title = tab === 'torneos' ? 'Torneos' : tab === 'clases' ? 'Clases' : 'Ranking';
  return (
    <>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-ink-muted">{venueName}</p>
          <h1 className="text-2xl font-extrabold">{title}</h1>
        </div>
        <Link href={add.href} data-testid={add.id}
          className="flex min-h-11 shrink-0 items-center rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary">{add.label}</Link>
      </div>
      {shown.length > 1 && (
      <nav aria-label="Torneos, clases y ranking" className="mb-4 grid gap-1 rounded-2xl bg-surface-2 p-1"
        style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
        {shown.map((t) => (
          <Link key={t.key} href={t.key === 'torneos' ? base : `${base}?tab=${t.key}`} aria-current={tab === t.key ? 'page' : undefined}
            data-testid={`tab-${t.key}`}
            className="flex min-h-11 items-center justify-center rounded-xl text-sm font-extrabold text-ink-muted aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-sm">
            {t.label}
          </Link>
        ))}
      </nav>
      )}
    </>
  );
}
