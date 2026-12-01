import { notFound } from "next/navigation";
import { getPanelVenues } from "@/lib/supabase/panel-access";

/**
 * Solo el equipo del complejo (dueño o encargado): si no, 404, ANTES de los
 * esqueletos de carga (con el esqueleto la respuesta ya saldría con 200).
 * getPanelVenues está en caché por pedido (la usan la barra y las páginas).
 */
export default async function VenueSectionLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getPanelVenues()).some((v) => v.id === id)) notFound();
  return children;
}
