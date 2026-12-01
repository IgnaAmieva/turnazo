import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getVenueCourts } from "@/lib/supabase/panel-queries";
import { ClassForm } from "@/components/panel/torneos/classes-screen";

export const metadata: Metadata = { title: "Nuevo entrenamiento" };

export default async function NuevaClasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [venues, allCourts] = await Promise.all([getPanelVenues(), getVenueCourts(id)]);
  const venue = venues.find((v) => v.id === id);
  if (!venue) notFound();
  const courts = allCourts.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, sport_name: c.sport_name }));
  return <ClassForm venueId={id} venueName={venue.name} courts={courts} klass={null} />;
}
