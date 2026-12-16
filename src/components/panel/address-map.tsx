"use client";

import { useEffect, useRef, useState } from "react";
import VenuePinMap from "@/components/venue-pin-map-wrapper";

type Point = { lat: number; lng: number };
type Match = Point & { label: string };
const input = "w-full min-w-0 min-h-11 rounded-lg border border-line px-3 text-sm shadow-sm focus:border-primary";
const fallback = "Probá con otra dirección o marcá la ubicación en el mapa.";

export function AddressMap({ address, initial, locality }: {
  address: string; initial?: Point & { address: string }; locality?: string;
}) {
  const [previous, setPrevious] = useState(address);
  const [city, setCity] = useState(locality ?? "");
  const [province, setProvince] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<Match[]>([]);
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const key = JSON.stringify([address.trim(), city.trim(), province.trim()]);
  const [pin, setPin] = useState<{ key: string; point: Point } | null>(
    initial ? { key, point: { lat: initial.lat, lng: initial.lng } } : null
  );
  const point = pin?.key === key ? pin.point : null;

  if (previous !== address) {
    setPrevious(address);
    setResults([]);
    setMessage("");
    setBusy(false);
  }

  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    const timer = setTimeout(async () => {
      if (point || address.trim().length < 5 || (!attempt && city.trim().length < 3 && !province.trim())) return;
      const params = new URLSearchParams({ direccion: address.trim(), max: "5" });
      if (city.trim()) params.set("localidad", city.trim());
      if (province.trim()) params.set("provincia", province.trim());
      setBusy(true);
      const timeout = setTimeout(() => request.abort("timeout"), 6500);
      try {
        const response = await fetch("https://apis.datos.gob.ar/georef/api/direcciones?" + params, {
          signal: request.signal, referrerPolicy: "no-referrer",
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (request.signal.aborted) return;
        const matches: Match[] = [];
        for (const row of data.direcciones ?? []) {
          const { lat, lon } = row.ubicacion ?? {};
          if (Number.isFinite(lat) && Number.isFinite(lon) && lat < 0 && lat >= -90 &&
              lon < 0 && lon >= -180 && typeof row.nomenclatura === "string") {
            matches.push({ lat, lng: lon, label: row.nomenclatura });
          }
        }
        setResults(matches);
        setMessage(matches.length ? "Elegí la dirección para confirmar el marcador." : "Sin coincidencias. " + fallback);
      } catch {
        if (!request.signal.aborted || request.signal.reason === "timeout") setMessage("No pudimos buscar. " + fallback);
      } finally {
        clearTimeout(timeout);
        if (controller.current === request) setBusy(false);
      }
    }, 750);
    return () => { clearTimeout(timer); request.abort(); };
  }, [address, city, province, point, attempt]);

  function reset() {
    controller.current?.abort();
    setBusy(false);
    setResults([]);
    setMessage("");
  }
  function select(p: Point) {
    reset();
    setPin({ key, point: { lat: p.lat, lng: p.lng } });
  }
  return <div className="space-y-2">
    <div className="grid gap-2 sm:grid-cols-2">
      <input aria-label="Localidad" placeholder="Localidad" className={input} value={city}
        onChange={e => { reset(); setCity(e.target.value); }} />
      <input aria-label="Provincia" placeholder="Provincia" className={input} value={province}
        onChange={e => { reset(); setProvince(e.target.value); }} />
    </div>
    <button type="button" disabled={busy || address.trim().length < 5}
      className="min-h-11 rounded-xl border border-line px-3 text-sm font-medium text-brand disabled:opacity-60"
      onClick={() => { reset(); setPin(null); setAttempt(a => a + 1); }}>
      {busy ? "Buscando…" : "Buscar dirección"}
    </button>
    <span className="ml-2 text-xs text-ink-muted">Datos de <a className="underline" href="https://datosgobar.github.io/georef-ar-api/terms/" target="_blank" rel="noreferrer">Georef · CC BY 4.0</a></span>
    <p role="status" className="text-sm text-ink-muted">{message}</p>
    {results.map((r,i) => <button key={i} type="button" onClick={() => select(r)}
      className="block min-h-11 w-full rounded-xl border border-line p-2 text-left text-sm text-brand hover:bg-surface-2">{r.label}</button>)}
    <VenuePinMap pos={point} onChange={select} />
  </div>;
}
