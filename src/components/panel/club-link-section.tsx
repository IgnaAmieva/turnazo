"use client";

import { useActionState, useState } from "react";
import type { PanelActionState } from "@/app/actions/panel";
import { normalizeClubSlug } from "@/lib/club-link";
import { useSavedNotice } from "@/components/panel/saved-toast";

type Action = (state: PanelActionState, formData: FormData) => Promise<PanelActionState>;

/**
 * Link propio del complejo (031): depoturnos.com/<nombre>, para la bio de
 * Instagram. Arranca con una sugerencia sacada del nombre; "Copiar link"
 * copia la dirección completa. Entrando por ahí se ve solo este complejo.
 */
export function ClubLinkSection({ current, suggestion, origin, action }: {
  current: string | null;
  suggestion: string;
  /** https://depoturnos.com (o el de la vista previa / local) */
  origin: string;
  action: Action;
}) {
  const [state, formAction, saving] = useActionState(action, null);
  useSavedNotice(saving, state, "Link guardado");
  const [value, setValue] = useState(current ?? suggestion);
  const [copied, setCopied] = useState(false);
  const host = origin.replace(/^https?:\/\//, "");
  const link = current ? `${origin}/${current}` : null;
  const fieldError = state?.fieldErrors?.club_slug?.[0];

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Sin permiso de portapapeles: queda el link a la vista para copiarlo a mano
      setCopied(false);
    }
  }

  return (
    <div className="bg-surface rounded-2xl border border-line p-6" data-testid="seccion-link">
      <h2 className="text-lg font-semibold text-ink mb-1">Link de tu complejo</h2>
      <p className="text-sm text-ink-muted mb-4">
        Ponelo en la bio de Instagram: abre solo tu complejo, con tus turnos, sin otros complejos.
      </p>

      {link && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 p-3">
          <a href={link} target="_blank" rel="noopener noreferrer" data-testid="link-actual"
            className="min-w-0 flex-1 truncate font-extrabold text-ink underline underline-offset-2">
            {host}/{current}
          </a>
          <button type="button" onClick={copy} data-testid="copiar-link"
            className="min-h-11 rounded-xl bg-primary px-4 text-sm font-extrabold text-on-primary shadow-sm hover:opacity-90">
            Copiar link
          </button>
          <span role="status" aria-live="polite" className="w-full text-xs text-ink-muted" data-testid="copiado">
            {copied ? "¡Copiado! Pegalo en tu Instagram." : ""}
          </span>
        </div>
      )}

      <form action={formAction} className="space-y-3">
        <label htmlFor="club_slug" className="block text-sm font-medium text-ink">
          {current ? "Cambiar el link" : "Elegí tu link"}
        </label>
        <div className="flex items-stretch overflow-hidden rounded-xl border border-line bg-surface focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25">
          <span className="flex items-center bg-surface-2 px-3 text-sm text-ink-muted" aria-hidden="true">{host}/</span>
          <input
            id="club_slug" name="club_slug" value={value} maxLength={40} autoComplete="off" spellCheck={false}
            onChange={(e) => setValue(normalizeClubSlug(e.currentTarget.value))}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? "club_slug-error" : "club_slug-ayuda"}
            className="min-h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-ink focus:outline-none"
          />
        </div>
        <p id="club_slug-ayuda" className="text-xs text-ink-muted">
          Letras y números, sin espacios ni tildes (podés usar guiones). Si lo cambiás, el link viejo deja de andar.
        </p>
        {fieldError && <p id="club_slug-error" className="text-sm text-danger" data-testid="link-error">{fieldError}</p>}
        {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
        <button type="submit" disabled={saving || value === (current ?? "")}
          className="min-h-11 rounded-xl bg-primary px-5 text-sm font-medium text-on-primary shadow-sm hover:opacity-90 disabled:opacity-60">
          {saving ? "Guardando…" : "Guardar link"}
        </button>
      </form>
    </div>
  );
}
