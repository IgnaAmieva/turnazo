import { notFound } from "next/navigation";
import { getOwnerVenue } from "@/lib/supabase/panel-queries";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import {
  updateVenueAction,
  uploadVenueLogoAction, removeVenueLogoAction, uploadVenueCoverAction, removeVenueCoverAction,
} from "@/app/actions/panel";
import { VenueForm } from "@/components/panel/venue-form";
import { OwnerOnly } from "@/components/panel/pending-032";
import { VenueLogoSection } from "@/components/panel/venue-logo-section";
import { VenueCoverSection } from "@/components/panel/venue-cover-section";
import Link from '@/components/panel/panel-link';
import { headers } from "next/headers";
import { ClubLinkSection } from "@/components/panel/club-link-section";
import { updateClubSlugAction } from "@/app/actions/club-link";
import { suggestClubSlug } from "@/lib/club-link";
import { originFrom } from "@/lib/mi-turno";

export default async function EditarComplejoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // "Mi complejo" es del dueño; el encargado ve un aviso
  const role = (await getPanelVenues()).find((v) => v.id === id)?.role;
  if (role === "manager") return <OwnerOnly title="Mi complejo" />;
  const venue = await getOwnerVenue(id);

  if (!venue) notFound();

  const boundAction = updateVenueAction.bind(null, id);
  // Link propio (031): la sección aparece recién cuando la columna existe (031 aplicada)
  const hasClubLink = "club_slug" in venue;
  const origin = originFrom(await headers());

  return (
    <div>
      <p className="truncate text-xs text-ink-muted">{venue.name}</p>
      <h1 className="mb-4 text-2xl font-extrabold text-ink">Mi complejo</h1>

      {/* Atajos: lo demás está en la barra (Agenda, Stock, Caja) y en "Más" */}
      <div className="flex flex-wrap gap-2 mb-6">
        <Link
          href={`/panel/complejos/${id}/canchas`}
          className="flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm text-ink hover:border-primary transition-colors"
        >
          Canchas y precios
        </Link>
        <Link
          href={`/panel/complejos/${id}/cobros`}
          data-testid="link-cobros"
          className="flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm text-ink hover:border-primary transition-colors"
        >
          Cobros y suscripción
        </Link>
        <Link
          href={`/panel/complejos/${id}/historia`}
          className="flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm text-ink hover:border-primary transition-colors"
        >
          Historias para Instagram
        </Link>
      </div>

      {/* Link propio del complejo (031), para Instagram */}
      {hasClubLink && (
        <div className="mb-6">
          <ClubLinkSection
            key={venue.club_slug ?? "sin-link"}
            current={venue.club_slug ?? null}
            suggestion={suggestClubSlug(venue.name)}
            origin={origin}
            action={updateClubSlugAction.bind(null, id)}
          />
        </div>
      )}

      {/* Logo del club (portada e historias) */}
      <div className="mb-6">
        <VenueLogoSection
          key={venue.logo_path ?? "sin-logo"}
          name={venue.name}
          logoPath={venue.logo_path}
          upload={uploadVenueLogoAction.bind(null, id)}
          remove={removeVenueLogoAction.bind(null, id)}
        />
      </div>

      {/* Foto de portada (029): arriba de todo en la página del complejo */}
      <div className="mb-6">
        <VenueCoverSection
          key={venue.cover_path ?? "sin-portada"}
          name={venue.name}
          coverPath={venue.cover_path}
          upload={uploadVenueCoverAction.bind(null, id)}
          remove={removeVenueCoverAction.bind(null, id)}
        />
      </div>

      <div className="mt-6 bg-surface rounded-2xl border border-line p-6">
        <VenueForm
          action={boundAction}
          localityName={venue.locality_name}
          venue={{
            name: venue.name, phone: venue.phone, address: venue.address,
            lat: venue.lat, lng: venue.lng, payment_alias: venue.payment_alias,
            payment_link: venue.payment_link, whatsapp_template: venue.whatsapp_template,
          }}
          submitLabel="Guardar cambios"
        />
      </div>
    </div>
  );
}
