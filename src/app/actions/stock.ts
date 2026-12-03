"use server";

/**
 * Stock y venta (032). Todo pasa por RPC que verifican el complejo (dueño o
 * encargado) y guardan quién lo hizo; acá solo se valida la entrada, se sube
 * la foto y se escribe audit_log.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireVenuePerm, requireVenueRole } from "@/lib/supabase/panel-access";
import { detectLogoType, LOGO_BUCKET, LOGO_UPLOAD_MAX_BYTES } from "@/lib/venue-logo";
import { shrinkImage } from "@/lib/venue-logo-shrink";
import { parsePrice } from "@/lib/money";
import { invalidateVenue } from "@/lib/supabase/public-live";

export type StockResult = { ok?: true; error?: string; fieldErrors?: Record<string, string>; saleId?: string; total?: number; productId?: string };

const SELL_ERRORS: Record<string, string> = {
  not_member: "No tenés permiso en este complejo.",
  invalid_method: "Elegí cómo pagó.",
  invalid_booking: "Elegí el turno al que va la cuenta.",
  empty: "No hay nada para cobrar.",
  invalid_items: "Revisá las cantidades.",
  product_unavailable: "Uno de los productos ya no está.",
  too_late: "Ya pasó mucho tiempo: no se puede deshacer.",
  not_found: "No encontramos esa venta.",
};

const PRODUCT_ERRORS: Record<string, string> = {
  not_member: "No tenés permiso en este complejo.",
  invalid_name: "Poné el nombre (hasta 60 letras).",
  invalid_price: "Revisá el precio.",
  invalid_stock: "La cantidad va de 0 a 100.000.",
  invalid_photo: "No se pudo guardar la foto.",
  not_found: "Ese producto ya no está.",
};

async function audit(venueId: string, userId: string, entity: string, entityId: string | null, action: string, data: Record<string, unknown>) {
  const supabase = await createClient();
  const { error } = await supabase.from("audit_log").insert({
    profile_id: userId, venue_id: venueId, entity, entity_id: entityId, action, new_data: data as never,
  });
  return error ? "No se pudo registrar el cambio. Intentá de nuevo." : null;
}

const done = (venueId: string) => {
  invalidateVenue(venueId); // los productos de la web pública, al toque
  revalidatePath(`/panel/complejos/${venueId}/stock`);
  revalidatePath(`/panel/complejos/${venueId}/caja`);
};

// ---------------------------------------------------------------------------
// Productos
// ---------------------------------------------------------------------------

const ProductSchema = z.object({
  name: z.string().trim().min(1, "Poné el nombre.").max(60, "Hasta 60 letras."),
  price: z.coerce.number({ message: "Poné el precio." }).min(0, "Revisá el precio.").max(10_000_000, "Revisá el precio."),
  stock: z.coerce.number().int("La cantidad va sin coma.").min(0, "No puede ser menos de 0.").max(100_000, "Hasta 100.000."),
});

export async function saveProductAction(venueId: string, productId: string | null, formData: FormData): Promise<StockResult> {
  const access = await requireVenuePerm(venueId, "stock");
  if ("error" in access) return { error: access.error };
  if (productId && !z.string().guid().safeParse(productId).success) return { error: "Ese producto ya no está." };

  const always = formData.get("siempre_hay") === "on";
  const parsed = ProductSchema.safeParse({
    name: formData.get("name"),
    price: parsePrice(String(formData.get("price") ?? "")),
    stock: always ? 0 : formData.get("stock"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors };
  }

  // Foto (opcional): se achica en el servidor; se sube con la cuenta del servidor
  // porque el bucket solo deja escribir al dueño, y acá también puede ser el encargado.
  let photoPath: string | null = null;
  const file = formData.get("photo");
  const admin = createAdminClient();
  if (file instanceof File && file.size > 0) {
    if (file.size > LOGO_UPLOAD_MAX_BYTES) return { fieldErrors: { photo: "La foto puede pesar hasta 10 MB." } };
    const original = new Uint8Array(await file.arrayBuffer());
    const type = detectLogoType(original);
    if (!type) return { fieldErrors: { photo: "La foto tiene que ser PNG, JPG o WebP." } };
    const bytes = await shrinkImage(original, type, 480, 200 * 1024);
    if (!bytes) return { fieldErrors: { photo: "No pudimos achicar esta foto. Probá con otra." } };
    photoPath = `${venueId}/productos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${type.ext}`;
    const { error } = await admin.storage.from(LOGO_BUCKET).upload(photoPath, bytes, { contentType: type.mime, cacheControl: "31536000" });
    if (error) return { fieldErrors: { photo: "No se pudo subir la foto. Intentá de nuevo." } };
  }
  const removePhoto = formData.get("remove_photo") === "1";

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_save_product", {
    p_venue_id: venueId,
    p_product_id: productId,
    p_name: parsed.data.name,
    p_price: parsed.data.price,
    p_stock: always ? null : parsed.data.stock,
    p_show_in_app: formData.get("show_in_app") === "on",
    p_photo_path: photoPath,
    p_keep_photo: !removePhoto,
  });
  const res = (data ?? {}) as { ok?: boolean; error?: string; product_id?: string; old_photo?: string | null };
  if (error || !res.ok) {
    if (photoPath) await admin.storage.from(LOGO_BUCKET).remove([photoPath]);
    return { error: PRODUCT_ERRORS[res.error ?? ""] ?? "No se pudo guardar. Intentá de nuevo." };
  }
  if (res.old_photo) await admin.storage.from(LOGO_BUCKET).remove([res.old_photo]);

  const auditErr = await audit(venueId, access.user.id, "product", res.product_id ?? null, productId ? "update" : "create", {
    name: parsed.data.name, price: parsed.data.price, stock: always ? null : parsed.data.stock,
  });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true, productId: res.product_id };
}

export async function deleteProductAction(venueId: string, productId: string): Promise<StockResult> {
  const access = await requireVenuePerm(venueId, "stock");
  if ("error" in access) return { error: access.error };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_delete_product", { p_venue_id: venueId, p_product_id: productId });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: PRODUCT_ERRORS[res.error ?? ""] ?? "No se pudo borrar. Intentá de nuevo." };
  const auditErr = await audit(venueId, access.user.id, "product", productId, "delete", {});
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

/** "Deshacer" después de borrar un producto. */
export async function restoreProductAction(venueId: string, productId: string): Promise<StockResult> {
  const access = await requireVenuePerm(venueId, "stock");
  if ("error" in access) return { error: access.error };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_restore_product", { p_venue_id: venueId, p_product_id: productId });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: res.error === "too_late" ? SELL_ERRORS.too_late : "No se pudo deshacer." };
  const auditErr = await audit(venueId, access.user.id, "product", productId, "update", { restored: true });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Venta: "Vender" + "Cobrar", y "Deshacer"
// ---------------------------------------------------------------------------

const SellSchema = z.object({
  items: z.array(z.object({ product_id: z.string().guid(), qty: z.number().int().min(1).max(999) })).min(1).max(50),
  method: z.enum(["efectivo", "transferencia", "cuenta"]),
  booking_id: z.string().guid().nullable(),
});

export async function sellAction(venueId: string, input: { items: { product_id: string; qty: number }[]; method: string; booking_id: string | null }): Promise<StockResult> {
  const access = await requireVenuePerm(venueId, "stock");
  if ("error" in access) return { error: access.error };
  const parsed = SellSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues.some((i) => i.path[0] === "method") ? SELL_ERRORS.invalid_method : SELL_ERRORS.invalid_items };
  if (parsed.data.method === "cuenta" && !parsed.data.booking_id) return { error: SELL_ERRORS.invalid_booking };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_sell", {
    p_venue_id: venueId,
    p_items: parsed.data.items,
    p_method: parsed.data.method,
    p_booking_id: parsed.data.method === "cuenta" ? parsed.data.booking_id : null,
  });
  const res = (data ?? {}) as { ok?: boolean; error?: string; product?: string; sale_id?: string; total?: number };
  if (error || !res.ok) {
    if (res.error === "out_of_stock") return { error: `No alcanza el stock de ${res.product ?? "un producto"}. Revisá la cantidad.` };
    return { error: SELL_ERRORS[res.error ?? ""] ?? "No se pudo cobrar. Intentá de nuevo." };
  }
  const auditErr = await audit(venueId, access.user.id, "sale", res.sale_id ?? null, "create", { method: parsed.data.method, total: res.total });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true, saleId: res.sale_id, total: Number(res.total) };
}

export async function undoSaleAction(venueId: string, saleId: string): Promise<StockResult> {
  const access = await requireVenuePerm(venueId, "stock");
  if ("error" in access) return { error: access.error };
  if (!z.string().guid().safeParse(saleId).success) return { error: SELL_ERRORS.not_found };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_undo_sale", { p_sale_id: saleId });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: SELL_ERRORS[res.error ?? ""] ?? "No se pudo deshacer." };
  const auditErr = await audit(venueId, access.user.id, "sale", saleId, "delete", { undo: true });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

/** "Listo" en el aviso de extras sin stock (034): se borra el aviso. */
export async function dismissExtrasAvisoAction(venueId: string, avisoId: string): Promise<StockResult> {
  const access = await requireVenueRole(venueId);
  if ("error" in access) return { error: access.error };
  if (!z.string().guid().safeParse(avisoId).success) return { error: "Ese aviso ya no está." };
  const supabase = await createClient();
  const { error } = await supabase.from("notification_outbox").delete()
    .eq("id", avisoId).eq("venue_id", venueId).eq("type", "extras_sin_stock");
  if (error) return { error: "No se pudo cerrar el aviso. Intentá de nuevo." };
  const auditErr = await audit(venueId, access.user.id, "notification", avisoId, "dismiss", { type: "extras_sin_stock" });
  if (auditErr) return { error: auditErr };
  revalidatePath(`/panel/complejos/${venueId}/agenda`);
  return { ok: true };
}
