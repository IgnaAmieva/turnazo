'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Hoja que sube desde abajo (en la compu, centrada). Se cierra con ✕, con
 * Escape o tocando afuera. El foco entra a la hoja al abrir.
 */
export function Sheet({ open, onClose, title, children, testId }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // onClose suele ser una función nueva en cada render: va en un ref para que
  // el efecto corra solo al abrir/cerrar (si no, le roba el foco al campo donde se escribe)
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
      <div aria-hidden="true" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
        className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-ink shadow-xl
          focus:outline-none md:max-w-md md:rounded-3xl"
      >
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line md:hidden" />
        <button type="button" onClick={onClose} aria-label="Cerrar"
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface-2 hover:text-ink">
          ✕
        </button>
        {children}
      </div>
    </div>
  );
}

/** Aviso abajo con "Deshacer" (en vez de "¿Está seguro?"). */
export function UndoToast({ message, onUndo, undoing, testId = 'aviso-deshacer' }: {
  message: string; onUndo?: () => void; undoing?: boolean; testId?: string;
}) {
  return (
    <div role="status" aria-live="polite" data-testid={testId}
      className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-bg shadow-lg md:bottom-6">
      <span className="font-bold">{message}</span>
      {onUndo && (
        <button type="button" onClick={onUndo} disabled={undoing}
          className="min-h-11 rounded-xl px-3 font-extrabold text-bg underline decoration-2 underline-offset-4 disabled:opacity-60">
          {undoing ? 'Deshaciendo…' : 'Deshacer'}
        </button>
      )}
    </div>
  );
}
