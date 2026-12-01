export const dynamic = 'force-dynamic';

import Breadcrumbs from "@/components/breadcrumbs";
import { getPaymentStatus } from '@/lib/payment-status';
import PaymentStatusPanel from './payment-status-panel';
import { resolveClubForToken } from '@/lib/supabase/club-queries';
import { ClubChrome } from '@/components/club-chrome';

/**
 * Pantalla de vuelta de Mercado Pago.
 * No se confía en nada de la URL salvo el token: el estado se lee de la base
 * al cargar y después cada pocos segundos (la confirmación real la hace el
 * webhook, Bloque 4).
 */

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ club?: string }>;
};

export default async function PagoPage({ params, searchParams }: Props) {
  const { token } = await params;
  const [initial, club] = await Promise.all([
    getPaymentStatus(token),
    resolveClubForToken(token, (await searchParams).club),
  ]);

  // Modo club (031): sin "Inicio"; vuelve a la página del club
  if (club) {
    return (
      <div className="max-w-lg mx-auto px-4 py-6">
        <ClubChrome>
          <Breadcrumbs back={`/${club}`} items={[{ href: `/${club}`, label: "Volver al complejo" }]} current="Tu pago" />
          <PaymentStatusPanel token={token} initial={initial} club={club} />
        </ClubChrome>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-6">
      <Breadcrumbs back="/" items={[{ href: "/", label: "Inicio" }]} current="Tu pago" />

      <PaymentStatusPanel token={token} initial={initial} />
    </div>
  );
}
