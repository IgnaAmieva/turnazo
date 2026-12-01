import {
  getLocalityBySlug,
  getSportBySlug,
  getVenueWithCourts,
  getCourtAvailability,
} from "@/lib/supabase/queries";
import {
  todayInMendoza, mendozaToUtc, parseTstzrange, generateSlots, weekdayInMendoza, formatTimeMendoza,
} from "@/lib/slots";
import { nextDate } from "@/lib/free-slots";
import { dayChip } from "@/lib/list-day";
import CourtCalendar from "@/components/court-calendar";
import AvailabilityWatcher from "@/components/availability-watcher";
import { BookingSheetProvider, type SheetSlot } from "@/components/booking-sheet";
import { getAppProducts } from "@/lib/supabase/stock-queries";
import { getClasses, getRanking, getVenueTournaments } from "@/lib/supabase/torneos-queries";
import { ClassCard, Cup, PublicRanking, TournamentCard, TournamentNotice } from "@/components/torneos-public";
import { hhmm, isoDow, tournamentDays } from "@/lib/torneos";
import { RememberSearch } from "@/components/player-memory-ui";
import { CourtLines } from "@/components/sport-art";
import { MiniMapLink } from "@/components/mini-map";
import { mapsUrl } from "@/lib/geo";
import { VenueDistance } from "@/components/venue-distance";
import { ScrollIntoViewOnMount } from "@/components/scroll-into-view";
import { venueTagsLine } from "@/lib/court-tags";
import { formatLabel, venueFormats } from "@/lib/court-format";
import { ClubLogo } from "@/components/club-logo";
import { venueLogoUrl } from "@/lib/venue-logo";
import { ClubFooter, ClubModeMarker } from "@/components/club-chrome";
import ThemeToggle from "@/components/theme-toggle";
import Link from "next/link";
import Breadcrumbs from "@/components/breadcrumbs";
import { notFound } from "next/navigation";

/**
 * Días que se pueden reservar contando hoy. La base rechaza turnos que
 * empiezan a más de 30 días de ahora (too_far_ahead, migración 021): con 30
 * días calendario (hoy + 29) todos los turnos visibles entran en ese límite.
 */
const BOOKING_DAYS = 30;

export type VenueSearch = { fecha?: string; _now?: string; cancha?: string; inicio?: string; c?: string };

/** Modo club (031): entrando por depoturnos.com/<club>, solo este complejo. */
export type ClubMode = {
  slug: string;
  /** Deportes del complejo: con más de uno, se elige acá adentro (?deporte=) */
  sports: { slug: string; name: string }[];
};

/**
 * Página del complejo: portada, ubicación, días, canchas y turnos (con la hoja
 * de reserva). La usan /{localidad}/{deporte}/{complejo} y, en modo club,
 * /{club}: sin migas ni flecha a la lista, sin recordar la búsqueda y con
 * todos los links (días, canchas, deportes, reserva) dentro de /{club}.
 */
export async function VenueView({ localitySlug: lSlug, sportSlug: sSlug, venueId, search, club = null }: {
  localitySlug: string;
  sportSlug: string;
  venueId: string;
  search: VenueSearch;
  club?: ClubMode | null;
}) {
  const { fecha, _now, cancha, inicio, c } = search;

  // Dev-only: allow overriding current time via ?_now= for E2E tests.
  const nowUtc =
    process.env.NODE_ENV !== "production" && _now && !Number.isNaN(Date.parse(_now))
      ? new Date(_now)
      : undefined;

  const today = todayInMendoza(nowUtc);
  // Nunca un día pasado: la fila de días arranca en "Hoy" y una fecha vieja abre hoy
  const date = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha > today ? fecha : today;

  const [locality, sport, venue, appExtras, tournaments, allClasses, ranking] = await Promise.all([
    getLocalityBySlug(lSlug),
    getSportBySlug(sSlug),
    getVenueWithCourts(venueId, sSlug),
    // "¿Sumás algo?" (032): sin la 032 vuelve vacío
    getAppProducts(venueId),
    // Torneos, clases y ranking (033): sin la 033 vuelven vacíos
    getVenueTournaments(venueId, today),
    getClasses(venueId, true),
    getRanking(venueId, true),
  ]);

  if (!locality || !sport || !venue) notFound();

  // Rango de 30 horas desde la medianoche de Mendoza para cubrir canchas
  // con cierre después de medianoche (ej. 08:00-02:00 del día siguiente).
  const dayStart = mendozaToUtc(date, "00:00:00").toISOString();
  const dayEnd   = new Date(
    mendozaToUtc(date, "00:00:00").getTime() + 30 * 60 * 60 * 1000
  ).toISOString();

  // Obtener disponibilidad de todas las canchas en paralelo
  const availabilityByCourtId = Object.fromEntries(
    await Promise.all(
      venue.courts.map(async (court) => {
        const rows = await getCourtAvailability(court.id, dayStart, dayEnd);
        const booked = rows.map((r) => parseTstzrange(r.period as string));
        return [court.id, booked] as const;
      })
    )
  );

  // En modo club todo queda en /{club} (con ?deporte= si no es el primero)
  const basePath = club ? `/${club.slug}` : `/${lSlug}/${sSlug}/${venueId}`;
  const listPath = `/${lSlug}/${sSlug}`;
  const sportParam: Record<string, string> = club && club.sports[0]?.slug !== sSlug ? { deporte: sSlug } : {};

  // Turno elegido en el inicio o en la lista (?cancha=&inicio=): la hoja arranca
  // abierta, solo si el turno sigue libre, con precio y todavía no empezó.
  let initialSlot: SheetSlot | null = null;
  const chosenCourt = cancha ? venue.courts.find((ct) => ct.id === cancha) : undefined;
  if (chosenCourt && inicio && !Number.isNaN(Date.parse(inicio))) {
    const weekday = weekdayInMendoza(date);
    const slot = generateSlots({
      date,
      hours: chosenCourt.hours.filter((h) => h.weekday === weekday),
      slotMinutes: chosenCourt.slot_minutes,
      booked: availabilityByCourtId[chosenCourt.id] ?? [],
      prices: chosenCourt.prices.filter((p) => p.weekday === weekday),
      cutoff: date <= today ? (nowUtc ?? new Date()) : undefined,
    }).find((s) => s.start.toISOString() === new Date(inicio).toISOString());
    if (slot && slot.available && slot.price !== null) {
      initialSlot = {
        courtId: chosenCourt.id, courtName: chosenCourt.name,
        start: slot.start.toISOString(), end: slot.end.toISOString(), date,
        timeLabel: `${formatTimeMendoza(slot.start)} – ${formatTimeMendoza(slot.end)}`,
        price: slot.price,
        courtNotes: chosenCourt.notes ?? null,
      };
    }
  }

  // Pestaña de cancha (?c=): la del turno elegido, la pedida o la primera
  const activeCourt =
    venue.courts.find((ct) => ct.id === (initialSlot?.courtId ?? c)) ?? venue.courts[0];

  const coverUrl = venueLogoUrl(venue.cover_path);
  const minutes = [...new Set(venue.courts.map((ct) => ct.slot_minutes))].sort((a, b) => a - b);
  // Etiquetas (023): "Pádel · Sintético · Techada", o "Pádel · 2 canchas · turnos de 90 min" si no hay nada cargado
  // Fútbol con formato (027): "Fútbol 5 · …" en lugar de "Fútbol · Fútbol 5 · …"
  const subtitle = venueFormats(venue.courts).length > 0
    ? venueTagsLine(venue.courts)
    : `${sport.name} · ${venueTagsLine(venue.courts)}`;

  const days: string[] = [];
  for (let d = today, i = 0; i < BOOKING_DAYS; i++, d = nextDate(d)) days.push(d);

  // Torneos (dorado con copa) y entrenamientos (punto azul) en la fila de días
  const tournamentByDay = new Map<string, typeof tournaments>();
  for (const t of tournaments) {
    for (const d of tournamentDays(t.start_date, t.end_date)) tournamentByDay.set(d, [...(tournamentByDay.get(d) ?? []), t]);
  }
  const courtIds = new Set(venue.courts.map((ct) => ct.id));
  const classes = (allClasses ?? []).filter((k) => courtIds.has(k.court_id));
  const classDows = new Set(classes.flatMap((k) => k.days));
  const dayTournaments = tournamentByDay.get(date) ?? [];
  const dayClasses = classes.filter((k) => k.days.includes(isoDow(date)));
  const q = (params: Record<string, string>) =>
    `${basePath}?${new URLSearchParams({ ...sportParam, ...params }).toString()}`;

  return (
    <div className="max-w-lg mx-auto pb-28" data-modo={club ? "club" : "normal"}>
      {/* Modo club: el aviso al entrar es solo de los torneos de este complejo */}
      {club && tournaments.find((t) => t.start_date >= today && !t.closed && t.taken < t.capacity) && (() => {
        const t = tournaments.find((x) => x.start_date >= today && !x.closed && x.taken < x.capacity)!;
        return <TournamentNotice t={{ ...t, venue_name: venue.name, venue_path: basePath }} href={q({ fecha: t.start_date })} allHref={q({ fecha: t.start_date })} />;
      })()}
      {club ? (
        <ClubModeMarker />
      ) : (
        <>
          <RememberSearch
            localidad={{ slug: locality.slug, nombre: locality.name }}
            deporte={{ slug: sport.slug, nombre: sport.name }}
          />
          {/* Escritorio: migas. En el celular, la flecha de la portada. */}
          <Breadcrumbs
            back={listPath}
            hideMobileBack
            items={[
              { href: `/?localidad=${lSlug}&deporte=${sSlug}`, label: "Inicio" },
              { href: listPath, label: `${sport.name} en ${locality.name}` },
            ]}
            current={venue.name}
          />
        </>
      )}

      {/* Portada: la foto del complejo (029) con un degradado oscuro abajo para que el nombre se lea;
          sin foto, la portada con las líneas de la cancha (en oscuro, cancha crema con líneas verdes) */}
      <header
        className={`relative -mx-4 -mt-6 overflow-hidden px-5 pt-4 pb-16 sm:mx-0 sm:mt-0 sm:rounded-3xl ${coverUrl ? "bg-black text-white" : "cover"}`}
        data-testid="portada-complejo"
        data-foto={coverUrl ? "si" : "no"}
      >
        {coverUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- archivo del bucket público, ya achicado (1600 px) */}
            <img src={coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" data-testid="portada-foto" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/55 to-black/20" />
          </>
        ) : (
          <CourtLines slug={sport.slug} className="opacity-[0.16]" />
        )}
        <div className="relative flex min-h-[9.5rem] flex-col justify-between gap-6">
          {club ? (
            // Modo club: sin flecha a la lista; "Reservá online" y el botón de tema
            <div className="flex items-center justify-between gap-3">
              <span className={`inline-flex min-h-8 items-center rounded-full px-3 text-xs font-extrabold ${coverUrl ? "bg-black/50" : "bg-current/15"}`}>
                Reservá online
              </span>
              {/* El botón toma el color de la portada (foto, verde o cancha crema en oscuro) */}
              <span className={`rounded-full [&_button]:border-current/40 [&_button]:text-current ${coverUrl ? "bg-black/50" : ""}`}><ThemeToggle /></span>
            </div>
          ) : (
            <Link
              href={listPath}
              data-testid="volver"
              aria-label="Volver"
              className={`flex h-11 w-11 items-center justify-center rounded-full text-xl sm:hidden ${coverUrl ? "bg-black/50" : "bg-current/15"}`}
            >
              <span aria-hidden="true">←</span>
            </Link>
          )}
          <div className="flex items-center gap-3">
            <ClubLogo name={venue.name} logoPath={venue.logo_path} size={60} />
            <div className="min-w-0">
              <h1 className={`text-[2rem] font-extrabold leading-tight ${coverUrl ? "[text-shadow:0_1px_8px_rgb(0_0_0/0.6)]" : ""}`}>{venue.name}</h1>
              <p className={`text-sm ${coverUrl ? "[text-shadow:0_1px_6px_rgb(0_0_0/0.6)]" : ""}`} data-testid="etiquetas">{subtitle}</p>
            </div>
          </div>
        </div>
      </header>
      {/* Tarjeta flotante: dirección, mapa chiquito e "Ir" */}
      <div className="relative z-10 -mt-12 flex items-center gap-3 rounded-3xl border border-line bg-surface p-3 shadow-md" data-testid="ubicacion">
        <MiniMapLink id={venue.id} name={venue.name} lat={venue.lat} lng={venue.lng} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold text-ink">{venue.address}</p>
          <p className="text-xs text-ink-muted">{locality.name}<VenueDistance lat={venue.lat} lng={venue.lng} /></p>
        </div>
        <a
          href={mapsUrl(venue)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Ir: cómo llegar"
          data-testid="ir"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-extrabold text-ink
            border border-line hover:border-primary"
        >
          Ir
        </a>
      </div>

      {/* Modo club con más de un deporte: se elige acá, sin salir del complejo */}
      {club && club.sports.length > 1 && (
        <nav aria-label="Deporte" className="mt-5 flex flex-wrap gap-2" data-testid="club-deportes">
          {club.sports.map((s) => {
            const selected = s.slug === sSlug;
            const href = s.slug === club.sports[0].slug ? basePath : `${basePath}?deporte=${s.slug}`;
            return (
              <Link key={s.slug} href={href} aria-current={selected ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-extrabold
                  ${selected ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-ink hover:border-primary"}`}>
                {s.name}
              </Link>
            );
          })}
        </nav>
      )}

      {/* Días deslizables */}
      <nav aria-label="Día" className="-mx-4 mt-3 overflow-x-auto px-4 [scrollbar-width:none]">
        <ul className="flex gap-2 pt-2 pb-1">
          {days.map((d) => {
            const { top, day } = dayChip(d, today);
            const selected = d === date;
            const torneo = tournamentByDay.has(d);
            const clase = classDows.has(isoDow(d));
            return (
              <li key={d}>
                <Link
                  href={q({ fecha: d, ...(activeCourt ? { c: activeCourt.id } : {}) })}
                  scroll={false}
                  aria-current={selected ? "date" : undefined}
                  data-testid="dia"
                  data-torneo={torneo ? "si" : undefined}
                  data-entrenamiento={clase ? "si" : undefined}
                  aria-label={torneo || clase ? `${top} ${day}${torneo ? ", hay torneo" : ""}${clase ? ", hay entrenamiento" : ""}` : undefined}
                  className={`relative flex h-16 w-14 flex-col items-center justify-center rounded-2xl border text-center
                    ${selected ? "border-primary bg-primary text-on-primary"
                      : torneo ? "border-[#E0A800] bg-[#FDE68A] text-[#5b3d00] hover:border-primary"
                      : "border-line bg-surface text-ink hover:border-primary"}
                    ${selected && torneo ? "ring-2 ring-[#E0A800] ring-offset-2 ring-offset-bg" : ""}`}
                >
                  {torneo && <span className="absolute -top-2 -right-1 text-base leading-none"><Cup size="text-base" /></span>}
                  <span className="text-xs">{top}</span>
                  <span className="text-xl font-extrabold leading-tight">{day}</span>
                  {clase && <span aria-hidden="true" data-testid="punto-entrenamiento" className="absolute bottom-1 h-1.5 w-1.5 rounded-full bg-[#3b82f6]" />}
                  {selected && <ScrollIntoViewOnMount />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {dayTournaments.map((t) => <TournamentCard key={t.id} t={t} venueName={venue.name} />)}
      {dayTournaments.length > 0 && venue.courts.length > 0 && (
        <p className="mt-4 text-sm font-extrabold text-ink">Turnos libres ese día</p>
      )}

      {venue.courts.length === 0 || !activeCourt ? (
        <p className="text-center text-ink-muted py-16">
          No hay canchas de {sport.name} disponibles en este complejo.
        </p>
      ) : (
        <BookingSheetProvider
          initialSlot={initialSlot}
          club={club?.slug ?? null}
          extras={{ products: appExtras.products, payment: appExtras.extrasPayment }}
          venue={{
            id: venue.id, name: venue.name, address: venue.address,
            deposit_required: venue.deposit_required, deposit_type: venue.deposit_type,
            deposit_value: venue.deposit_value, allow_full_payment: venue.allow_full_payment,
            allow_pay_at_venue: venue.allow_pay_at_venue,
          }}
        >
          {/* Pestañas por cancha */}
          <div className="mt-4 flex items-center justify-between gap-3">
            <nav aria-label="Cancha" className="flex flex-wrap gap-2">
              {venue.courts.map((ct) => {
                const selected = ct.id === activeCourt.id;
                return (
                  <Link
                    key={ct.id}
                    href={q({ fecha: date, c: ct.id })}
                    scroll={false}
                    aria-current={selected ? "page" : undefined}
                    data-testid="cancha-tab"
                    className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-extrabold
                      ${selected ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-ink hover:border-primary"}`}
                  >
                    {ct.name}
                    {formatLabel(ct.format) && <span className="ml-1 font-normal">· {formatLabel(ct.format)}</span>}
                  </Link>
                );
              })}
            </nav>
            <span className="shrink-0 text-xs text-ink-muted">Turnos de {minutes.join(" y ")} min</span>
          </div>

          {/* Aclaraciones de la cancha (027): texto del dueño, escapado por React */}
          {activeCourt.notes && (
            <p className="mt-3 rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm text-ink" data-testid="aclaraciones">
              <span className="font-extrabold">Aclaraciones:</span> {activeCourt.notes}
            </p>
          )}

          <section className="mt-4" aria-label={activeCourt.name}>
            <h2 className="sr-only">{activeCourt.name}</h2>
            <CourtCalendar
              court={activeCourt}
              date={date}
              bookedPeriods={availabilityByCourtId[activeCourt.id] ?? []}
              venueId={venueId}
              localitySlug={lSlug}
              sportSlug={sSlug}
              clubSlug={club?.slug ?? null}
              nowUtc={nowUtc}
              inserts={dayClasses.map((k) => ({ at: hhmm(k.start_time), key: `clase-${k.id}`, node: <ClassCard c={k} venueName={venue.name} /> }))}
            />
            <AvailabilityWatcher courtId={activeCourt.id} date={date} />
          </section>
        </BookingSheetProvider>
      )}

      {ranking && ranking.length > 0 && <PublicRanking players={ranking} />}

      {club && <ClubFooter />}
    </div>
  );
}
