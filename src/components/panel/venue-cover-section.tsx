"use client";

import { useActionState } from "react";
import type { PanelActionState } from "@/app/actions/panel";
import { venueLogoUrl } from "@/lib/venue-logo";
import { useSavedNotice } from "@/components/panel/saved-toast";

import { useVenueImage } from "./use-venue-image";

type Action = (state: PanelActionState, formData: FormData) => Promise<PanelActionState>;

export function VenueCoverSection({ name, coverPath, upload, remove }: {
  name: string; coverPath: string | null; upload: Action; remove: Action;
}) {
  const [rmState, rmAction, removing] = useActionState(remove, null);
  useSavedNotice(removing, rmState, "Foto quitada");
  const { busy, preview, send, retry, error: uploadError } = useVenueImage("cover", upload);
  const url = preview || venueLogoUrl(coverPath);
  const error = uploadError || rmState?.error;

  return (
    <div className="bg-surface rounded-2xl border border-line p-6" data-testid="seccion-portada">
      <h2 className="text-lg font-semibold text-ink mb-1">Foto de portada</h2>
      <p className="text-sm text-ink-muted mb-4">
        Va arriba de todo en la página del complejo. Mejor una foto horizontal de las canchas. PNG, JPG o WebP, hasta 10 MB: la achicamos nosotros.
      </p>

      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- archivo del bucket público, ya achicado
        <img src={url} alt={`Foto de portada de ${name}`} className="mb-4 aspect-[2/1] w-full max-w-md rounded-xl object-cover" data-testid={preview ? "imagen-preview" : "portada-actual"} />
      ) : (
        <p className="mb-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted" data-testid="portada-vacia">
          Subí una foto de tu complejo: los jugadores eligen más los que tienen foto.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="cover">Archivo de la foto de portada</label>
          <input
            id="cover" name="cover" type="file" disabled={removing}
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
              {removing ? "Quitando…" : "Quitar foto"}
            </button>
          </form>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-danger-soft border border-danger/40 px-4 py-3 text-sm text-danger" data-testid="portada-error">
          {error}
        </p>
      )}
    </div>
  );
}
