import Link from 'next/link';
import { LEGAL, legalPending, legalUpdatedLabel } from '@/lib/legal-config';

/** Mail de contacto: link mailto cuando está completo; si no, el texto tal cual. */
export function LegalMail() {
  if (legalPending() && /^\[.*\]$/.test(LEGAL.mail)) return <span>{LEGAL.mail}</span>;
  return (
    <a href={`mailto:${LEGAL.mail}`} className="font-semibold text-ink underline underline-offset-2 hover:opacity-80" data-testid="legal-mail">
      {LEGAL.mail}
    </a>
  );
}

/** "Titular, CUIT X, domicilio, localidad" */
export function LegalHolder() {
  return (
    <span data-testid="legal-titular">
      {LEGAL.titular}, CUIT {LEGAL.cuit}, {LEGAL.domicilio}, {LEGAL.localidad}
    </span>
  );
}

/** Página legal: título, fecha de última actualización, índice y contenido. */
export function LegalPage({ title, intro, toc, children }: {
  title: string;
  intro?: React.ReactNode;
  toc?: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto max-w-2xl pb-10 text-ink" data-testid="legal">
      <h1 className="text-2xl font-extrabold leading-tight">{title}</h1>
      <p className="mt-1 text-sm text-ink-muted" data-testid="legal-actualizado">
        Última actualización: {legalUpdatedLabel()}
      </p>
      {intro && <div className="mt-4 text-sm leading-relaxed">{intro}</div>}
      {toc && toc.length > 0 && (
        <nav aria-label="En esta página" className="mt-4 flex flex-wrap gap-2">
          {toc.map((t) => (
            <Link key={t.href} href={t.href}
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-extrabold text-ink hover:border-primary">
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      <div className="mt-6 space-y-6">{children}</div>
    </article>
  );
}

/** Sección con título y una lista numerada de cláusulas ({título en negrita}. texto). */
export function LegalSection({ id, title, lead, items }: {
  id: string;
  title: string;
  lead?: React.ReactNode;
  items: { title: string; body: React.ReactNode }[];
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-20 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6">
      <h2 id={`${id}-titulo`} className="text-xl font-extrabold">{title}</h2>
      {lead && <p className="mt-2 text-sm leading-relaxed">{lead}</p>}
      <ol className="mt-4 space-y-3 text-sm leading-relaxed">
        {items.map((it, i) => (
          <li key={it.title} className="flex gap-3">
            <span aria-hidden="true" className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-extrabold text-ink">
              {i + 1}
            </span>
            <p><strong className="font-extrabold">{it.title}.</strong> {it.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
