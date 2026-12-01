import { Bone, SkeletonShell } from '@/components/skeleton';

/** Inicio: buscador, tarjeta de cancha, deportes, ¿Dónde?, días y complejos */
export function HomeSkeleton() {
  return (
    <SkeletonShell label="Cargando turnos…">
      <div className="mx-auto max-w-lg">
        <Bone className="mb-3 h-12 rounded-2xl" />
        <div className="rounded-3xl bg-[var(--court-bg)] px-4 pt-3 pb-3 shadow-sm">
          <Bone className="h-8 w-48 bg-white/25" />
          <Bone className="mt-3 h-14 rounded-2xl bg-white/25" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <Bone key={i} className="h-16 rounded-2xl" />)}</div>
        <div className="mt-3 grid grid-cols-2 gap-2"><Bone className="h-11 rounded-2xl" /><Bone className="h-11 rounded-2xl" /></div>
        <div className="mt-3 flex gap-2">{[0, 1, 2, 3, 4].map((i) => <Bone key={i} className="h-15 flex-1 rounded-2xl" />)}</div>
        <div className="mt-3 grid gap-3">{[0, 1, 2].map((i) => <Bone key={i} className="h-36 rounded-2xl" />)}</div>
      </div>
    </SkeletonShell>
  );
}

/** Página del complejo: portada, días y grilla de turnos */
export function VenueSkeleton() {
  return (
    <SkeletonShell label="Cargando el complejo…">
      <Bone className="h-40 rounded-3xl" />
      <Bone className="mt-4 h-7 w-56" />
      <Bone className="mt-2 h-4 w-40" />
      <div className="mt-4 flex gap-2">{[0, 1, 2, 3, 4].map((i) => <Bone key={i} className="h-15 flex-1 rounded-2xl" />)}</div>
      <div className="mt-4 grid grid-cols-3 gap-2">{Array.from({ length: 9 }, (_, i) => <Bone key={i} className="h-12 rounded-xl" />)}</div>
    </SkeletonShell>
  );
}

/** Reservar: resumen del turno y formulario */
export function BookingSkeleton() {
  return (
    <SkeletonShell label="Cargando la reserva…">
      <Bone className="h-24 rounded-2xl" />
      <div className="mt-4 space-y-3">{[0, 1, 2].map((i) => <Bone key={i} className="h-12 rounded-xl" />)}</div>
      <Bone className="mt-6 h-12 rounded-full" />
    </SkeletonShell>
  );
}

/** Lista de complejos de una localidad y deporte */
export function ListSkeleton() {
  return (
    <SkeletonShell label="Cargando complejos…">
      <Bone className="h-7 w-56" />
      <div className="mt-4 flex gap-2">{[0, 1, 2, 3, 4].map((i) => <Bone key={i} className="h-15 flex-1 rounded-2xl" />)}</div>
      <div className="mt-4 grid gap-3">{[0, 1, 2].map((i) => <Bone key={i} className="h-36 rounded-2xl" />)}</div>
    </SkeletonShell>
  );
}
