"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { normalizeArgentinePhone } from "@/lib/phone";
import type { PanelActionState } from "@/app/actions/panel";
import { invalidateVenue } from "@/lib/supabase/public-live";
import { requireVenuePerm } from "@/lib/supabase/panel-access";

/**
 * Turnos fijos (037): el mismo día y hora todas las semanas. La serie crea
 * turnos comunes (12 semanas adelante, con recurring_id): el público no puede
 * reservar ese horario, la agenda los marca "Fijo" y la caja los cobra como
 * cualquier turno. La auditoría la escriben las funciones de la base.
 */

const MESSAGES: Record<string, string> = {
  not_member: "No autorizado",
  not_found: "Ese turno fijo ya no existe.",
  invalid_court: "Elegí una cancha del complejo.",
  invalid_weekday: "Elegí el día de la semana.",
  invalid_times: "Revisá la hora y la duración (de 30 a 300 minutos).",
  invalid_name: "Escribí el nombre (2 a 60 letras).",
  invalid_phone: "Revisá el celular.",
  invalid_dates: "Revisá las fechas: la de fin no puede ser antes que la de inicio.",
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const CreateSchema = z.object({
  venue_id: z.string().guid(),
  court_id: z.string().guid({ message: "Elegí una cancha" }),
  weekday: z.coerce.number().int().min(0).max(6),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, "Elegí la hora"),
  duration_min: z.coerce.number().int().min(30, "Mínimo 30 minutos").max(300, "Máximo 300 minutos"),
  name: z.string().trim().min(2, "Escribí el nombre").max(60, "Máximo 60 letras"),
  phone: z.string().trim().min(8, "Revisá el celular").max(20, "Revisá el celular"),
  starts_on: z.string().regex(DATE, "Elegí desde cuándo"),
  ends_on: z.union([z.literal(""), z.string().regex(DATE)]).optional(),
});

export async function createRecurringAction(_prev: PanelActionState, formData: FormData): Promise<PanelActionState> {
  const parsed = CreateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    // Los que no tienen un campo a la vista (complejo, cancha, día, duración, desde) van como error general
    const shown = ["start_time", "name", "phone", "ends_on"];
    const hidden = Object.keys(fieldErrors).filter((k) => !shown.includes(k));
    return hidden.length ? { error: "Revisá la cancha, el día, la duración y la fecha de inicio.", fieldErrors } : { fieldErrors };
  }
  const d = parsed.data;
  if (d.ends_on && d.ends_on < d.starts_on) return { fieldErrors: { ends_on: ["Tiene que ser después del inicio"] } };

  const access = await requireVenuePerm(d.venue_id, "fijos");
  if ("error" in access) return { error: access.error };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_create_recurring", {
    p_venue_id: d.venue_id,
    p_court_id: d.court_id,
    p_weekday: d.weekday,
    p_start_time: d.start_time,
    p_duration_min: d.duration_min,
    p_name: d.name,
    p_phone: normalizeArgentinePhone(d.phone),
    p_starts_on: d.starts_on,
    p_ends_on: d.ends_on || null,
  });
  if (error) {
    console.error("[fijos] panel_create_recurring", error.code, error.message);
    return { error: "No se pudo guardar. Intentá de nuevo." };
  }
  const res = (data ?? {}) as { ok?: boolean; error?: string; id?: string; conflicts?: string[] };
  if (!res.ok) return { error: MESSAGES[res.error ?? ""] ?? "No se pudo guardar. Intentá de nuevo." };

  invalidateVenue(d.venue_id); // la web pública lo ve al toque (caché de 20 s)
  revalidatePath(`/panel/complejos/${d.venue_id}/agenda`);
  revalidatePath(`/panel/complejos/${d.venue_id}/fijos`);
  const choques = (res.conflicts ?? []).join(",");
  redirect(`/panel/complejos/${d.venue_id}/fijos?nuevo=${res.id}${choques ? `&choques=${choques}` : ""}`);
}

const EndSchema = z.object({
  venue_id: z.string().guid(),
  recurring_id: z.string().guid(),
  from: z.string().regex(DATE),
});

/** Dar de baja la serie desde una fecha: cancela los turnos que vienen (sin pagar) y no crea más. */
export async function endRecurringAction(_prev: PanelActionState, formData: FormData): Promise<PanelActionState> {
  const parsed = EndSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Datos incompletos" };
  const { venue_id, recurring_id, from } = parsed.data;

  const access = await requireVenuePerm(venue_id, "fijos");
  if ("error" in access) return { error: access.error };
  const supabase = await createClient();
  const { data: recurring, error: readError } = await supabase.from("recurring_bookings").select("id")
    .eq("venue_id", venue_id).eq("id", recurring_id).maybeSingle();
  if (readError || !recurring) return { error: "No encontramos el turno fijo en este complejo." };
  const { data, error } = await supabase.rpc("panel_end_recurring", { p_id: recurring_id, p_from: from });
  if (error) {
    console.error("[fijos] panel_end_recurring", error.code, error.message);
    return { error: "No se pudo dar de baja. Intentá de nuevo." };
  }
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (!res.ok) return { error: MESSAGES[res.error ?? ""] ?? "No se pudo dar de baja. Intentá de nuevo." };

  invalidateVenue(venue_id);
  revalidatePath(`/panel/complejos/${venue_id}/agenda`);
  revalidatePath(`/panel/complejos/${venue_id}/fijos`);
  return null;
}
