import Link from 'next/link';
import ThemeToggle from '@/components/theme-toggle';

/**
 * Modo club (031): entrando por depoturnos.com/<club> solo se ve ese complejo.
 *
 * ClubModeMarker esconde el encabezado y el pie de la app (logo que lleva al
 * inicio, links generales) con CSS (body:has([data-club-mode]), globals.css),
 * sin JavaScript y sin parpadeo. En su lugar van ClubTopBar (solo el botón de
 * tema) y ClubFooter ("Reservas con depoturnos", sin link al inicio).
 */
export function ClubModeMarker() {
  return <span data-club-mode="" hidden />;
}

export function ClubTopBar() {
  return (
    <div className="-mt-2 mb-2 flex justify-end" data-testid="club-barra">
      <ThemeToggle />
    </div>
  );
}

export function ClubFooter() {
  return (
    <footer className="mt-10 text-center text-xs text-ink-muted" data-testid="club-pie">
      <p>
        Reservas con <span className="font-extrabold text-ink">depo<span className="text-brand">turnos</span></span>
      </p>
      <nav aria-label="Legales" className="mt-1 flex justify-center gap-4">
        <Link href="/terminos#jugadores" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-2">
          Términos
        </Link>
        <Link href="/privacidad" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-2">
          Privacidad
        </Link>
      </nav>
    </footer>
  );
}

/** Todo junto, para Mi turno, el pago y /reservar en modo club. */
export function ClubChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ClubModeMarker />
      <ClubTopBar />
      {children}
      <ClubFooter />
    </>
  );
}
