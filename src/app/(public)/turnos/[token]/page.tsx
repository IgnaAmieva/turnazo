export const dynamic = 'force-dynamic';

import { reservationWhatsApp } from '@/lib/reservation-whatsapp';
import Link from 'next/link';
import { headers } from 'next/headers';
import Breadcrumbs from "@/components/breadcrumbs";
import { formatTimeMendoza, formatDateMendoza } from '@/lib/slots';
import { formatArgentinePhone } from '@/lib/phone';
import { getBookingByToken, getBookingExtras, bookingContact, originFrom } from '@/lib/mi-turno';
import CancelForm from './cancel-form';
import { SaveLink, TurnoActions } from './turno-actions';
import { cancelBookingAction, type CancelActionState } from '@/app/actions/booking';
import { resolveClubForToken } from '@/lib/supabase/club-queries';
import { withClub } from '@/lib/club-link';
import { ClubChrome } from '@/components/club-chrome';

/** Estados que no son confirmado ni cancelado, en palabras del jugador. */
const STATUS_LABEL: Record<string, string> = {
  hold:      'Esperando el pago',
  expired:   'Vencido',
  completed: 'Jugado',
  no_show:   'No se presentó',
};

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ club?: string }>;
};

export default async function TurnoPage({ params, searchParams }: Props) {
  const { token } = await params;
  const [booking, club, extras] = await Promise.all([
    getBookingByToken(token),
    // Modo club (031): solo si el ?club= es el link del complejo de ESTA reserva
    resolveClubForToken(token, (await searchParams).club),
    getBookingExtras(token),
  ]);

  // Inline server action — captures token from closure so no hidden input needed
  async function cancelAction(prevState: CancelActionState, formData: FormData) {
    'use server';
    return cancelBookingAction(token, prevState, formData);
  }

  if (!booking) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <p className="text-ink-muted text-lg mb-4">Turno no encontrado.</p>
        <Link href="/" className="inline-flex min-h-11 items-center text-brand underline underline-offset-2 text-sm">
          Volver al inicio
        </Link>
      </div>
    );
  }

  const periodStart = new Date(booking.period_start);
  const periodEnd   = new Date(booking.period_end);

  const startLabel = formatTimeMendoza(periodStart);
  const endLabel   = formatTimeMendoza(periodEnd);
  const dateRaw    = formatDateMendoza(periodStart);
  const dateLabel  = dateRaw.charAt(0).toUpperCase() + dateRaw.slice(1);

  // M4: link para guardar, WhatsApp, calendario y cómo llegar
  const turnoUrl = withClub(`${originFrom(await headers())}/turnos/${token}`, club);
  const { mapsHref, template } = isConfirmedStatus(booking.status) ? await bookingContact(token, booking) : { mapsHref: '', template: null };
  // Lo que se comparte NO lleva el link del turno: con él se puede cancelar.
  const shareText = [
    `Turno en ${booking.venue_name} · ${booking.court_name}`,
    `${dateLabel}, de ${startLabel} a ${endLabel}`,
    "Estado: confirmado",
    booking.venue_address,
    mapsHref && `Cómo llegar: ${mapsHref}`,
  ].filter(Boolean).join('\n');

  // Extras (032): si fueron con la seña, lo pagado los incluye; si no, se suman a lo que falta
  const extrasTotal = extras?.total ?? 0;
  const debeEnCancha = extras?.inDeposit
    ? Math.max(0, booking.price_total - (booking.amount_paid - extrasTotal))
    : booking.price_total - booking.amount_paid + extrasTotal;

  const isConfirmed = booking.status === 'confirmed';
  const isCancelled = booking.status === 'cancelled';

  const paidLabel = `$${booking.amount_paid.toLocaleString('es-AR')}`;
  const refundStatus = booking.refund_status ?? null;
  const refundNote = !isCancelled || booking.amount_paid <= 0
    ? null
    : refundStatus === 'refunded' || booking.payment_status === 'refunded'
      ? `Te devolvimos ${paidLabel} por Mercado Pago.`
      : refundStatus === 'refund_pending' || refundStatus === 'refund_failed'
        ? `La devolución de ${paidLabel} está en proceso. Puede demorar unos minutos.`
        : `Lo que pagaste (${paidLabel}) no se devolvió automáticamente. Consultá con el complejo.`;

  const content = (
    <>
      {/* Breadcrumb: en modo club, vuelve al complejo (nunca al inicio con otros complejos) */}
      {club
        ? <Breadcrumbs back={`/${club}`} items={[{ href: `/${club}`, label: booking.venue_name }]} current="Mi turno" />
        : <Breadcrumbs back="/" items={[{ href: "/", label: "Inicio" }]} current="Mi turno" />}

      {/* Badge de estado */}
      <div className="mb-6">
        {isConfirmed && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5
            text-sm font-extrabold text-on-accent">
            Confirmado ✓
          </span>
        )}
        {isCancelled && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-4 py-1.5
            text-sm font-semibold text-ink-muted border border-line">
            Cancelado
          </span>
        )}
        {!isConfirmed && !isCancelled && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-4 py-1.5
            text-sm font-semibold text-warning border border-warning/40">
            {STATUS_LABEL[booking.status] ?? 'En proceso'}
          </span>
        )}
      </div>

      {!isCancelled && <SaveLink url={turnoUrl} />}

      {/* Card con detalles */}
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm space-y-4 mb-6">
        <div>
          <h1 className="text-lg font-bold text-ink">{booking.venue_name}</h1>
          <p className="text-sm text-ink-muted">{booking.venue_address}</p>
        </div>

        <div className="pt-3 border-t border-line space-y-2">
          <Row label="Cancha"   value={booking.court_name} />
          <Row label="Día"      value={dateLabel} />
          <Row label="Horario"  value={`${startLabel} – ${endLabel}`} />
          <Row label="A nombre" value={booking.customer_name} />
          <Row label="Teléfono" value={formatArgentinePhone(booking.customer_phone)} />
        </div>

        {/* Precio */}
        <div className="pt-3 border-t border-line">
          <p className="text-sm text-ink">
            <span className="font-medium">Total:</span>{' '}
            ${(booking.price_total + extrasTotal).toLocaleString('es-AR')}
            {extrasTotal > 0 && <span className="text-ink-muted"> (turno ${booking.price_total.toLocaleString('es-AR')} + extras ${extrasTotal.toLocaleString('es-AR')})</span>}
          </p>
          {extras && extras.items.length > 0 && (
            <p className="text-sm text-ink mt-0.5" data-testid="mi-turno-extras">
              <span className="font-medium">Te tienen listo:</span>{' '}
              {extras.items.map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${i.name}`).join(', ')}
            </p>
          )}
          {isConfirmed && <p className="text-sm text-ink">Abonado: {paidLabel} · Saldo: ${Math.max(0, debeEnCancha).toLocaleString('es-AR')}</p>}
          {booking.amount_paid > 0 ? (
            <p className="text-sm text-brand font-medium mt-0.5">
              {booking.payment_status === 'refunded'
                ? `Devuelto: ${paidLabel}`
                : debeEnCancha <= 0
                  ? 'Pagado ✓'
                  : `Seña pagada: ${paidLabel} · Pagás en la cancha: $${debeEnCancha.toLocaleString('es-AR')}`}
            </p>
          ) : (
            <p className="text-sm text-ink-muted mt-0.5">
              Pagás en la cancha: ${debeEnCancha.toLocaleString('es-AR')}
            </p>
          )}
        </div>
      </div>

      {isConfirmed && (
        <TurnoActions
          whatsappHref={reservationWhatsApp(booking.venue_phone ?? "", template, {
            nombre: booking.customer_name, cancha: booking.court_name, dia: dateLabel,
            hora: startLabel, total: "$" + (booking.price_total + extrasTotal).toLocaleString('es-AR'),
          }, shareText)}
          calendarHref={`/turnos/${token}/calendario`}
          mapsHref={mapsHref}
        />
      )}

      {/* Cancelación */}
      {isConfirmed && (
        <CancelForm
          action={cancelAction}
          cancelLimitHours={booking.cancel_limit_hours}
          periodStart={booking.period_start}
          amountPaid={booking.amount_paid}
          refundPolicy={booking.refund_policy ?? 'none'}
          refundAvailable={booking.refund_available === true}
        />
      )}

      {isCancelled && (
        <div className="rounded-2xl bg-surface-2 border border-line p-4 text-center">
          <p className="text-ink-muted text-sm">Este turno fue cancelado.</p>
          {refundNote && <p className="text-ink text-sm mt-1">{refundNote}</p>}
        </div>
      )}
    </>
  );

  return (
    <div className="max-w-lg mx-auto px-4 py-6">
      {club ? <ClubChrome>{content}</ClubChrome> : content}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Componente auxiliar
// ---------------------------------------------------------------------------

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <p className="text-sm text-ink">
      <span className="font-medium">{label}:</span>{' '}
      <span>{value}</span>
    </p>
  );
}

function isConfirmedStatus(status: string) {
  return status === 'confirmed';
}
