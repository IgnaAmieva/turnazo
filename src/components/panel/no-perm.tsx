import Link from "next/link";
import { MORE_ITEMS, SECTIONS, navVisible, venueHref, type NavVenue } from "@/lib/panel-nav";
import { permLabel, type Perm } from "@/lib/panel-perms";

/**
 * Un empleado entra (por link) a una sección que no tiene habilitada (041).
 * La base igual se lo negaría; esto es el mensaje claro y a dónde sí puede ir.
 */
export function NoPerm({ venue, perm }: { venue: NavVenue; perm: Perm }) {
  const allowed = [...SECTIONS, ...MORE_ITEMS].filter((s) => s.key !== "mas" && s.perms.length > 0 && navVisible(venue, s));
  return (
    <div className="mx-auto max-w-2xl" data-testid="sin-permiso">
      <p className="truncate text-xs text-ink-muted">{venue.name}</p>
      <h1 className="mb-3 text-2xl font-extrabold">{permLabel(perm)}</h1>
      <div className="rounded-2xl border border-line bg-surface px-5 py-6">
        <p className="font-extrabold">No tenés habilitada esta sección.</p>
        <p className="mt-1 text-ink-muted">Si la necesitás, pedile al dueño del complejo que te la habilite desde Equipo.</p>
        {allowed.length > 0 && (
          <>
            <p className="mt-4 text-sm font-bold">Lo que tenés habilitado:</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {allowed.map((s) => (
                <li key={s.key}>
                  <Link href={venueHref(venue.id, s.key)} className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-bold hover:bg-surface-2">
                    {s.label}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
