"use client";

import { useActionState } from "react";
import type { PanelActionState } from "@/app/actions/panel";
import { initials, venueLogoUrl } from "@/lib/venue-logo";
import { useSavedNotice } from "@/components/panel/saved-toast";

import { useVenueImage } from "./use-venue-image";

type Action = (state: PanelActionState, formData: FormData) => Promise<PanelActionState>;

export function VenueLogoSection({ name, logoPath, upload, remove }: {
  name: string; logoPath: string | null; upload: Action; remove: Action;
}) {
  const [rmState, rmAction, removing] = useActionState(remove, null);
  useSavedNotice(removing, rmState, "Logo quitado");
  const { busy, preview, send, retry, error: uploadError } = useVenueImage("logo", upload);
  const url = preview || venueLogoUrl(logoPath);
  const error = uploadError || rmState?.error;

  return (
    <div className="bg-surface rounded-2xl border border-line p-6" data-testid="seccion-logo">
      <h2 className="text-lg font-semibold text-ink mb-1">Logo del club</h2>
      <p className="text-sm text-ink-muted mb-4">
        Se ve en la página del complejo y en las historias. PNG, JPG o WebP, hasta 10 MB: lo achicamos nosotros.
      </p>

      <div className="flex flex-wrap items-center gap-4">
        {url ? (
          // Entero y como se subió: sin recorte ni fondo (respeta la transparencia)
          // eslint-disable-next-line @next/next/no-img-element -- archivo chico del bucket público
          <img src={url} alt={`Logo de ${name}`} className="h-20 w-20 shrink-0 object-contain" data-testid={preview ? "imagen-preview" : "logo-actual"} />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-accent text-3xl font-extrabold text-on-accent" data-testid="logo-iniciales">
            {initials(name)}
          </span>
        )}

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="logo">Archivo del logo</label>
          <input
            id="logo" name="logo" type="file" disabled={removing}
            accept="image/png,image/jpeg,image/webp"
            onChange={e => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) void send(file);
            }}
            className="min-h-11 max-w-full text-sm text-ink file:mr-3 file:min-h-11 file:rounded-xl file:border file:border-line file:bg-surface-2 file:px-4 file:text-sm file:font-medium file:text-ink"
          />
          {busy && <span role="status" className="text-sm text-ink">Subiendo…</span>}
          {retry && <button type="button" onClick={() => void send(retry)}
            className="min-h-11 rounded-xl bg-primary px-5 text-sm font-medium text-on-primary shadow-sm hover:opacity-90">
            Reintentar
          </button>}
        </div>

        {url && !busy && (
          <form action={rmAction}>
            <button
              type="submit"
              disabled={removing}
              className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:border-primary disabled:opacity-60"
            >
              {removing ? "Quitando…" : "Quitar logo"}
            </button>
          </form>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-danger-soft border border-danger/40 px-4 py-3 text-sm text-danger" data-testid="logo-error">
          {error}
        </p>
      )}
    </div>
  );
}
