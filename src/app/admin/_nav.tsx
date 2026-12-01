'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { logoutAction } from '@/app/actions/auth';
import ThemeToggle from '@/components/theme-toggle';
import { BrandLogo } from '@/components/brand-logo';
import { NavIcon } from '@/components/panel/nav-icons';

/**
 * Barra del superadmin: Complejos · Suscripciones · (Mi panel, si es dueño o
 * encargado de algún complejo) · Ver la web · Salir.
 * Nunca la barra del dueño vacía ni "Crear complejo": el superadmin no tiene
 * por qué tener complejo propio.
 */
export default function AdminNav({ email, hasVenues }: { email: string; hasVenues: boolean }) {
  const pathname = usePathname();
  const items = [
    { key: 'complejos', href: '/admin', label: 'Complejos', icon: 'complejos', active: pathname === '/admin' || pathname.startsWith('/admin/complejos') },
    { key: 'suscripciones', href: '/admin/suscripciones', label: 'Suscripciones', icon: 'cobros', active: pathname.startsWith('/admin/suscripciones') },
    ...(hasVenues ? [{ key: 'panel', href: '/panel', label: 'Mi panel', icon: 'agenda', active: false }] : []),
    { key: 'web', href: '/', label: 'Ver la web', icon: 'complejo', active: false },
  ];

  return (
    <>
      {/* Celular: arriba la marca y "Superadmin"; abajo, la barra */}
      <header className="md:hidden sticky top-0 z-40 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface px-4">
        <Link href="/admin" aria-label="Superadmin, complejos" className="flex min-h-11 items-center gap-1.5">
          <BrandLogo size={24} />
        </Link>
        <span className="inline-flex items-center gap-1 text-sm font-extrabold text-ink" data-testid="admin-titulo">
          <NavIcon name="admin" className="h-4 w-4" /> Superadmin
        </span>
      </header>

      <nav aria-label="Superadmin" data-testid="barra-admin"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <ul className="flex">
          {items.map((i) => (
            <li key={i.key} className="flex-1">
              <Link href={i.href} prefetch aria-current={i.active ? 'page' : undefined} data-testid={`admin-barra-${i.key}`}
                className="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-bold text-ink-muted aria-[current=page]:text-ink">
                <span className={`flex h-8 w-12 items-center justify-center rounded-full ${i.active ? 'bg-accent text-on-accent' : ''}`}>
                  <NavIcon name={i.icon} />
                </span>
                {i.label}
              </Link>
            </li>
          ))}
          <li className="flex-1">
            <form action={logoutAction}>
              <button type="submit" data-testid="admin-barra-salir"
                className="flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-bold text-ink-muted">
                <span className="flex h-8 w-12 items-center justify-center rounded-full">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />
                  </svg>
                </span>
                Salir
              </button>
            </form>
          </li>
        </ul>
      </nav>

      {/* Computadora: a la izquierda */}
      <aside data-testid="lateral-admin"
        className="hidden md:flex sticky top-0 h-screen w-60 shrink-0 flex-col overflow-y-auto bg-primary text-on-primary">
        <div className="flex items-center gap-1.5 px-5 py-4">
          <BrandLogo size={24} />
          <span className="text-xs opacity-75">superadmin</span>
        </div>
        <ul className="space-y-1 px-3 py-2">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} prefetch aria-current={i.active ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold transition-colors
                  ${i.active ? 'bg-accent text-on-accent' : 'hover:bg-white/10'}`}>
                <NavIcon name={i.icon} />
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-auto space-y-3 border-t border-current/20 px-4 py-4 [&_button]:border-current/40 [&_button]:text-current">
          <p className="truncate text-xs opacity-75">{email}</p>
          <ThemeToggle />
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
