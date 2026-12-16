"use client";

import { useEffect, useRef, useState } from "react";
import { LOGO_SEND_MAX_BYTES, LOGO_UPLOAD_MAX_BYTES, detectLogoType } from "@/lib/venue-logo";
import type { PanelActionState } from "@/app/actions/panel";
import { showSaved } from "./saved-toast";

/**
 * Vercel no deja pasar pedidos de más de 4,5 MB. Si el archivo pesa más de
 * 4 MB, se baja acá a 2048 px (y si hace falta a 1024) en el MISMO formato; el
 * achicado de verdad (1024 px, < 512 KB) lo hace el servidor. null si el
 * navegador no puede (por ejemplo, no sabe guardar WebP).
 */
async function fitForUpload(file: File): Promise<File | null> {
  if (file.size <= LOGO_SEND_MAX_BYTES) return file;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return null;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    for (const side of [2048, 1024]) {
      const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, file.type, 0.92));
      if (!blob || blob.type !== file.type) return null;
      if (blob.size <= LOGO_SEND_MAX_BYTES) return new File([blob], file.name, { type: file.type });
    }
    return null;
  } catch {
    return null;
  }
}


type Action = (state: PanelActionState, form: FormData) => Promise<PanelActionState>;

export function useVenueImage(kind: "logo" | "cover", upload: Action) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<File | null>(null);
  const running = useRef(false);
  const latest = useRef<File | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // Un único envío a la vez. Mientras se guarda, solo se conserva la última selección.
  async function send(file: File) {
    const current = latest.current;
    if (current && current.name === file.name && current.size === file.size && current.lastModified === file.lastModified) return;
    setRetry(null);
    setError("");
    latest.current = file;
    if (file.size > LOGO_UPLOAD_MAX_BYTES || !file.size) {
      latest.current = null;
      setPreview("");
      setError(file.size ? "La imagen puede pesar hasta 10 MB." : "El archivo está vacío.");
      return;
    }
    setPreview(URL.createObjectURL(file));
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      while (latest.current) {
        const next: File = latest.current;
        let reason = "";
        try {
          const type = detectLogoType(new Uint8Array(await next.slice(0, 16).arrayBuffer()));
          if (!type) reason = "Elegí una imagen PNG, JPG o WebP.";
          else {
            const fitted = await fitForUpload(next);
            if (!fitted) reason = "No pudimos preparar esta imagen. Probá con una más liviana.";
            else if (latest.current === next) {
              const data = new FormData();
              data.set(kind, fitted);
              const result = await upload(null, data);
              reason = result?.fieldErrors?.[kind]?.[0] ?? result?.error ?? "";
            }
          }
        } catch {
          reason = "No se pudo subir la imagen. Revisá la conexión e intentá de nuevo.";
        }
        if (latest.current !== next) continue;
        latest.current = null;
        setPreview("");
        if (reason) {
          setError(reason);
          setRetry(next);
        } else showSaved(kind === "logo" ? "Logo guardado" : "Foto guardada");
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, preview, error, retry, send };
}
