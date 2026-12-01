/**
 * Esqueletos de carga del panel y /admin (loading.tsx): la pantalla cambia al instante al tocar un
 * botón y se llena cuando llegan los datos. Sin animación si el sistema pide
 * reducir movimiento. role="status" + texto oculto para lectores de pantalla.
 */
export function Bone({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-xl bg-surface-2 motion-safe:animate-pulse ${className}`} />;
}

export function SkeletonShell({ children, label = 'Cargando…', wide = false }: { children: React.ReactNode; label?: string; wide?: boolean }) {
  return (
    <div role="status" aria-live="polite" data-testid="cargando" className={`mx-auto ${wide ? 'max-w-3xl' : 'max-w-2xl'}`}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Título chico + grande (como el encabezado de cada sección del panel) */
export function SkeletonTitle() {
  return (
    <div className="mb-4 space-y-2">
      <Bone className="h-3 w-28" />
      <Bone className="h-7 w-40" />
    </div>
  );
}

/** Lista de tarjetas */
export function SkeletonCards({ n = 4, h = 'h-20' }: { n?: number; h?: string }) {
  return (
    <div className="grid gap-3">
      {Array.from({ length: n }, (_, i) => <Bone key={i} className={`${h} rounded-2xl`} />)}
    </div>
  );
}

/** Fila de chips */
export function SkeletonChips({ n = 4, h = 'h-11' }: { n?: number; h?: string }) {
  return (
    <div className="mb-4 flex gap-2">
      {Array.from({ length: n }, (_, i) => <Bone key={i} className={`${h} flex-1 rounded-full`} />)}
    </div>
  );
}

/** Esqueleto genérico de una sección del panel */
export function PanelSkeleton({ chips = 0, cards = 4, h = 'h-20' }: { chips?: number; cards?: number; h?: string }) {
  return (
    <SkeletonShell>
      <SkeletonTitle />
      {chips > 0 && <SkeletonChips n={chips} />}
      <SkeletonCards n={cards} h={h} />
    </SkeletonShell>
  );
}
