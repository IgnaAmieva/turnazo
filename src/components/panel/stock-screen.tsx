'use client';

/**
 * Stock y venta en la misma pantalla (032).
 * - Lista con precio y "quedan X", buscador y aviso "Quedan pocas".
 * - "Vender" suma a la cuenta de abajo; "Cobrar" descuenta el stock.
 *   Después, "Deshacer" unos segundos (nada de "¿Está seguro?").
 * - Tocar el producto abre la hoja para editarlo.
 */
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Sheet, UndoToast } from '@/components/panel/sheet';
import { sellAction, undoSaleAction, saveProductAction, deleteProductAction, restoreProductAction } from '@/app/actions/stock';
import { venueLogoUrl } from '@/lib/venue-logo';
import { fold } from '@/lib/club-link';
import { pesos } from '@/lib/caja';
import type { Product, OpenBooking } from '@/lib/supabase/stock-queries';

type Method = 'efectivo' | 'transferencia' | 'cuenta';
const METHOD_LABEL: Record<Method, string> = { efectivo: 'Efectivo', transferencia: 'Transferencia', cuenta: 'A la cuenta de un turno' };
const METHOD_SHORT: Record<Method, string> = { efectivo: 'Efectivo', transferencia: 'Transferencia', cuenta: 'A la cuenta' };
const UNDO_MS = 8000;

export function isLow(p: Pick<Product, 'stock' | 'low_at'>) {
  return p.stock !== null && p.stock <= p.low_at;
}

export default function StockScreen({ venueId, venueName, products, bookings }: {
  venueId: string; venueName: string; products: Product[]; bookings: OpenBooking[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<Method>('efectivo');
  const [bookingId, setBookingId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [toast, setToast] = useState<{ message: string; undo?: () => Promise<void> } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (t: { message: string; undo?: () => Promise<void> }) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(t);
    timer.current = setTimeout(() => setToast(null), UNDO_MS);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q ? products.filter((p) => fold(p.name).includes(q)) : products;
  }, [products, query]);
  const low = products.filter(isLow);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const lines = Object.entries(cart).filter(([id, n]) => n > 0 && byId.has(id));
  const count = lines.reduce((s, [, n]) => s + n, 0);
  const total = lines.reduce((s, [id, n]) => s + (byId.get(id)!.price * n), 0);

  const add = (p: Product, delta: number) => {
    setError(null);
    setCart((c) => {
      const next = Math.max(0, (c[p.id] ?? 0) + delta);
      if (p.stock !== null && next > p.stock) {
        setError(`De ${p.name} quedan ${p.stock}.`);
        return c;
      }
      return { ...c, [p.id]: next };
    });
  };

  const charge = () => start(async () => {
    setError(null);
    const res = await sellAction(venueId, {
      items: lines.map(([product_id, qty]) => ({ product_id, qty })),
      method,
      booking_id: method === 'cuenta' ? bookingId || null : null,
    });
    if (res.error || !res.saleId) { setError(res.error ?? 'No se pudo cobrar.'); return; }
    const saleId = res.saleId;
    setCart({});
    router.refresh();
    showToast({
      message: method === 'cuenta' ? `Anotado a la cuenta: ${pesos(res.total ?? total)}` : `Cobrado ${pesos(res.total ?? total)}`,
      undo: async () => {
        const u = await undoSaleAction(venueId, saleId);
        if (u.error) { setError(u.error); return; }
        router.refresh();
        showToast({ message: 'Venta deshecha' });
      },
    });
  });

  const runUndo = async () => {
    if (!toast?.undo) return;
    setUndoing(true);
    try { await toast.undo(); } finally { setUndoing(false); }
  };

  return (
    <div className={`mx-auto max-w-2xl ${count > 0 ? "pb-44 md:pb-0" : ""}`} data-testid="stock">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-ink-muted">{venueName}</p>
          <h1 className="text-2xl font-extrabold">Stock</h1>
          <p className="mt-0.5 text-sm text-ink-muted" data-testid="stock-aclaracion">
            Para registrar lo que vendés en el mostrador (bebidas, alquiler de paletas, etc.) y que quede en la caja.
          </p>
        </div>
        <button type="button" onClick={() => setEditing('new')} data-testid="nuevo-producto"
          className="min-h-11 shrink-0 rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary hover:opacity-95">
          + Producto
        </button>
      </div>

      <label className="mb-3 flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-3 focus-within:border-primary">
        <span aria-hidden="true" className="text-ink-muted">🔍</span>
        <span className="sr-only">Buscar producto</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.currentTarget.value)} placeholder="Buscar producto"
          data-testid="buscar-producto" className="min-h-11 min-w-0 flex-1 bg-transparent text-base focus:outline-none" />
      </label>

      {low.length > 0 && (
        <p className="mb-3 rounded-2xl bg-warning-soft px-4 py-3 text-sm font-bold text-warning" data-testid="quedan-pocas">
          ⚠ Quedan pocas: {low.map((p) => `${p.name} (${p.stock})`).join(' · ')}
        </p>
      )}

      {products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-10 text-center">
          <p className="font-extrabold">Todavía no cargaste productos</p>
          <p className="mt-1 text-sm text-ink-muted">Agua, gaseosas, pelotas, alquiler de paletas… Tocá “+ Producto”.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-4 py-6 text-center text-sm text-ink-muted">
          No hay productos con “{query.trim()}”.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {shown.map((p) => {
            const n = cart[p.id] ?? 0;
            const out = p.stock === 0;
            const photo = venueLogoUrl(p.photo_path);
            return (
              <li key={p.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0" data-testid="producto">
                <button type="button" onClick={() => setEditing(p)} aria-label={`Editar ${p.name}`} data-testid="editar-producto"
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl text-left hover:bg-surface-2">
                  {photo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={photo} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                    : <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-lg">📦</span>}
                  <span className="min-w-0">
                    <span className="block truncate font-extrabold">{p.name}</span>
                    <span className="block text-xs text-ink-muted">
                      {pesos(p.price)} ·{' '}
                      {p.stock === null ? 'siempre hay'
                        : out ? <span className="rounded-full bg-danger-soft px-1.5 font-bold text-danger">Agotado</span>
                        : <span className={isLow(p) ? 'font-bold text-danger' : ''} data-testid="quedan">quedan {p.stock}</span>}
                    </span>
                  </span>
                </button>
                {out ? (
                  <button type="button" onClick={() => setEditing(p)}
                    className="min-h-11 shrink-0 rounded-full border border-line px-4 text-sm font-bold hover:border-primary">
                    + Cargar
                  </button>
                ) : (
                  <span className="flex shrink-0 items-center gap-1">
                    {n > 0 && (
                      <button type="button" onClick={() => add(p, -1)} aria-label={`Sacar un ${p.name}`}
                        className="flex h-11 w-11 items-center justify-center rounded-full border border-line text-lg font-extrabold">−</button>
                    )}
                    <button type="button" onClick={() => add(p, 1)} data-testid="vender"
                      className={`min-h-11 rounded-full px-4 text-sm font-extrabold ${n > 0 ? 'bg-accent text-on-accent' : 'bg-primary text-on-primary'}`}>
                      {n > 0 ? `Vender · ${n}` : 'Vender'}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {error && !count && <p role="alert" className="mt-3 text-sm font-bold text-danger" data-testid="error-stock">{error}</p>}

      {/* La cuenta: abajo, arriba de la barra del panel */}
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-30 border-t border-line bg-surface px-4 py-3 shadow-[0_-4px_16px_rgb(0_0_0/0.08)]
          md:sticky md:bottom-0 md:mt-4 md:rounded-2xl md:border" data-testid="cuenta">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-3">
            {/* Forma de pago: tres botones a la vista, sin desplegable */}
            <div className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="Forma de pago" data-testid="forma-de-pago">
              {(Object.keys(METHOD_LABEL) as Method[]).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} data-testid={`pago-${m}`}
                  className={`min-h-11 rounded-xl px-1 text-sm font-extrabold leading-tight ${method === m ? 'bg-primary text-on-primary' : 'text-ink-muted'}`}>
                  {METHOD_SHORT[m]}
                </button>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink-muted">{count} producto{count !== 1 ? 's' : ''} · {METHOD_LABEL[method]}</p>
              <p className="text-2xl font-extrabold" data-testid="total">{pesos(total)}</p>
            </div>
            <button type="button" onClick={charge} disabled={pending || (method === 'cuenta' && !bookingId)} data-testid="cobrar"
              className="min-h-12 rounded-2xl bg-accent px-7 text-lg font-extrabold text-on-accent disabled:opacity-60">
              {pending ? 'Cobrando…' : method === 'cuenta' ? 'Anotar' : 'Cobrar'}
            </button>
            {method === 'cuenta' && (
              <label className="w-full text-sm">
                <span className="mb-1 block font-bold">¿A qué turno?</span>
                {bookings.length === 0
                  ? <span className="text-ink-muted">Hoy no hay turnos confirmados.</span>
                  : (
                    <select value={bookingId} onChange={(e) => setBookingId(e.currentTarget.value)} data-testid="turno-cuenta"
                      className="min-h-11 w-full rounded-xl border border-line bg-surface px-3">
                      <option value="">Elegí el turno</option>
                      {bookings.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                    </select>
                  )}
              </label>
            )}
            {error && <p role="alert" className="w-full text-sm font-bold text-danger" data-testid="error-stock">{error}</p>}
          </div>
        </div>
      )}

      <ProductSheet
        key={editing === 'new' ? 'nuevo' : editing?.id ?? 'cerrado'}
        venueId={venueId}
        product={editing}
        onClose={() => setEditing(null)}
        onSaved={(msg) => { setEditing(null); router.refresh(); showToast({ message: msg }); }}
        onDeleted={(p) => {
          setEditing(null);
          setCart((c) => ({ ...c, [p.id]: 0 }));
          router.refresh();
          showToast({
            message: `Borraste ${p.name}`,
            undo: async () => {
              const r = await restoreProductAction(venueId, p.id);
              if (r.error) { setError(r.error); return; }
              router.refresh();
              showToast({ message: `${p.name} volvió` });
            },
          });
        }}
      />

      {toast && <UndoToast message={toast.message} onUndo={toast.undo ? runUndo : undefined} undoing={undoing} />}
    </div>
  );
}

function ProductSheet({ venueId, product, onClose, onSaved, onDeleted }: {
  venueId: string;
  product: Product | 'new' | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  onDeleted: (p: Product) => void;
}) {
  const p = product === 'new' ? null : product;
  const [qty, setQty] = useState<number>(p?.stock ?? 0);
  const [always, setAlways] = useState<boolean>(p ? p.stock === null : false);
  const [preview, setPreview] = useState<string | null>(venueLogoUrl(p?.photo_path));
  const [removePhoto, setRemovePhoto] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const submit = (formData: FormData) => start(async () => {
    setErrors({}); setError(null);
    formData.set('stock', String(qty));
    if (always) formData.set('siempre_hay', 'on');
    if (removePhoto) formData.set('remove_photo', '1');
    const res = await saveProductAction(venueId, p?.id ?? null, formData);
    if (res.fieldErrors) { setErrors(res.fieldErrors); return; }
    if (res.error) { setError(res.error); return; }
    onSaved(p ? 'Guardado' : 'Producto agregado');
  });

  const remove = () => start(async () => {
    if (!p) return;
    const res = await deleteProductAction(venueId, p.id);
    if (res.error) { setError(res.error); return; }
    onDeleted(p);
  });

  const field = 'min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-lg focus:border-primary focus:outline-none';

  return (
    <Sheet open={product !== null} onClose={onClose} title={p ? `Editar ${p.name}` : 'Nuevo producto'} testId="hoja-producto">
      <form action={submit} className="space-y-4">
        <h2 className="pr-10 text-lg font-extrabold">{p ? 'Editar producto' : 'Nuevo producto'}</h2>

        <div className="flex items-center gap-3">
          <button type="button" onClick={() => fileRef.current?.click()}
            className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-2 text-2xl">
            {preview && !removePhoto
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={preview} alt="" className="h-full w-full object-cover" />
              : <span aria-hidden="true">📷</span>}
            <span className="sr-only">Cambiar la foto</span>
          </button>
          <div className="text-sm">
            <button type="button" onClick={() => fileRef.current?.click()} className="min-h-11 font-bold underline underline-offset-4">
              {preview && !removePhoto ? 'Tocá para cambiar la foto' : 'Agregar foto (opcional)'}
            </button>
            {preview && !removePhoto && (
              <button type="button" onClick={() => { setRemovePhoto(true); if (fileRef.current) fileRef.current.value = ''; }}
                className="ml-3 min-h-11 text-ink-muted underline underline-offset-4">Sacar</button>
            )}
            {errors.photo && <p className="text-danger" role="alert">{errors.photo}</p>}
          </div>
          <input ref={fileRef} type="file" name="photo" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1}
            onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) { setPreview(URL.createObjectURL(f)); setRemovePhoto(false); } }} />
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-bold">Nombre</span>
          <input name="name" defaultValue={p?.name ?? ''} required maxLength={60} placeholder="Agua 500 ml" className={field} data-testid="producto-nombre" />
          {errors.name && <span className="text-sm text-danger" role="alert">{errors.name}</span>}
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-bold">Precio</span>
          <span className="flex items-center gap-2">
            <span className="text-lg font-bold">$</span>
            <input name="price" inputMode="decimal" defaultValue={p ? String(p.price).replace('.', ',') : ''} required
              placeholder="1500" className={field} data-testid="producto-precio" />
          </span>
          {errors.price && <span className="text-sm text-danger" role="alert">{errors.price}</span>}
        </label>

        <fieldset>
          <legend className="mb-1 text-sm font-bold">Cantidad</legend>
          {always ? (
            <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm">Siempre hay: no se cuenta (por ejemplo, alquiler de paletas).</p>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setQty((q) => Math.max(0, q - 1))} aria-label="Uno menos"
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line text-2xl font-extrabold">−</button>
                <input aria-label="Cantidad" inputMode="numeric" value={qty} data-testid="producto-cantidad"
                  onChange={(e) => { const n = Number(e.currentTarget.value.replace(/\D/g, '')); setQty(Number.isFinite(n) ? Math.min(n, 100000) : 0); }}
                  className="min-h-14 w-full min-w-0 rounded-2xl border border-line bg-surface text-center text-2xl font-extrabold focus:border-primary focus:outline-none" />
                <button type="button" onClick={() => setQty((q) => q + 1)} aria-label="Uno más"
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-2xl font-extrabold text-on-primary">+</button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {[6, 12, 24].map((n) => (
                  <button key={n} type="button" onClick={() => setQty((q) => Math.min(q + n, 100000))} data-testid={`mas-${n}`}
                    className="min-h-11 rounded-full border border-line px-4 text-sm font-bold hover:border-primary">+{n}</button>
                ))}
                <span className="text-xs text-ink-muted">llegó mercadería</span>
              </div>
              {errors.stock && <span className="text-sm text-danger" role="alert">{errors.stock}</span>}
            </>
          )}
          <label className="mt-3 flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={always} onChange={(e) => setAlways(e.currentTarget.checked)} className="h-5 w-5 accent-[var(--color-primary)]" data-testid="siempre-hay" />
            Siempre hay (no lleva stock)
          </label>
        </fieldset>

        <label className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-line px-4">
          <span className="font-bold">Mostrar en la app al reservar</span>
          <input type="checkbox" name="show_in_app" defaultChecked={p?.show_in_app ?? false} role="switch"
            className="h-6 w-6 accent-[var(--color-primary)]" data-testid="mostrar-en-app" />
        </label>

        {error && <p role="alert" className="text-sm font-bold text-danger">{error}</p>}

        <button type="submit" disabled={pending} data-testid="guardar-producto"
          className="min-h-12 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent disabled:opacity-60">
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {p && (
          <button type="button" onClick={remove} disabled={pending} data-testid="borrar-producto"
            className="min-h-11 w-full text-sm font-bold text-danger underline underline-offset-4">
            Borrar producto
          </button>
        )}
      </form>
    </Sheet>
  );
}
