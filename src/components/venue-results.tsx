/**
 * Complejos con lugar (inicio y lista de complejos): el día (fila de días;
 * de noche pasa solo a mañana, ver listDaySlots), "¿A qué hora querés
 * jugar?" (Ahora · 18–20 · 20–22 · 22+ · una hora exacta) y debajo SOLO los
 * complejos con turnos libres a esa hora, primero el que tiene más libres
 * (para repartir los turnos entre todos), con sus próximos horarios y precio.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { slotHref, type FreeSlot, type VenueForList } from '@/lib/free-slots';
import { startTimes, whenLabel, whenParams, type When } from '@/lib/franjas';
import { rankVenues } from '@/lib/rank-venues';
import { formatTimeMendoza } from '@/lib/slots';
import { venueTagsLine } from '@/lib/court-tags';
import { dayChip, dayTitle, dayWord, listDays } from '@/lib/list-day';
import { MiniMapLink } from '@/components/mini-map';
import { ClubLogo } from '@/components/club-logo';
import { VenueDistance } from '@/components/venue-distance';
import { FilterSelect } from '@/components/filter-select';
import { venueLogoUrl } from '@/lib/venue-logo';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Props = {
  venues: VenueForList[];
  /** Libres del día mostrado (date) */
  slots: FreeSlot[];
  when: When;
  today: string;
  /** Día mostrado (fila de días) */
  date: string;
  /** Pasó solo a mañana porque hoy ya no hay lugar */
  rolled: boolean;
  localitySlug: string;
  sportSlug: string;
  /** Adónde apuntan los filtros: el inicio ("/" + localidad y deporte) o la lista */
  basePath: string;
  baseParams: Record<string, string>;
  /** Filtros extra antes de la hora (tipo de cancha en fútbol) */
  filters?: ReactNode;
  /** Texto si no hay ningún complejo (por ejemplo, ninguno con canchas de ese formato) */
  noVenuesText?: string;
};

export function VenueResults({ venues, slots, when, today, date, rolled, localitySlug, sportSlug, basePath, baseParams, filters, noVenuesText }: Props) {
  const rows = rankVenues(venues, slots, when);
  // Opciones de hora: los horarios de inicio que existen libres ese día (y el elegido, aunque ya no esté)
  const times = startTimes(slots);
  if (when.kind === 'time' && !times.includes(when.hhmm)) times.push(when.hhmm);
  const without = venues.length - rows.length;
  const day = dayWord(date, today);
  const href = (params: Record<string, string>) => {
    const qs = new URLSearchParams({ ...baseParams, ...params }).toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const venueHref = (id: string) => `/${localitySlug}/${sportSlug}/${id}${date !== today ? `?fecha=${date}` : ''}`;

  return (
    <section aria-labelledby="dia-titulo">
      {/* Día: el título dice si pasó solo a mañana; con la fila se vuelve a hoy (?fecha= de hoy) */}
      <h2 id="dia-titulo" data-testid="dia-titulo" className="mt-7 mb-3 text-lg font-extrabold text-ink">
        {dayTitle(date, today, rolled)}
      </h2>
      <nav aria-label="Día" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
        <ul className="flex gap-2 pb-1">
          {listDays(today).map((d) => {
            const { top, day: n } = dayChip(d, today);
            const selected = d === date;
            return (
              <li key={d}>
                <Link
                  href={href({ ...whenParams(when), fecha: d })}
                  scroll={false}
                  aria-current={selected ? 'date' : undefined}
                  data-testid="dia"
                  className={`flex h-16 w-14 flex-col items-center justify-center rounded-2xl border text-center
                    ${selected ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface text-ink hover:border-primary'}`}
                >
                  <span className="text-xs">{top}</span>
                  <span className="text-xl font-extrabold leading-tight">{n}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {filters}

      <FilterSelect
        id="hora"
        name="hora"
        label="¿A qué hora querés jugar?"
        allLabel="Cualquier hora"
        options={times.map((t) => ({ value: t, label: t }))}
        value={when.kind === 'time' ? when.hhmm : null}
        basePath={basePath}
        baseParams={baseParams}
        testId="hora"
      />

      <p className="mt-4 mb-3 text-sm text-ink-muted" data-testid="con-lugar">
        {venues.length === 0
          ? (noVenuesText ?? 'No hay complejos disponibles en esta localidad todavía.')
          : rows.length === 0
            ? `Ningún complejo tiene lugar ${whenLabel(when, day)}. Probá otra hora u otro día.`
            : `${plural(rows.length, 'complejo', 'complejos')} con lugar ${whenLabel(when, day)}` +
              (without > 0 ? ` · ${without} sin lugar` : '')}
      </p>

      <ul className="grid gap-3">
        {rows.map(({ v, free, next }) => (
          <li key={v.id} data-testid="complejo" data-libres={free} className="relative overflow-hidden rounded-3xl border border-line bg-surface p-4 shadow-sm">
            {/* Foto de portada del complejo (029), si subió una */}
            {v.cover_path && (
              // eslint-disable-next-line @next/next/no-img-element -- archivo del bucket público, ya achicado (1600 px)
              <img src={venueLogoUrl(v.cover_path) ?? ''} alt="" loading="lazy" data-testid="tarjeta-foto"
                className="-mx-4 -mt-4 mb-3 block aspect-[5/2] w-[calc(100%+2rem)] max-w-none object-cover" />
            )}
            <div className="flex gap-3">
              {/* El mapa chiquito abre Google Maps; el resto de la tarjeta, el complejo */}
              <MiniMapLink id={v.id} name={v.name} lat={v.lat} lng={v.lng} />
              <div className="min-w-0 flex-1">
                {/* Logo redondo del club (o sus iniciales) al lado del nombre */}
                <div className="flex items-center gap-2">
                  <ClubLogo name={v.name} logoPath={v.logo_path} size={36} round />
                  <Link href={venueHref(v.id)} data-testid="complejo-link"
                    className="inline-flex min-h-11 min-w-0 items-center text-lg font-extrabold leading-tight text-ink hover:underline
                      after:absolute after:inset-0 after:rounded-3xl after:content-['']">
                    {v.name}
                  </Link>
                </div>
                <p className="text-sm text-ink-muted">
                  {v.address}<VenueDistance lat={v.lat} lng={v.lng} />
                </p>
                {/* Etiquetas (023): lo cargado, o "2 canchas · turnos de 90 min" */}
                <p className="mt-1 text-xs text-ink-muted" data-testid="etiquetas">{venueTagsLine(v.courts)}</p>
              </div>
            </div>

            <p className="mt-3 text-xs font-extrabold text-ink" data-testid="libres">
              {plural(free, 'turno libre', 'turnos libres')} {whenLabel(when, day)}
            </p>
            <ul className="relative z-10 mt-2 flex flex-wrap gap-2" aria-label={`Próximos turnos en ${v.name}`}>
              {next.map((s) => (
                <li key={`${s.courtId}-${s.start.toISOString()}`}>
                  <Link
                    href={slotHref(localitySlug, sportSlug, s)}
                    data-testid="turno-chip"
                    className="flex min-h-11 min-w-[4.5rem] flex-col items-center justify-center rounded-xl bg-accent px-3 py-1.5 text-on-accent hover:opacity-90"
                  >
                    <span className="text-base font-extrabold leading-tight">{formatTimeMendoza(s.start)}</span>
                    <span className="text-xs leading-tight">${s.price.toLocaleString('es-AR')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
