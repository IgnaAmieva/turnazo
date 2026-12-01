'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import type { SearchEntry } from '@/lib/supabase/queries';
import { searchVenues } from '@/lib/venue-search';
import { ClubLogo } from '@/components/club-logo';

/**
 * Buscador del inicio, arriba de todo: para el que ya sabe dónde quiere jugar.
 * Busca por nombre del complejo y también por localidad o deporte, sin tildes
 * ni mayúsculas. Tocar un resultado lleva directo al complejo.
 */
export function VenueSearch({ entries }: { entries: SearchEntry[] }) {
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchVenues(entries, query), [entries, query]);
  const listId = useId();
  const typed = query.trim().length > 0;

  return (
    <div className="group mb-3" role="search" data-testid="buscador">
      <label htmlFor={`${listId}-input`} className="sr-only">Buscar complejo, localidad o deporte</label>
      <div className="flex min-h-12 items-center gap-2 rounded-2xl border-2 border-line bg-surface px-3 shadow-sm
        focus-within:border-primary">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}
          strokeLinecap="round" className="shrink-0 text-ink-muted">
          <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
        </svg>
        <input
          id={`${listId}-input`}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          placeholder="Buscá un complejo"
          autoComplete="off"
          enterKeyHint="search"
          aria-controls={typed ? listId : undefined}
          aria-describedby={`${listId}-ayuda`}
          data-testid="buscador-input"
          className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-ink placeholder-ink-muted focus:outline-none
            [&::-webkit-search-cancel-button]:hidden"
        />
        {typed && (
          <button type="button" onClick={() => setQuery('')} aria-label="Borrar búsqueda" data-testid="buscador-borrar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-2 hover:text-ink">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
              <path d="M18 6 6 18" /><path d="m6 6 12 12" />
            </svg>
          </button>
        )}
      </div>

      {typed && (
        <div id={listId} aria-live="polite" className="mt-2">
          {hits.length === 0 ? (
            <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted" data-testid="buscador-vacio">
              No encontramos complejos con “{query.trim()}”.
            </p>
          ) : (
            <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-md">
              {hits.map(({ entry: e, marks }) => (
                <li key={`${e.id}-${e.sportSlug}`} className="border-b border-line last:border-b-0">
                  <Link
                    href={`/${e.localitySlug}/${e.sportSlug}/${e.id}`}
                    data-testid="buscador-resultado"
                    className="flex min-h-14 items-center gap-3 px-3 py-2.5 text-ink hover:bg-surface-2"
                  >
                    <ClubLogo name={e.name} logoPath={e.logoPath} size={40} round />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-extrabold"><Marked text={e.name} marks={marks} /></span>
                      <span className="block truncate text-xs text-ink-muted">
                        {e.formats.length > 0 ? e.formats.join(' · ') : e.sportName} · {e.localityName}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-lg font-extrabold">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <p id={`${listId}-ayuda`} className={`mt-2 text-xs text-ink-muted ${typed ? 'sr-only' : 'sr-only group-focus-within:not-sr-only'}`}>
        Por nombre del complejo y también por localidad o deporte (“futbol 5 tunuyan”).
      </p>
    </div>
  );
}

/** El nombre con lo que coincide resaltado en lima (fondo, con texto on-accent). */
function Marked({ text, marks }: { text: string; marks: [number, number][] }) {
  if (marks.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  marks.forEach(([from, to], i) => {
    if (from > at) parts.push(text.slice(at, from));
    parts.push(<mark key={i} className="rounded-sm bg-accent px-0.5 text-on-accent">{text.slice(from, to)}</mark>);
    at = to;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}
