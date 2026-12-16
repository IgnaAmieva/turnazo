"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { WaTemplateEditor } from "@/components/panel/wa-template-editor";
import { useSavedNotice } from "@/components/panel/saved-toast";
import { AddressMap } from "./address-map";
import type { PanelActionState } from "@/app/actions/panel";

interface VenueFormProps {
  action: (state: PanelActionState, formData: FormData) => Promise<PanelActionState>;
  /** Al editar: la localidad que salió del pin */
  localityName?: string;
  venue?: {
    name: string; phone: string; address: string;
    lat: number; lng: number; payment_alias: string | null; payment_link: string | null;
    whatsapp_template: string | null;
  };
  submitLabel?: string;
}

function FieldError({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return <p className="mt-1 text-xs text-danger">{errors[0]}</p>;
}

export function VenueForm({ action, localityName, venue, submitLabel = "Guardar" }: VenueFormProps) {
  const [address, setAddress] = useState(venue?.address ?? "");
  const [state, formAction, pending] = useActionState(action, null);
  const submitting = useRef(false);
  const alert = useRef<HTMLDivElement>(null);
  const issues = state?.fieldErrors;
  const message = state?.error ?? (issues?.lat || issues?.lng
    ? "Falta la ubicación. Tocá el mapa para marcar el complejo."
    : issues && Object.values(issues).flat()[0]);
  useEffect(() => {
    if (pending) return;
    submitting.current = false;
    if (state) alert.current?.focus();
  }, [pending, state]);
  useSavedNotice(pending, state);

  return (
    <form action={formAction} className="space-y-6 max-w-2xl" aria-busy={pending}
      onSubmit={event => {
        if (submitting.current || pending) event.preventDefault();
        else submitting.current = true;
      }}
      // React también intenta resetear el formulario cuando la acción devuelve errores.
      onReset={event => event.preventDefault()}>

      {/* Nombre */}
      <div>
        <label className="block text-sm font-medium text-ink mb-1">Nombre del complejo</label>
        <input
          type="text" name="name" defaultValue={venue?.name ?? ""}
          className="w-full rounded-lg border border-line px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/25"
        />
        <FieldError errors={state?.fieldErrors?.name} />
      </div>

      {/* Teléfono */}
      <div>
        <label className="block text-sm font-medium text-ink mb-1">Teléfono</label>
        <input
          type="tel" name="phone" defaultValue={venue?.phone ?? ""}
          placeholder="2612345678"
          className="w-full rounded-lg border border-line px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/25"
        />
        <FieldError errors={state?.fieldErrors?.phone} />
      </div>

      {/* Dirección */}
      <div>
        <label className="block text-sm font-medium text-ink mb-1">Dirección</label>
        <input
          type="text" name="address" value={address} onChange={e => setAddress(e.target.value)}
          placeholder="Calle Falsa 123, Mendoza"
          className="w-full rounded-lg border border-line px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/25"
        />
        <FieldError errors={state?.fieldErrors?.address} />
      </div>

      {/* Mapa: la localidad sale del pin (en el servidor), no se elige */}
      <div>
        <label className="block text-sm font-medium text-ink mb-2">Ubicación en el mapa</label>
        {localityName && (
          <p className="mb-2 text-sm text-ink" data-testid="localidad-actual">
            Localidad: <strong>{localityName}</strong>
            <span className="text-ink-muted"> · si movés el pin, se actualiza sola</span>
          </p>
        )}
        <AddressMap address={address} initial={venue} locality={localityName} />
        <FieldError errors={issues?.lat ?? issues?.lng} />
      </div>

      {/* Alias de pago */}
      <div>
        <label className="block text-sm font-medium text-ink mb-1">Alias de pago (opcional)</label>
        <input
          type="text" name="payment_alias" defaultValue={venue?.payment_alias ?? ""}
          placeholder="complejo.padel.mp"
          className="w-full rounded-lg border border-line px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/25"
        />
        <FieldError errors={issues?.payment_alias} />
      </div>

      {/* Link de pago */}
      <div>
        <label className="block text-sm font-medium text-ink mb-1">Link de pago (opcional)</label>
        <input
          type="url" name="payment_link" defaultValue={venue?.payment_link ?? ""}
          placeholder="https://mpago.la/..."
          className="w-full rounded-lg border border-line px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/25"
        />
        <FieldError errors={issues?.payment_link} />
      </div>

      {/* Plantilla de WhatsApp */}
      <div>
        <p className="block text-sm font-medium text-ink mb-1">Mensaje de WhatsApp al jugador</p>
        <p className="text-xs text-ink-muted mb-2">
          Es el mensaje que se arma al tocar WhatsApp en la agenda. Los datos en verde se completan solos con los de cada turno.
        </p>
        <WaTemplateEditor initial={venue?.whatsapp_template ?? null} />
        <FieldError errors={state?.fieldErrors?.whatsapp_template} />
      </div>

      {!pending && message && (
        <div ref={alert} role="alert" tabIndex={-1}
          className="rounded-lg bg-danger-soft border border-danger/40 px-4 py-3 text-sm text-danger">
          {issues ? `Revisá el formulario. ${message}` : message}
        </div>
      )}
      <div>
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-primary px-5 py-2 text-sm font-medium text-on-primary shadow-sm hover:opacity-90 disabled:opacity-60 transition-colors"
        >
          {pending ? (venue ? "Guardando…" : "Creando…") : submitLabel}
        </button>
      </div>
    </form>
  );
}
