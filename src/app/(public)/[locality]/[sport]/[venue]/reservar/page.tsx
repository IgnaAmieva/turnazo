export const dynamic = 'force-dynamic';

import { notFound } from 'next/navigation';
import Link from 'next/link';
import {
  getLocalityBySlug,
  getSportBySlug,
  getVenueWithCourts,
} from '@/lib/supabase/queries';
import { formatTimeMendoza, formatDateMendoza, weekdayInMendoza } from '@/lib/slots';
import BookingForm from './booking-form';
import { buildPaymentOptions } from '@/lib/payment-options';
import Breadcrumbs from '@/components/breadcrumbs';
import { createBookingAction, type BookingActionState } from '@/app/actions/booking';
import { startPaymentAction } from '@/app/actions/payment';
import { resolveClubForVenue } from '@/lib/supabase/club-queries';
import { ClubChrome } from '@/components/club-chrome';
import { getAppProducts } from '@/lib/supabase/stock-queries';
import { isTestVenue } from '@/lib/supabase/test-venues';
import type { Metadata } from 'next';

type Props = {
  params: Promise<{ locality: string; sport: string; venue: string }>;
  searchParams: Promise<{
    cancha?: string;
    inicio?: string;
    fin?: string;
    fecha?: string;
    /** Modo club (031) */
    club?: string;
  }>;
};

/** Complejo de prueba (040): se reserva igual, pero no se indexa. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { venue } = await params;
  return (await isTestVenue(venue)) ? { robots: { index: false } } : {};
}

export default async function ReservarPage({ params, searchParams }: Props) {
  const { locality: lSlug, sport: sSlug, venue: venueId } = await params;
  const { cancha, inicio, fin, fecha, club: clubRaw } = await searchParams;

  // Validar que todos los parámetros estén presentes
  if (!cancha || !inicio || !fin || !fecha) notFound();

  // Validar formato de fecha
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) notFound();

  // Parsear fechas
  const startDate = new Date(inicio);
  const endDate   = new Date(fin);

  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) notFound();

  // Cargar datos en paralelo
  const [locality, sport, venue, appExtras] = await Promise.all([
    getLocalityBySlug(lSlug),
    getSportBySlug(sSlug),
    getVenueWithCourts(venueId, sSlug),
    getAppProducts(venueId),
  ]);

  if (!locality || !sport || !venue) notFound();

  // Modo club (031): todo vuelve a /{club}, nunca a la lista ni al inicio
  const club = await resolveClubForVenue(venue.id, clubRaw);
  const clubSport = club ? `deporte=${sSlug}&` : '';
  const venueHref = club ? `/${club}?${clubSport}fecha=${fecha}` : `/${lSlug}/${sSlug}/${venueId}?fecha=${fecha}`;

  // Encontrar la cancha
  const court = venue.courts.find((c) => c.id === cancha);
  if (!court) notFound();

  // Calcular precio a mostrar
  const dow = weekdayInMendoza(fecha);
  const startHour = formatTimeMendoza(startDate); // "HH:MM"
  const startTimeStr = startHour + ':00';

  const priceEntry = court.prices.find((p) => {
    if (p.weekday !== dow) return false;
    return p.from_time <= startTimeStr && p.to_time > startTimeStr;
  });

  const displayPrice = priceEntry?.price ?? null;

  // Opciones de pago habilitadas por el complejo (montos orientativos).
  const paymentOptions = buildPaymentOptions(venue, displayPrice);

  // Labels de fecha y hora
  const startLabel = formatTimeMendoza(startDate);
  const endLabel   = formatTimeMendoza(endDate);
  const dateRaw    = formatDateMendoza(startDate);
  const dateLabel  = dateRaw.charAt(0).toUpperCase() + dateRaw.slice(1);

  const isPast = startDate <= new Date();

  // Inline server action — captures slot params via closure (Next.js serializes them)
  async function bookingAction(prevState: BookingActionState, formData: FormData) {
    'use server';
    const bound = { court_id: cancha!, venue_id: venue!.id, start: inicio!, end: fin! };
    const option = formData.get('payment_option');
    if (option === 'deposit' || option === 'full') {
      return startPaymentAction({ ...bound, payment_type: option }, prevState, formData);
    }
    // "Pagar en el lugar" (o sin opción): reserva sin pago previo. Si el
    // complejo no lo permite, create_booking lo rechaza en la base.
    return createBookingAction(bound, prevState, formData);
  }

  const page = (
    <>
      <Breadcrumbs
        back={venueHref}
        items={club ? [{ href: venueHref, label: venue.name }] : [
          { href: '/', label: 'Inicio' },
          { href: `/${lSlug}`, label: locality.name },
          { href: `/${lSlug}/${sSlug}`, label: sport.name },
          { href: `/${lSlug}/${sSlug}/${venueId}`, label: venue.name },
        ]}
        current="Reservar"
      />

      <h1 className="text-2xl font-bold text-ink mb-5">Confirmar reserva</h1>

      {/* Resumen del turno */}
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm mb-6">
        <p className="font-semibold text-ink text-lg">{venue.name}</p>
        <p className="text-ink-muted text-sm mt-0.5">{venue.address}</p>
        <div className="mt-3 pt-3 border-t border-line space-y-1">
          <p className="text-sm text-ink">
            <span className="font-medium">Cancha:</span> {court.name}
          </p>
          {court.notes && (
            <p className="text-sm text-ink" data-testid="aclaraciones">
              <span className="font-medium">Aclaraciones:</span> {court.notes}
            </p>
          )}
          <p className="text-sm text-ink">
            <span className="font-medium">Día:</span> {dateLabel}
          </p>
          <p className="text-sm text-ink">
            <span className="font-medium">Horario:</span> {startLabel} – {endLabel}
          </p>
          <p className="text-sm text-ink">
            <span className="font-medium">Precio:</span>{' '}
            {displayPrice !== null
              ? `$${displayPrice.toLocaleString('es-AR')}`
              : <span className="text-ink-muted italic">Consultar precio</span>}
          </p>
        </div>
      </div>

      {/* Estado: horario pasado */}
      {isPast ? (
        <div className="rounded-2xl bg-warning-soft border border-warning/40 p-5 text-center">
          <p className="text-warning font-medium mb-3">Este horario ya pasó.</p>
          <Link
            href={venueHref}
            className="inline-flex min-h-11 items-center text-sm text-brand underline underline-offset-2"
          >
            Volver al complejo
          </Link>
        </div>
      ) : paymentOptions.length === 0 ? (
        /* No debería pasar (la base exige al menos una forma de pago) */
        <div className="rounded-2xl bg-surface-2 border border-line p-5">
          <p className="text-ink font-medium">
            Este complejo no tiene habilitada ninguna forma de pago por ahora.
          </p>
        </div>
      ) : (
        /* Formulario de reserva */
        <BookingForm
          action={bookingAction}
          options={paymentOptions}
          extras={{ products: appExtras.products, payment: appExtras.extrasPayment }}
          turnoPrice={displayPrice}
          otherTimesHref={venueHref}
          club={club}
        />
      )}
    </>
  );

  return (
    <div className="max-w-lg mx-auto px-4 py-6">
      {club ? <ClubChrome>{page}</ClubChrome> : page}
    </div>
  );
}
