import Link from '@/components/panel/panel-link';
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelUser, getPanelVenues } from "@/lib/supabase/panel-access";
import { isCurrentUserSuperadmin } from "@/lib/supabase/admin-queries";
import { logoutAction } from "@/app/actions/auth";
import { MORE_ITEMS, navVisible, venueHref } from "@/lib/panel-nav";
import { NavIcon } from "@/components/panel/nav-icons";
import ThemeToggle from "@/components/theme-toggle";
import PushSubscribeButton from "@/components/panel/push-subscribe-button";

export const metadata: Metadata = { title: "Más" };

const HINT: Record<string, string> = {
  fijos: "El mismo día y hora todas las semanas",
  canchas: "Horarios y precios de cada cancha",
  historia: "Una historia con los turnos libres",
  equipo: "Quién más maneja el complejo",
  complejo: "Datos, logo, foto y link del club",
  cobros: "Mercado Pago, señas y suscripción",
  bloqueados: "Números que no pueden reservar",
};

/** "Más": lo que se toca una vez al mes. El empleado ve solo lo que tiene habilitado. */
export default async function MasPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [venues, user, superadmin] = await Promise.all([getPanelVenues(), getPanelUser(), isCurrentUserSuperadmin()]);
  const venue = venues.find((v) => v.id === id);
  if (!venue) notFound();
  const items = MORE_ITEMS.filter((i) => navVisible(venue, i));

  const row = "flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-2";
  return (
    <div className="mx-auto max-w-2xl" data-testid="mas">
      <p className="truncate text-xs text-ink-muted">{venue.name}{venue.role === "manager" ? " · sos empleado" : ""}</p>
      {venue.role === "manager" && venue.permissions.length === 0 && (
        <p className="mb-4 rounded-2xl border border-line bg-surface p-4" role="status">
          Todavía no tenés secciones habilitadas. Pedile al dueño del complejo que revise tus permisos en Equipo.
        </p>
      )}
      <h1 className="mb-4 text-2xl font-extrabold">Más</h1>

      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {items.map((i) => (
          <li key={i.key} className="border-b border-line last:border-b-0">
            <Link href={venueHref(id, i.key)} className={row} data-testid={`mas-${i.key}`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2"><NavIcon name={i.key} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold">{i.label}</span>
                <span className="block text-xs text-ink-muted">{HINT[i.key]}</span>
              </span>
              <span aria-hidden="true" className="text-ink-muted">›</span>
            </Link>
          </li>
        ))}
        <li className="border-b border-line last:border-b-0">
          <Link href="/panel/complejos" className={row} data-testid="mas-complejos">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2"><NavIcon name="complejos" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold">Mis complejos</span>
              <span className="block text-xs text-ink-muted">{venues.length > 1 ? `Tenés ${venues.length}` : "Sumar otro complejo"}</span>
            </span>
            <span aria-hidden="true" className="text-ink-muted">›</span>
          </Link>
        </li>
        {superadmin && (
          <li>
            <Link href="/admin" className={row}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2"><NavIcon name="admin" /></span>
              <span className="flex-1 font-extrabold">Superadmin</span>
              <span aria-hidden="true" className="text-ink-muted">›</span>
            </Link>
          </li>
        )}
      </ul>

      <div className="mt-6 space-y-3 rounded-2xl border border-line bg-surface p-4">
        <p className="truncate text-sm text-ink-muted">{user?.email}</p>
        <ThemeToggle />
        <PushSubscribeButton />
        <form action={logoutAction}>
          <button type="submit" className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm text-ink-muted hover:bg-surface-2 hover:text-danger">
            Cerrar sesión
          </button>
        </form>
      </div>
    </div>
  );
}
