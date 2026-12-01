/** Mientras no esté aplicada la 032: la sección existe pero todavía no anda. */
export function Pending032({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-2xl" data-testid="falta-032">
      <h1 className="mb-3 text-2xl font-extrabold">{title}</h1>
      <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-8 text-center text-ink-muted">
        Muy pronto vas a poder usar esta sección.
      </p>
    </div>
  );
}

/** Para el encargado que entra a algo que es del dueño. */
export function OwnerOnly({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-2xl" data-testid="solo-duenio">
      <h1 className="mb-3 text-2xl font-extrabold">{title}</h1>
      <p className="rounded-2xl border border-line bg-surface px-5 py-8 text-center text-ink-muted">
        Esto lo maneja el dueño del complejo.
      </p>
    </div>
  );
}
