'use client';

import Link from '@/components/panel/panel-link';
import { useLinkStatus } from 'next/link';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { logoutAction } from '@/app/actions/auth';
import PushSubscribeButton from '@/components/panel/push-subscribe-button';
import ThemeToggle from '@/components/theme-toggle';
import { BrandLogo } from '@/components/brand-logo';
import { APP_NAME } from '@/lib/constants';
import { MORE_ITEMS, SECTIONS, currentVenueId, panelHome, navVisible, sectionOf, venueHref, type NavVenue } from '@/lib/panel-nav';
import { NavIcon } from '@/components/panel/nav-icons';

// Los enlaces dinámicos del panel disparan Auth incluso para precargar solo el esqueleto.
// Indicamos la transición en la barra sin adelantar lecturas de datos privados.
function SectionIcon({ name, active }: { name: typeof SECTIONS[number]["key"]; active: boolean }) {
  const { pending } = useLinkStatus();
  return (
    <span aria-busy={pending} className={`flex h-8 w-12 items-center justify-center rounded-full ${active || pending ? 'bg-accent text-on-accent' : ''}`}>
      <NavIcon name={name} />
    </span>
  );
}

/**
 * Barra del panel: Agenda · Stock · Torneos · Caja · Más.
 * Celular: abajo, siempre a la vista. Computadora: a la izquierda, con lo de
 * "Más" también a la vista. El empleado ve solo lo que tiene habilitado (041);
 * lo que es solo del dueño no le aparece nunca.
 */
export default function PanelNav({
  email, isSuperadmin = false, venues,
}: { email: string; isSuperadmin?: boolean; venues: NavVenue[] }) {
  const pathname = usePathname();
  const access = JSON.stringify(venues.map(({ id, role, permissions }) => [id, role, permissions]));
  const hasEmployeeAccess = venues.some((v) => v.role === 'manager');
  useEffect(() => {
    if (!hasEmployeeAccess) return;
    const controller = new AbortController();
    let busy = false;
    async function check() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const res = await fetch('/panel/acceso', { cache: 'no-store', signal: controller.signal });
        if (!res.ok || JSON.stringify(await res.json()) !== access) window.location.reload();
      } catch {
        if (!controller.signal.aborted) window.location.reload();
      } finally { busy = false; }
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) void check();
    }
    const timer = window.setInterval(check, 30000);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', restored);
    document.addEventListener('visibilitychange', check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', restored);
      document.removeEventListener('visibilitychange', check);
    };
  }, [access, hasEmployeeAccess]);
  const venueId = currentVenueId(pathname, venues);
  const venue = venues.find((v) => v.id === venueId) ?? null;
  const section = sectionOf(pathname);
  const sections = SECTIONS.filter((s) => navVisible(venue, s));
  const more = MORE_ITEMS.filter((i) => navVisible(venue, i));

  return (
    <>
      {/* Celular: arriba, el complejo; abajo, la barra */}
      <header className="md:hidden sticky top-0 z-40 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface px-4">
        <Link href={venue ? panelHome(venue) : '/panel/agenda'} aria-label={`${APP_NAME} inicio del panel`} className="flex min-h-11 items-center gap-1.5">
          <BrandLogo size={24} />
        </Link>
        {venue && <VenueSwitcher venues={venues} current={venue} compact />}
      </header>

      <nav
        aria-label="Secciones del panel"
        data-testid="barra-panel"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}>
          {sections.map((s) => {
            const active = section === s.key || (s.key === 'mas' && MORE_ITEMS.some((i) => i.key === section));
            return (
              <li key={s.key}>
                <Link
                  href={venueHref(venueId, s.key)}
                  aria-current={active ? 'page' : undefined}
                  data-testid={`barra-${s.key}`}
                  className="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-bold text-ink-muted aria-[current=page]:text-ink"
                >
                  <SectionIcon name={s.key} active={active} />
                  {s.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Computadora: a la izquierda */}
      <aside
        data-testid="lateral-panel"
        className="hidden md:flex sticky top-0 h-screen w-60 shrink-0 flex-col overflow-y-auto bg-primary text-on-primary"
      >
        <div className="flex items-center gap-1.5 px-5 py-4">
          <BrandLogo size={24} />
          <span className="text-xs opacity-75">panel</span>
        </div>
        {venue && (
          <div className="px-3 pb-2">
            <VenueSwitcher venues={venues} current={venue} />
          </div>
        )}

        <ul className="space-y-1 px-3 py-2">
          {sections.filter((s) => s.key !== 'mas').map((s) => (
            <SideLink key={s.key} href={venueHref(venueId, s.key)} active={section === s.key} icon={s.key} label={s.label} />
          ))}
        </ul>
        <hr className="mx-4 my-2 border-current/20" />
        <ul className="space-y-1 px-3 py-2">
          {more.map((i) => (
            <SideLink key={i.key} href={venueHref(venueId, i.key)} active={section === i.key} icon={i.key} label={i.label} />
          ))}
          <SideLink href="/panel/complejos" active={pathname === '/panel/complejos' || pathname === '/panel/complejos/nuevo'} icon="complejos" label="Mis complejos" />
          {isSuperadmin && <SideLink href="/admin" active={false} icon="admin" label="Superadmin" />}
        </ul>

        <div className="mt-auto space-y-3 border-t border-current/20 px-4 py-4 [&_button]:border-current/40 [&_button]:text-current">
          <p className="truncate text-xs opacity-75">{email}</p>
          <ThemeToggle />
          <PushSubscribeButton />
          <form action={logoutAction}>
            <button type="submit" className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm hover:bg-white/10">
              Cerrar sesión
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}

function SideLink({ href, active, icon, label }: { href: string; active: boolean; icon: string; label: string }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold transition-colors
          ${active ? 'bg-accent text-on-accent' : 'hover:bg-white/10'}`}
      >
        <NavIcon name={icon} />
        {label}
      </Link>
    </li>
  );
}

/** Con más de un complejo: cambiar de complejo sin salir de la sección. */
function VenueSwitcher({ venues, current, compact = false }: {
  venues: NavVenue[]; current: NavVenue; compact?: boolean;
}) {
  if (venues.length < 2) {
    return compact
      ? <span className="truncate text-sm font-extrabold text-ink" data-testid="complejo-actual">{current.name}</span>
      : (
        <div className="rounded-xl bg-white/10 px-3 py-2">
          <span className="block text-[11px] opacity-75">Complejo</span>
          <span className="block truncate text-sm font-extrabold" data-testid="complejo-actual">{current.name}</span>
        </div>
      );
  }
  return (
    <details className={`relative ${compact ? '' : 'rounded-xl bg-white/10'}`}>
      <summary className={`flex min-h-11 cursor-pointer list-none items-center gap-1 px-3 ${compact ? 'text-ink' : ''}`}>
        <span className="min-w-0">
          {!compact && <span className="block text-[11px] opacity-75">Complejo</span>}
          <span className="block truncate text-sm font-extrabold" data-testid="complejo-actual">{current.name} ▾</span>
        </span>
      </summary>
      <ul className="absolute right-0 z-50 mt-1 min-w-full rounded-xl border border-line bg-surface p-1 text-ink shadow-lg">
        {venues.map((v) => (
          <li key={v.id}>
            <Link href={panelHome(v)} className="flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm hover:bg-surface-2">
              {v.name}{v.role === 'manager' ? ' · empleado' : ''}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
