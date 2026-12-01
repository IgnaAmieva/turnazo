import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getOwnerVenue, getMpConnectionStatus } from "@/lib/supabase/panel-queries";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { updatePaymentSettingsAction, updateCancellationPolicyAction } from "@/app/actions/panel";
import { updateExtrasPaymentAction } from "@/app/actions/extras";
import { MpConnectSection } from "@/components/panel/mp-connect-section";
import { PaymentSettingsSection } from "@/components/panel/payment-settings-section";
import { CancellationPolicySection } from "@/components/panel/cancellation-policy-section";
import { ExtrasPaymentSection } from "@/components/panel/extras-payment-section";
import { OwnerOnly } from "@/components/panel/pending-032";

export const metadata: Metadata = { title: "Cobros y suscripción" };

/** Cobros y suscripción (solo el dueño): Mercado Pago, señas, cancelaciones, extras y la suscripción. */
export default async function CobrosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const role = (await getPanelVenues()).find((v) => v.id === id)?.role;
  if (!role) notFound();
  if (role !== "owner") return <OwnerOnly title="Cobros y suscripción" />;

  const [venue, mpConnection] = await Promise.all([getOwnerVenue(id), getMpConnectionStatus(id)]);
  if (!venue) notFound();
  const hasExtras = "extras_payment" in venue;

  return (
    <div className="mx-auto max-w-3xl" data-testid="cobros">
      <p className="truncate text-xs text-ink-muted">{venue.name}</p>
      <h1 className="mb-4 text-2xl font-extrabold">Cobros y suscripción</h1>

      <Link href={`/panel/complejos/${id}/suscripcion`} data-testid="link-suscripcion"
        className="mb-6 flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 hover:border-primary">
        <span>
          <span className="block font-extrabold">Tu suscripción a Depoturnos</span>
          <span className="block text-xs text-ink-muted">Estado, próximo cobro e historial</span>
        </span>
        <span aria-hidden="true" className="text-ink-muted">›</span>
      </Link>

      <Suspense fallback={null}>
        <MpConnectSection venueId={id} mpConnection={mpConnection} />
      </Suspense>

      <div className="mt-6">
        <PaymentSettingsSection
          key={mpConnection ? "mp-connected" : "mp-disconnected"}
          action={updatePaymentSettingsAction.bind(null, id)}
          mpConnected={!!mpConnection}
          settings={{
            deposit_required:   venue.deposit_required,
            deposit_type:       venue.deposit_type,
            deposit_value:      venue.deposit_value,
            allow_full_payment: venue.allow_full_payment,
            allow_pay_at_venue: venue.allow_pay_at_venue,
          }}
        />
      </div>

      {hasExtras && (
        <div className="mt-6">
          <ExtrasPaymentSection
            action={updateExtrasPaymentAction.bind(null, id)}
            current={(venue as { extras_payment?: string }).extras_payment === "sena" ? "sena" : "complejo"}
            onlinePayments={!!mpConnection}
          />
        </div>
      )}

      <div className="mt-6">
        <CancellationPolicySection
          action={updateCancellationPolicyAction.bind(null, id)}
          settings={{
            cancel_limit_hours: venue.cancel_limit_hours,
            refund_policy:      venue.refund_policy,
          }}
        />
      </div>
    </div>
  );
}
