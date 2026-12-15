import { notFound } from "next/navigation";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getVenueCourts } from "@/lib/supabase/panel-queries";
import { getClasses } from "@/lib/supabase/torneos-queries";
import { ClassForm } from "@/components/panel/torneos/classes-screen";

export const metadata: Metadata = { title: "Editar entrenamiento" };

export default async function EditarClasePage({ params }: { params: Promise<{ id: string; cid: string }> }) {
  const { id, cid } = await params;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) notFound();
  if (!can(venue, "clases")) return <NoPerm venue={venue} perm="clases" />;
  const [courts, classes] = await Promise.all([getVenueCourts(id), getClasses(id)]);
  const klass = classes?.find((c) => c.id === cid);
  if (!klass) notFound();
  return <ClassForm venueId={id} venueName={venue.name} courts={courts.filter((c) => c.active || c.id === klass.court_id).map((c) => ({ id: c.id, name: c.name, sport_name: c.sport_name }))} klass={klass} />;
}
