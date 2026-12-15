# Estado del proyecto — Turnazo

## Estado operativo al 14/12/2026

- GitHub main y Vercel Production continúan en `d0faa63`. La rama local `permisos-empleados` conserva `a5b5f83` y `025d126`.
- La base compartida registra `20261209122820 / 041_permisos_empleados`. El SQL normalizado coincide con la copia local. No repetir la migración.
- `042_panel_minimo_privilegio.sql` está preparada para revisión. Solo se ejecutó en bases locales descartables. El código nuevo requiere esta migración.
- Los empleados acceden a la primera sección permitida. Con cero permisos ven Más. La sesión vuelve a consultar permisos al retomar la ventana y cada 30 segundos en primer plano. Las operaciones de servidor se autorizan independientemente.
- Validación y pasos de publicación en [VALIDACION-042](docs/VALIDACION-042.md). Pendientes la validación en staging con Auth real, los circuitos de pagos y la aprobación comercial. Las notas siguientes describen estados históricos.

---

## Fases terminadas

### Fase 1 — Base del proyecto
- Esquema completo (localities, sports, venues, courts, court_hours, court_prices, bookings, profiles, audit_log, blocked_phones).
- RLS baseline, seed de datos de prueba (Tunuyán/pádel, Complejo Padelero Tunuyán, 2 canchas).
- Migraciones 001–003 aplicadas.

### Fase 2 — Parte pública
- Home → localidad → deporte → venue (calendar de disponibilidad).
- Routing: `/(public)/[locality]/[sport]/[venue]/` con Server Components.
- Lógica de slots (`src/lib/slots.ts`): grilla de 90 min, `todayInMendoza()`.
- Migraciones 004–005 (security hardening, revoke public execute).

### Fase 3 — Reserva sin seña y cancelación por link
- RPC `create_booking` (v1 → v2 → v3): validación completa (slot, horario, duración, exclusión GIST, límite de turnos, teléfono bloqueado).
- RPC `cancel_booking`: verifica cancel_token, actualiza status.
- Página `/turnos/[token]`: muestra el turno y permite cancelar.
- Migraciones 006–008 aplicadas.

### Fase 4 — Panel de dueños (Bloques 1, 3 y 2 + deuda)

**Bloque 1 — Auth:**
- Login/logout (`src/app/actions/auth.ts`).
- Registro de dueños (`src/app/registro/`).
- Middleware: protege `/panel/*`, redirige a `/login` si no autenticado.
- Trigger `handle_new_user()` crea perfil en `profiles` al registrarse.
- Migraciones 009–011 aplicadas.

**Bloque 3 — CRUD de complejos y canchas:**
- Pages: `/panel/complejos/`, `/nuevo/`, `/[id]/`, `/[id]/canchas/`, `/[id]/canchas/nuevo/`, `/[id]/canchas/[cid]/`.
- Formularios: VenueForm (con mapa Leaflet), CourtForm, CourtHoursEditor, CourtPricesEditor.
- Server actions: `createVenueAction`, `updateVenueAction`, `createCourtAction`, `updateCourtAction`, `saveCourtHoursAction`, `saveCourtPricesAction` — cada una con audit_log.
- Horarios precargados por deporte: pádel 08:00–00:30, fútbol 14:00–00:00, tenis 08:00–23:00.
- Migración 012 aplicada (revoke handle_new_user, drop open_before_close).

**Bloque 2 — Agenda:**
- Vista diaria `/panel/complejos/[id]/agenda?fecha=YYYY-MM-DD`.
- (2026-11-25: la grilla se reemplazó por la agenda nueva, ver "Agenda nueva" más abajo.) Grid columnas = canchas, filas = tiempo.
- Acciones: cancelar turno, marcar pagado, marcar ausente, bloquear teléfono, crear bloqueo manual.
- WhatsApp deep-link con template `{nombre}`, `{cancha}`, `{dia}`, `{hora}`, `{total}` desde `venues.whatsapp_template`.
- Filtro por deporte (solo si hay más de uno). Cancelados/ausentes en gris. Badge de estado de pago.
- Todas las acciones escriben en `audit_log` (10 acciones cubiertas en total).
- Migración 013 aplicada (audit_log INSERT policy para owners).

**Deuda de Fase 4 — cerrada:**
- Editor de WhatsApp template en la página de edición del complejo, con vista previa live de las variables (`{nombre}`, `{cancha}`, `{dia}`, `{hora}`, `{total}`). `whatsapp_template` se persiste en `venues` via `updateVenueAction` y `createVenueAction`.
- Página `/panel/complejos/[id]/bloqueados`: lista de teléfonos bloqueados con botón "Desbloquear" por fila. `unblockPhoneAction` elimina de `blocked_phones` y escribe en `audit_log` (action: `delete`, entity: `blocked_phone`).
- Link rápido "Teléfonos bloqueados" en la página de edición del complejo.
- `blockPhonePanelAction` ya escribía en `audit_log` (action: `create`, entity: `blocked_phone`) — confirmado por test `audit.spec.ts:159`.

---

## Migraciones aplicadas (en orden)

| # | Archivo | Descripción |
|---|---------|-------------|
| 001 | `001_schema.sql` | Esquema completo: todas las tablas, índices, constraints |
| 002 | `002_rls.sql` | RLS baseline para todas las tablas |
| 003 | `003_seed.sql` | Seed: localities, sports, venue de prueba, 2 canchas, dueño de prueba |
| 004 | `004_security_hardening.sql` | Hardening post-advisor (search_path, permisos) |
| 005 | `005_revoke_public_execute.sql` | Revoke EXECUTE en funciones internas a PUBLIC |
| 006 | `006_booking_functions.sql` | RPC `create_booking` v1, `cancel_booking`, `get_court_availability` |
| 007 | `007_create_booking_v2.sql` | `create_booking` v2: 5 correcciones (dow, slot alignment, etc.) |
| 008 | `008_create_booking_v3.sql` | `create_booking` v3: cruce de medianoche, `auth_role()` para RLS |
| 009 | `009_owner_trigger.sql` | Trigger `handle_new_user()` → crea perfil en `profiles` |
| 010 | `010_drop_profiles_insert_self.sql` | Drop policy `profiles_insert_self`, add `audit_log_owner_read` |
| 011 | `011_fix_auth_role_permissions.sql` | GRANT EXECUTE en `auth_role()` a anon + authenticated |
| 012 | `012_security_and_hours.sql` | Revoke handle_new_user a PUBLIC; drop constraint `open_before_close` |
| 013 | `013_audit_log_owner_insert.sql` | Policy `audit_log_owner_insert`: owners pueden INSERT en audit_log para su venue |
| 014 | `014_push_subscriptions.sql` | Tabla `push_subscriptions` + `notification_outbox` + cron `push_send_cron` |
| 015 | `015_push_hardening.sql` | REVOKE en push_send_cron, pg_net → extensions schema, Vault URL/secret, create_booking v5 (sin cancel_token en outbox payload) |
| 016 | `016_outbox_discard.sql` | Status `discarded` en notification_outbox; policy `notif_outbox_owner_delete` (solo para cleanup de tests) |
| 017 | `017_phase6_mp.sql` | Fase 6 MP: mp_accounts, payments (currency), webhook_events, bookings (mp_order_id, hold_expires_at, deposit_amount), get_court_availability v2, expire_stale_holds + pg_cron, _validate_booking_slot, create_booking v4, create_booking_hold |

| 018 | `018_payment_rules.sql` | Aplicada por el revisor (2026-11-15). `create_booking` devuelve `pay_at_venue_not_allowed` si `allow_pay_at_venue = false`; trigger `trg_venues_payment_rules` (BEFORE INSERT OR UPDATE OF columnas de cobro) que hace cumplir las reglas de cobro en la base; chequeo de que los complejos existentes cumplen |

| 019 | `019_confirm_order_payment.sql` | Aplicada por el revisor (2026-11-15). Función `confirm_order_payment(p_booking_id, p_mp_order_id, p_mp_payment_id, p_amount, p_raw)` SECURITY DEFINER, `search_path = ''`, EXECUTE solo para `service_role`. Los 9 tests "migración 019" pasaron sin tocarlos (8 de entrada; el 9.º, "si el reembolso falla…", codificaba el bug del arreglo 1 del Bloque 4 y pasó al aplicar ese arreglo) |
| 020 | `020_cancellation_refunds.sql` | Aplicada por el revisor (2026-11-16); secreto `refund_retry_url` creado en Vault apuntando a `https://turnazo-chi.vercel.app/api/mp/refund-retry`. Los 5 tests "migración 020" y los 2 E2E salteados pasaron sin tocarlos. `cancel_booking_by_token` v3 (cancelación con devolución según `cancel_limit_hours` / `refund_policy`, marca el pago `refund_pending`, outbox con `refund_due`), `get_booking_by_token` v2 (`refund_policy`, `refund_available`, `refund_status`), `refund_retry_cron()` + cron `turnazo-refund-retry` cada 30 min (lee `refund_retry_url` y `push_secret` de Vault). Probada con rollback (ver Bloque 5). Al aplicarla deben pasar a verde los 5 tests marcados "migración 020" en `tests/integration/cancellation.test.ts` y dejan de saltearse los 2 E2E de `cancellation.spec.ts` |

| 021 | `021_security_lockdown.sql` | Aplicada por el revisor (2026-11-19), después del deploy `dpl_EjtXUcyNHyUG3tBLDCRSoXmKBV7c` (commit `99891c5`). Fase 7 S1: grants mínimos para anon/authenticated columna por columna (se revoca todo, incluidos TRUNCATE/TRIGGER/REFERENCES, y los privilegios por defecto); FK compuesta `bookings(court_id, venue_id) → courts(id, venue_id)` (C1); el dueño ya no escribe en `bookings`: RPCs `panel_create_block`, `panel_cancel_booking` (pago online → `refund_pending` en la misma transacción), `panel_mark_paid` (no si se pagó todo online; con seña, amount_paid = price_total), `panel_mark_no_show` (con pago online solo después de empezado el turno) (M2); trigger `trg_venues_status`: solo superadmin/servidor cambia `venues.status` (A1); `create_booking` / `create_booking_hold` solo `service_role` (C2/A2); `_validate_booking_slot` rechaza turnos a más de 30 días (`too_far_ahead`). Se aplica **después** del deploy del código de S1 (el código viejo llama a `create_booking` con anon). Validada en PGlite reconstruyendo 001–020 con stubs de Supabase: 64/64 consultas de la app y ataques |

| 022 | (rama `s2-captcha`) | Aplicada por el revisor. Fase 7 S2 (límites de intentos para Turnstile). El código que la usa está solo en `s2-captcha`; se integra después del merge de `rediseno` |
| 023 | `023_court_features.sql` | Aplicada por el revisor (2026-11-24). Etiquetas de cancha: `surface` (CHECK con la lista), `covered`, `lit`, `has_locker_room`; grants por columna |
| 024 | `024_venue_logos.sql` | Aplicada por el revisor (2026-11-24), con dos cambios sobre la propuesta (el archivo ya es igual a lo aplicado): SELECT de storage solo para el dueño (`venue_logos_owner_select`, nadie lista el bucket) y `venues_logo_path_check` (logo_path en la carpeta `{id}/` y sin `..`). `venues.logo_path`, bucket público `venue-logos` (512 KB, PNG/JPEG/WebP), políticas de dueño. Sus políticas tenían un error (`name` se resolvía como `venues.name`): lo corrige la 025 |
| 025 | `025_venue_logos_policies_fix.sql` | Aplicada por el revisor (2026-11-25; pg_policies dice `storage.foldername(objects.name)`). Recrea las 4 políticas de `venue-logos` con `objects.name` |
| 026 | `026_panel_create_booking.sql` | Aplicada por el revisor (2026-11-25). `panel_create_booking(venue, court, start, end, nombre, celular)`: el dueño carga un turno desde la agenda ("+ Cargar turno" / "+ Nuevo turno"). Verifica el dueño, valida con `_validate_booking_slot` (igual que la reserva pública), deja `confirmed` / `unpaid` / `source = 'manual'` con el precio de la cancha; horario ocupado → `slot_taken`; sin outbox. EXECUTE solo authenticated |

**Escrita, SIN APLICAR:** `027_localities_geo_court_format_notes.sql`:
- `localities.lat` / `lng` NOT NULL (las 4 existentes con el centroide oficial de Georef) y grant de SELECT;
- `courts.format` (`futbol_5`, `futbol_6`, `futbol_7`, `futbol_9`, `futbol_11`, `futsal` o NULL) con CHECK y un trigger `enforce_court_format` que rechaza formato en canchas que no son de fútbol (`format_only_futbol`; también si se cambia el deporte de una cancha con formato: el panel tiene que mandar NULL);
- `courts.notes` (200 caracteres como máximo, CHECK);
- grants por columna (lectura anon/authenticated; escritura del dueño en format y notes). Nadie salvo el servidor escribe localities.

**Aplicadas después (ver secciones de abajo):** 028 a 035 aplicadas. **Próxima migración:** `036_*.sql`

### Propuesta: localidades nuevas (falta decidir; NO implementado)
Cuando un dueño registra un complejo fuera de las localidades cargadas:
1. El dueño solo pone el pin (ya lo hace). La server action de crear/editar complejo recibe lat/lng, no una localidad elegida a mano. El cliente nunca crea localidades: no hay grants de escritura en `localities` para anon ni authenticated y no se agrega ninguna RPC para eso.
2. En el servidor, primero se busca una localidad existente cuyo centro esté a menos de ~6 km del pin. Esto hace falta porque Georef devuelve el **municipio**, y en Mendoza municipio = departamento: un complejo en La Consulta da "San Carlos" (verificado con la API). Sin este paso, La Consulta nunca se usaría.
3. Si no hay ninguna cerca: `GET https://apis.datos.gob.ar/georef/api/ubicacion?lat=…&lon=…` (sin clave, desde el servidor, timeout de 3 s). Se toma `municipio.nombre` (o `departamento.nombre` si viene vacío) y `provincia`. Si ya existe una localidad con ese slug, se usa; si no, se crea con el cliente de service role (`lib/supabase/admin.ts`) con nombre, slug y el centroide del municipio (`/georef/api/municipios?id=…&campos=centroide`). Se escribe en `audit_log` quién la originó.
4. Si Georef falla o el punto cae fuera de Argentina: se guarda el complejo en la localidad más cercana y el superadmin lo revisa al aprobarlo (el complejo entra `pending` igual).
5. Visibilidad: la localidad aparece en el inicio solo si tiene al menos un complejo aprobado. Lo hace la consulta del inicio (ya cuenta complejos aprobados). Si querés que también lo haga la base, sería una política RLS para anon en `localities` con `EXISTS (venue aprobado)`, en otra migración.

Ojo, dato a revisar: `padelmates` (aprobado, en Tunuyán) tiene el pin en Guaymallén (-32.8908, -68.8272, Georef lo confirma). Con el orden por cercanía va a quedar lejos de Tunuyán: el pin o la localidad están mal.

**Vault (ya configurado con la 020):** `refund_retry_url` = `https://turnazo-chi.vercel.app/api/mp/refund-retry`; `push_secret` es el mismo `PUSH_SEND_SECRET` de Vercel. Si cambia el dominio hay que actualizar `refund_retry_url` y `push_send_url`.
(`push_secret` ya existe; es el mismo `PUSH_SEND_SECRET` de Vercel.)

---

## Tests actuales

| Suite | Herramienta | Tests | Estado |
|-------|------------|-------|--------|
| Unitarios + integración | Vitest | 437 | 437 ✓ (2026-11-30, rama `s2` rebasada sobre `main` con `ajustes-reserva`, antes del merge) |
| E2E | Playwright | 198 (incluye el setup de login) | 198 ✓ (2026-11-30, rama `s2` antes del merge; --workers=1 en 12 tandas de 1 a 3 archivos, 209 corridas contando el setup de cada tanda; 0 fallas, 0 salteados) |

Ojo: la base es compartida con complejos reales creados desde el panel (`padelmates`, `futmates` en Tunuyán). `public.spec.ts` ya no asume "2 complejos" en la home ni un único "1 complejo" en `/tunuyan`: lee el conteo dentro del link de Tunuyán / de Pádel.

Archivos E2E:
- `public.spec.ts` — flujo público (booking + cancelación)
- `panel.spec.ts` — CRUD panel + audit_log de court_hours
- `agenda.spec.ts` — agenda day view, bloques manuales
- `audit.spec.ts` — 5 tests de audit_log (cancel, mark_paid, mark_no_show, block_phone, create_block)
- `settings.spec.ts` — 5 tests de WhatsApp template editor y teléfonos bloqueados
- `push.spec.ts` — 6 tests: 2 de auth guard (401), subscribe button, guía iPhone PWA
- `payment-settings.spec.ts` — 10 tests de configuración de cobro, sin MP y con una cuenta MP falsa (lee `SUPABASE_SERVICE_ROLE_KEY` de `.env.local` para crearla y borrarla); incluye la pantalla pública de reserva en modo "solo pago online" (ahora: ofrece solo "Pagar el total online")
- `cancellation.spec.ts` — 5 tests (Bloque 5): panel "Cancelaciones" (guarda plazo + política, persiste al recargar, rechaza fuera de rango), panel agenda: cancelar una reserva con pago online muestra "Se le devolverán $X al jugador", pide confirmar, cancela y deja la devolución en proceso (`refund_failed`, sin token de MP en local), y jugador con pago online (devolución total dentro del plazo → avisa el monto, cancela, devolución "en proceso"; política `none` → aviso, checkbox obligatorio, cancela sin devolver). Los 2 del jugador se saltean si la 020 no está aplicada. La limpieza busca las reservas `E2E Cancel*` por nombre (no por ids en memoria: si un test falla, Playwright reinicia el worker y vuelve a correr `beforeAll`), borra primero `payments` y `audit_log`, después reservas y outbox; restaura la política original.
- `payment-flow.spec.ts` — 8 tests del pago del jugador (Bloques 3 y 4): opciones según configuración, "pagar en el lugar" sigue usando `create_booking`, pago online con cuenta MP falsa → error claro y hold liberado, pantalla `/pago/[token]` (pendiente con cuenta regresiva → confirmada al cambiar la base; botón "Cancelar y elegir otro horario" → hold `expired` y vuelve a `/reservar` del mismo horario; vencida; cancelada; token inexistente). Nunca llama a Mercado Pago. Limpia bookings `E2E Pago*`, la cuenta MP falsa y restaura el cobro original.

Ramas (2026-11-24):
- `s2-captcha`: Fase 7 S2 (Turnstile + límites; la 022 ya está aplicada). **Sin push** hasta que el revisor cargue las claves de Turnstile en Vercel. Orden decidido: primero se mergea `rediseno` a `main`, después `s2-captcha`.
- `rediseno`: rediseño visual por etapas (D0–D2 visual, M1–M7 usabilidad), un commit por etapa. Se mergea a `main` solo con OK del revisor.

Rediseño D0 (paleta, fuente, modo claro/oscuro):
- Colores en un solo lugar: variables CSS en `src/app/globals.css` (claro en `:root`, oscuro en `[data-theme="dark"]` y en un bloque `prefers-color-scheme` para cuando no hay JS) expuestas a Tailwind con `@theme inline`: `bg`, `surface`, `surface-2`, `ink`, `ink-muted`, `line`, `brand`, `primary`/`on-primary`, `accent`/`on-accent`, `danger`(`-soft`), `warning`(`-soft`), `ring`. En oscuro `primary` es lima (el verde oscuro es el fondo). El lima va solo de fondo.
- `tests/unit/theme-contrast.test.ts` lee `globals.css` y exige AA (4.5:1) para cada par texto/fondo en los dos modos; además que el lima no sea color de texto.
- Modo: `src/lib/theme.ts` (`THEME_SCRIPT` inline en el `<head>`, sin parpadeo): automático sigue al celular; el botón `components/theme-toggle.tsx` (encabezado público) cicla Automático → Claro → Oscuro y guarda solo `turnazo-theme` en localStorage. Actualiza el color de la barra del celular. Tests: `tests/unit/theme.test.ts` (ejecuta el mismo script con un navegador simulado) y `tests/e2e/theme.spec.ts`.
- Fuente Outfit (500 texto, 800 títulos) con `next/font`.
- Desde D2 no queda ninguna pantalla forzada en claro.

Historias de turnos libres (panel; diseño en diseno/historias.png, fuera del repo):
- Agenda del complejo → "Compartir turnos libres" (/panel/complejos/{id}/historia): día (hoy + 6), deporte (si el club tiene varios) y estilo Pizarra / Invitación / Urgencia con la vista previa de los 3 (la misma imagen que se descarga). "Descargar" (Content-Disposition attachment) y "Compartir" (navigator.share con el archivo si el navegador puede; si no, avisa que use Descargar).
- Imagen: GET /panel/complejos/{id}/historia/imagen?fecha=&deporte=&estilo=[&descargar=1] → PNG 1080×1920 con next/og (ImageResponse), Outfit 500/800 (src/assets/fonts, OFL; outputFileTracingIncludes en next.config). Contenido: círculo con las iniciales del club (no hay logo todavía), nombre y localidad, DEPORTE en una pastilla grande, el día, hasta 6 horarios libres con precio (los mismos que ve el jugador: libres, con precio, sin los que ya empezaron), el link y la marca Turnazo. Cache-Control private, no-store.
- Solo el dueño: getStoryData (lib/stories.ts) verifica la sesión y venues.owner_id con el cliente del dueño; si no es el dueño, 404 (sin decir si el complejo existe). /panel/* sin sesión va al login (middleware).
- Link en la imagen: {host}/c/{primeros 8 del id}/{deporte} (src/app/c/[code]/[sport]/route.ts) redirige a la página del complejo; busca por rango de uuid entre los complejos aprobados y, si no hay exactamente uno, va al inicio.
- Tests: tests/e2e/historias.spec.ts (agenda → elegir → vistas previas → descarga PNG 1080×1920; sin sesión → login; complejo de otro dueño → 404; link corto) y tests/unit/stories.test.ts.

- Día de la imagen: la ruta responde `X-Historia-Fecha` con el día dibujado (hora de Mendoza). E2E: por defecto es hoy, al elegir otro día la vista previa, la descarga y la imagen usan ese día, y un día pasado vuelve a hoy; unit: "hoy" cerca de medianoche (02:30 UTC = 23:30 del día anterior en Mendoza). El "Martes 1" de las capturas anteriores era una imagen pedida a mano con ?fecha= de otro día, no un error.

Velocidad (2026-11-25):
- Causa: Supabase está en us-east-2 (Ohio) y las funciones de Vercel estaban en gru1 (San Pablo): cada consulta cruzaba el continente. `vercel.json`: `regions: ["cle1"]` (Cleveland). La mudanza de la base a São Paulo va con S7.
- Consultas en cadena juntadas: inicio (localidades, deportes y complejos en una tanda: `getLocalitiesAndSportsWithCounts`), complejo (deporte, complejo y canchas a la vez, con React cache: `generateMetadata` y la página no repiten), agenda (complejo, canchas y reservas a la vez).
- Medido desde Argentina (tiempo hasta el primer byte, mediana de 15 pedidos, deploy viejo y nuevo uno detrás del otro; agenda con la sesión del dueño de prueba):

  | Pantalla | Antes (gru1) | Después (cle1 + consultas juntas) |
  |---|---|---|
  | Inicio | 1132 ms | 572 ms |
  | Lista (/tunuyan/padel) | 642 ms | 506 ms |
  | Complejo | 798 ms | 485 ms |
  | Agenda | 1257 ms | 518 ms |

  Lo que queda es en buena parte el viaje Argentina ↔ Cleveland (antes ese tramo era corto y el largo era cada consulta). La lista hace todavía 3 pasos seguidos (localidad/deporte → complejos → disponibilidad), ahora de pocos ms cada uno.

Logo del club (024 y 025 aplicadas; hasta 10 MB desde 2026-11-25):
- Panel del complejo → "Logo del club" (`components/panel/venue-logo-section.tsx`): el logo actual o las iniciales, "Subir logo" / "Cambiar logo" y "Quitar logo" (44 px). Acepta hasta 10 MB (más se avisa antes de mandar).
- El servidor lo achica con sharp (`lib/venue-logo-shrink.ts`): 1024 px de lado como máximo (sin agrandar ni recortar), menos de 512 KB, MISMO formato (PNG con su transparencia, JPEG, WebP), orientación EXIF aplicada y sin metadatos. Si no entra, baja la calidad y después el lado en proporción.
- Vercel corta los pedidos de más de 4,5 MB: si el archivo pesa más de 4 MB, el navegador lo baja antes a 2048 px (o 1024) en el mismo formato; si no puede (un navegador que no sabe guardar WebP), avisa. `next.config`: `serverActions.bodySizeLimit` y `proxyClientMaxBodySize` en 11mb.
- Portada, panel e historias: el logo entero y como se subió, sin círculo que lo recorte ni fondo blanco (respeta la transparencia).
- `uploadVenueLogoAction` / `removeVenueLogoAction` (actions/panel.ts), con la sesión del dueño (las políticas de storage hacen cumplir la carpeta): verifica que el complejo sea suyo, tamaño ≤ 512 KB y el tipo REAL por los primeros bytes (`detectLogoType` en lib/venue-logo.ts: PNG, JPEG, WebP; la extensión y el Content-Type no cuentan). Sube a `{venue_id}/logo-{timestamp}.{ext}` (nombre nuevo cada vez: la URL pública cambia y nadie ve el viejo de caché), guarda logo_path, borra el anterior y escribe audit_log.
- Se muestra por la URL pública del bucket (no necesita política de lectura): portada del complejo (`components/club-logo.tsx`, círculo junto al nombre) y panel. Sin logo, iniciales en verde sobre lima.
- Historia: `getStoryData` baja el logo por su URL pública y lo pasa como data URI (vuelve a mirar los bytes; si falla, iniciales). next/og dibuja PNG y JPEG pero deja vacío el WebP: el WebP se convierte a PNG con `sharp` (agregado como dependencia directa; ya venía con Next, misma versión 0.35.5).
- Tests: `tests/unit/venue-logo.test.ts` (bytes), `tests/unit/venue-logo-shrink.test.ts` (PNG con alfa, JPEG, WebP, sin agrandar, EXIF, imagen rota), `tests/integration/venue-logos.test.ts` (A no sube, no pisa, no borra ni lista en la carpeta de B; no apunta logo_path a otra carpeta ni con `..`; la acción rechaza un SVG con nombre .png, más de 10 MB, sin archivo, una imagen rota y el complejo ajeno; A sube un PNG de 3 MB que se guarda achicado y sigue PNG con alfa, lo cambia y lo quita) y `tests/e2e/logo.spec.ts` (iniciales → logo en la portada y en la historia, PNG y WebP; archivo falso rechazado; aviso de 10 MB; el dueño sube un PNG transparente y una foto de más de 4 MB, se guardan achicados en su formato, se ven enteros, y lo quita).

Agenda nueva (2026-11-25; diseno/agenda-v2.png, pantallas 1 y 2; `components/panel/agenda-day.tsx`, reemplaza a la grilla):
- Días Hoy + 6 (y el elegido) y "Otra fecha". Resumen del día de todas las canchas: turnos, $ a cobrar (lo que falta de los confirmados) y libres.
- Pestañas por cancha con su cantidad de turnos y "Todas" (recordada en el dispositivo). En "Todas", en pantallas anchas, una columna por cancha lado a lado; en el celular, una lista con el nombre de la cancha.
- Lista en orden de hora: turnos (hora y fin, nombre, celular, pago en lima pagado/seña o ámbar sin pagar, WhatsApp de 44 px), bloqueos y libres punteados con "+ Cargar turno". Línea AHORA si el día es hoy. Los cancelados no se listan (su horario aparece libre).
- Barra fija abajo: "+ Nuevo turno" y "Compartir libres".
- Hoja del turno: "Cobrado $X" y "WhatsApp" grandes arriba; abajo "Marcar que no vino", "Cancelar turno" y "Bloquear este número" (estos dos piden confirmación). Hoja "Nuevo turno": turno de un jugador (cancha, horario libre, nombre, celular; necesita la 026) o bloquear horario (lo de antes).
- No se hizo "Mover a otro horario" ni "3er turno este mes" del diseño: no estaban en el pedido.
- Tests: `tests/e2e/agenda-v2.spec.ts` (nuevo) y agenda, audit, panel-movil y cancellation adaptados; `tests/integration/panel-create-booking.test.ts` (026).

Cargar cancha por pasos (2026-11-25; diseno/agenda-v2.png, pantalla 3):
- 1 Datos (`/canchas/nuevo`): nombre, deporte y duración con botones (la duración sigue a la del deporte hasta que se toca), superficie, Techada / Iluminada / Vestuario / Visible. "Siguiente: precios →".
- 2 Precios (`/canchas/{id}?paso=precios`): aviso lima "Cancha X cargada · Ya aparece en la app. Te faltan los precios.", el aviso de horarios sin precio ahí mismo (se va al guardar los que faltan), precios y horarios. 3 Listo (`?paso=listo`): "Cancha X lista" o lo que falta, y Ver la agenda / Cargar otra cancha.
- Aviso "Guardado" en todo el panel (`components/panel/saved-toast.tsx`, uno solo en el layout; `useSavedNotice` en cada formulario): datos del complejo, cancha, horarios, precios, cobro, cancelaciones, logo, desbloquear, Mercado Pago y las acciones de la agenda.
- Los editores de horarios y precios ahora se mandan con onSubmit: con `action=` React 19 hacía form.reset() y después de guardar todas las filas mostraban "Dom" (lo guardado estaba bien). Controles de 44 px.
- Tests: `tests/e2e/cancha.spec.ts`.

Inicio con "¿Dónde?" y complejos en la misma pantalla (2026-11-25; necesita la 027, aplicada):
- "¿Dónde?" es una sola barra desplegable (`components/where-bar.tsx`, select nativo de 48 px) con las localidades que tienen al menos un complejo aprobado ("Tunuyán · 3 complejos"). Las que no tienen no aparecen: `/la-consulta` abre el inicio con la primera que sí.
- Sin localidad en la URL: con permiso de ubicación YA dado, la más cercana (por el centro de la localidad, 027) y la lista ordenada por distancia ("· a 0,5 km"); sin permiso, la última que usó (localStorage) o la primera. "Usar mi ubicación" pide el permiso solo si el jugador lo toca. La posición no se guarda. Reemplaza a `OpenRememberedSearch`.
- Debajo, en la misma pantalla, los complejos del deporte (`components/venue-results.tsx`, el mismo de `/[localidad]/[deporte]`): "¿A qué hora querés jugar?" con Ahora · 18–20 · 20–22 · 22+ y "Otra hora…" (08 a 23; `?hora=19` = turnos que empiezan de 18:30 a 19:59, porque con la grilla de 90 min ningún turno empieza justo a las 19). Solo aparecen los complejos con lugar a esa hora, primero el que tiene MÁS turnos libres (`lib/rank-venues.ts`, para repartir), con "N turnos libres …" y hasta 4 horarios. El botón "Ver N complejos" ya no existe.
- Localidad desde el pin (propuesta aprobada, `lib/locality-resolver.ts`): el formulario del complejo ya no tiene selector de localidad. Al crear (o al mover el pin al editar), el servidor busca una localidad a menos de 6 km; si no hay, consulta Georef (`/ubicacion`, 3 s de timeout) y usa o crea el municipio con la clave de servicio (centroide de Georef), con `audit_log` (`entity = 'locality'`); si Georef falla, la más cercana con `locality_source = 'fallback'` en el audit del complejo, para que la revise el superadmin al aprobarlo.
- El mapa del complejo nuevo arranca SIN pin, y sin pin no se guarda ("Marcá en el mapa dónde está el complejo."). Antes el marcador arrancaba en el centro de Mendoza (-32.8908, -68.8272): es exactamente el pin de padelmates, que seguramente nunca lo movió. Sus datos no se tocaron (lo revisa Igna).
- Tests: `tests/unit/locality-resolver.test.ts`, `tests/unit/franjas.test.ts` (hora exacta y orden); E2E `inicio.spec.ts` (barra, orden, hora, ubicación), `panel.spec.ts` (sin pin), `public.spec`, `rediseno.spec`.

Fútbol: formato de la cancha (2026-11-25; 027):
- Panel: en la carga de cancha, si el deporte es fútbol aparece "Formato" con 6 botones (Fútbol 5, 6, 7, 9, 11, Futsal; radios de 44 px). Con pádel o tenis no se muestra y el servidor guarda `format = NULL` aunque el formulario lo mande (`formatForSport` en `actions/panel.ts`); así una cancha que pasa a pádel nunca choca con el trigger `enforce_court_format`.
- Inicio y lista, solo con fútbol: chips "Todos · 5 · 6 · 7 · 9 · 11 · Futsal" (`?formato=`, `components/format-chips.tsx`) que dejan solo las canchas de ese formato (`filterByFormat`, también para "Lo antes posible"); cambiar la hora conserva el formato.
- Tarjeta y portada: el formato va primero en las etiquetas ("Fútbol 5 · 1 cancha · turnos de 60 min"; en la portada sin repetir "Fútbol"), y en la pestaña de la cancha ("Cancha 1 · Fútbol 5").
- Hoy la única cancha de fútbol (futmates) no tiene formato: aparece con "Todos" y no con un formato hasta que el dueño lo elija.
- Tests: `tests/unit/court-format.test.ts`, `court-tags.test.ts`; `tests/integration/court-format.test.ts` (API: dueño, anon, CHECK, trigger, notes de 200; acciones: crear con formato, pasar a pádel → NULL); E2E `tests/e2e/formato.spec.ts` (crea y borra "E2E Formato F5" en el complejo de prueba).

Aclaraciones de la cancha (2026-11-25; 027):
- Panel: "Aclaraciones (opcional)" en la carga de cancha (textarea con `maxlength=200` y contador "46/200"). El servidor recorta espacios, guarda NULL si queda vacío y rechaza más de 200 (además del CHECK de la 027).
- Se muestran en la portada del complejo (debajo de las pestañas, la de la cancha elegida), en la hoja de reserva y en `/reservar`, como texto: React las escapa, no hay `dangerouslySetInnerHTML`. Probado con `<b>` y `<img onerror>`: se ve el texto literal y no se arma ningún elemento.
- Tests: `tests/integration/court-format.test.ts` (acción: espacios, vacío → NULL, 201 → error, el HTML se guarda como texto); E2E `tests/e2e/aclaraciones.spec.ts` (usa la cancha de prueba y le deja `notes = NULL`).

Mapa chiquito clickeable (2026-11-25, antes del merge):
- En la tarjeta de la lista/inicio y en la tarjeta de dirección del complejo, el mapa chiquito es un `<a>` (`MiniMapLink`, 76 o 56 px) a Google Maps con el pin real, la misma URL que "Ir" (`mapsUrl` en `lib/geo.ts`), `target="_blank"`, `rel="noopener noreferrer"` y `aria-label="Ver ubicación de {complejo} en el mapa"`.
- En la lista, el resto de la tarjeta lleva al complejo: el nombre es un link estirado (`after:absolute inset-0`) y el mapa y los turnos quedan por encima (z-10).
- Tests: `lista.spec` (atributos, 44 px, que el toque caiga en el mapa y que tocar la dirección abra el complejo) y `complejo.spec` (mismo href que "Ir").

Plantilla de WhatsApp más fácil (2026-11-25, antes del merge; sin migración):
- `components/panel/wa-template-editor.tsx`: editor (contenteditable, `role="textbox"`) donde las variables se ven como pastillas lima ("Nombre", "Cancha", "Día", "Hora", "Total", `contenteditable=false`: una tecla las borra enteras). Botones "+ Nombre"… de 44 px que insertan en el cursor (o al final si el cursor no está en el editor). "Volver al mensaje original". Contador /500. Vista previa como antes. Pegar pega solo texto; Enter inserta un salto de línea; `{nombre}` escrito a mano se vuelve pastilla al salir del editor.
- Se guarda como hoy: texto con `{variables}` en un campo oculto `whatsapp_template` (`lib/wa-template.ts`: parse/serialize, ida y vuelta sin cambios; llaves desconocidas como `{link}` quedan como texto).
- Mensaje por defecto (`DEFAULT_WA_TEMPLATE`): "¡Hola {nombre}! Tu turno en {cancha} el {dia} a las {hora} está confirmado. Total: {total}. ¡Te esperamos!". Viene cargado en un complejo sin plantilla, y la agenda lo usa si el complejo no tiene plantilla guardada (antes abría WhatsApp sin texto).
- Tests: `tests/unit/wa-template.test.ts`; E2E `settings.spec.ts` (pastillas, botones de 44 px, insertar en el cursor y al final, borrar con una tecla, original, guardar, contraste AA claro/oscuro; restaura la plantilla del complejo de prueba).

Rediseño M4 (Mi turno):
- "Guardá este link" arriba de todo (borde primary): el link de Mi turno en un campo de solo lectura y "Copiar link" (44 px; sin permiso de portapapeles queda seleccionado para copiar a mano).
- Con el turno confirmado: "Compartir por WhatsApp" (wa.me/?text= con cancha, día, horario, dirección y "Cómo llegar"; SIN el link de Mi turno, porque con él se puede cancelar), "Agregar al calendario" (GET /turnos/{token}/calendario → turno.ics, RFC 5545, horas en UTC, Cache-Control private/no-store; 404 si el turno no existe o no está confirmado) y "Cómo llegar" (Google Maps con el pin del complejo; sin pin, nombre y dirección).
- lib/mi-turno.ts (reserva por token, link de Cómo llegar, origen del pedido) y lib/ics.ts (con test). El link se arma con el host del pedido, así sirve en local, en el Preview y en producción.
- E2E tests/e2e/mi-turno.spec.ts con fecha "viernes 14+ días" (antes "26+ días" podía caer a más de 30 y la base devolvía too_far_ahead).

Rediseño V2 (diseño aprobado "versión 2"; la imagen de referencia está en diseno/, fuera del repo):
- V2a · Inicio: deporte y lugar en una sola pantalla (?localidad=&deporte=; sin elección, la búsqueda recordada o la primera con complejos). Portada verde con líneas de cancha (SVG, clase `.cover` en globals.css: primary en claro, surface en oscuro, mismas variables), "Hola, Juan" + "No soy yo", "¿Jugamos hoy?" y "Lo antes posible · 18:00 · complejo →" (primer turno libre CON precio de hoy o, si no queda, de mañana), que abre el complejo con la hoja de ese turno (?cancha=&inicio=, la hoja limpia la URL). "¿Qué querés jugar?" con íconos de línea (components/sport-art.tsx), el elegido en primary, sin complejos "Pronto" sin link. "¿Dónde?": chips "Tunuyán · 3", sin complejos "· pronto". /[localidad] redirige al inicio con esa localidad; /[localidad]/[deporte] sigue igual. Se quitó "Seguir en…" (lo reemplaza la portada).
- lib/free-slots.ts: canchas de una localidad+deporte en UNA consulta; disponibilidad con get_court_availability una vez por cancha y fecha por request (React cache), tope MAX_COURTS = 24 canchas; solo hoy y, si hace falta, mañana.
- V2b · Lista de complejos: franjas de hoy Ahora · 18–20 · 20–22 · 22+ (?franja=, lib/franjas.ts con test). Cada complejo en tarjeta: mapa chiquito ESQUEMÁTICO en SVG (components/mini-map.tsx: calles dibujadas y pin con las variables del tema; sin tiles ni pedidos externos; la ubicación real queda en "Ir"/"Cómo llegar"), nombre, dirección, distancia solo si el jugador YA dio permiso de ubicación (nunca se pide; components/venue-distance.tsx), etiquetas con lo que existe ("2 canchas · turnos de 90 min") y los próximos 4 horarios libres con precio de la franja en chips lima (horarios distintos), que abren el complejo con la hoja de ese turno. Primero los que tienen lugar; "N complejos con lugar". El mapa grande (Leaflet + OSM, con su atribución) sale de arriba y se carga recién con "Ver todos en el mapa". La lista acepta ?_now= solo fuera de producción (igual que el complejo) para los tests.
- V2c · Complejo: portada verde (~200 px, clase .cover) con las líneas de cancha del deporte, flecha de volver de 44 px (en escritorio siguen las migas), nombre grande y "Pádel · 2 canchas". Tarjeta flotante con dirección, mapa chiquito esquemático (el mismo de V2b) y "Ir" (Google Maps con el pin real). Días en una fila deslizable (Hoy, Mar 25…, los 30 días reservables; el elegido se centra). Pestañas por cancha (?c=, links: funcionan sin JavaScript) y "Turnos de 90 min". Grilla de 4 columnas: libre en tarjeta neutra con precio, elegido en lima con borde primary, ocupado punteado y tachado, sin precio "Consultá". Tocar un turno lo ELIGE y aparece la barra fija "Hoy 19:00 · Cancha 1 · $10.000" + "Reservar", que abre la hoja de M2 (con datos recordados: turno → Reservar → Confirmar = 3 toques; antes 2). Sin JavaScript el turno sigue siendo un link a /reservar. Se quitó DateNavigator (lo reemplaza la fila de días).
- Etiquetas (023, APLICADA por el revisor el 2026-11-24): en el panel, el formulario de la cancha tiene "Superficie" (select con las 5 opciones o "Sin indicar") y tres interruptores (role=switch, 44 px): Techada, Iluminada, Vestuario; createCourtAction/updateCourtAction los guardan (zod valida la superficie). La lista y la portada del complejo muestran lo cargado ("Sintético · Techada · Iluminada", lib/court-tags.ts); si no hay nada, "2 canchas · turnos de 90 min". tests/integration/court-features.test.ts: el dueño edita sus canchas; no puede editar las de otro dueño (ni por la API ni por updateCourtAction); anon lee y no escribe; el CHECK rechaza superficies inventadas. E2E: tests/e2e/etiquetas.spec.ts (deja la cancha de prueba como estaba).
- Fila de días del complejo: el primero siempre es "Hoy" y nunca hay días pasados; una ?fecha= vieja abre hoy.
- Migración 023 (supabase/migrations/023_court_features.sql), aplicada por el revisor: courts.surface (CHECK sintetico/pasto/cemento/polvo_ladrillo/blindex o NULL), covered, lit, has_locker_room (boolean NOT NULL DEFAULT false); SELECT a anon y authenticated de esas columnas, INSERT/UPDATE a authenticated (el dueño edita la cancha con UPDATE directo + RLS courts_owner_all; no hay RPC panel_* de canchas). La app todavía no la usa.
- Editor de precios: "Agregar franja" propone el tramo abierto que falta cubrir (futmates: 22:00 a 00:00) o el horario de apertura de la cancha; ya no 08:00–22:00 fijo (defaultPriceRow en lib/price-coverage.ts, con test).
- Bug de futmates (22:00 y 23:00 sin precio): la cancha abre de 10:00 a 00:00 y el precio está cargado de 08:00 a 22:00 (la fila que propone el editor por defecto). No es un error de cálculo: falta la franja de precio. La base rechaza esas reservas (price_not_set). Arreglo: la grilla ya no ofrece como libre un turno sin precio ("Consultá al complejo", sin link), "Lo antes posible" y la lista los saltean, y el panel de la cancha avisa "Hay turnos sin precio: 22:00 a 00:00 · todos los días" (lib/price-coverage.ts + tests/unit/price-coverage.test.ts). Los datos de futmates no se tocaron: el dueño tiene que agregar la franja 22:00–00:00.

Pendientes de M3:
- Teléfono bloqueado (y todo error general): los datos vuelven a la línea recordada con "Cambiar" y "No soy yo"; con los campos abiertos, "No soy yo" va dentro de la misma tarjeta. Los errores sin reintento muestran "Cerrar" (44 px) donde iba Confirmar: en la hoja la cierra; en /reservar vuelve al complejo.
- Celular siempre "característica + espacio + número" (`formatArgentinePhone` en lib/phone.ts, con la lista de características de 3 dígitos; "11" de 2; el resto de 4): línea recordada, campos (al salir del campo) y Mi turno. Se recuerda ya formateado.
- Error de Mercado Pago → "Pagar en el lugar": `tests/integration/mp-pay-at-venue.test.ts` (complejo propio, MP simulado) confirma que el hold se libera antes de devolver el error y queda una sola reserva activa; dos toques → una reserva + slot_taken; si otro jugador toma el turno en el medio → slot_taken con "Ver otros horarios". Si no se pudo liberar el hold, la acción devuelve `mp_hold_not_released` ("el turno queda apartado a tu nombre 10 minutos") en vez de ofrecer "Pagar en el lugar". Propuesta de base (no aplicada): ver "Propuesta: create_booking que reemplaza el hold".
- M4 (Mi turno) hecho después, ver "Rediseño M4".

Rediseño M3 (errores con acción) y ajuste de datos recordados:
- Datos recordados (hoja y /reservar): una línea "Juan Pérez · 2622 123456" con "Cambiar" (44 px, despliega los campos) y "No soy yo". Sin datos recordados, los campos como antes. Nombre y celular son campos controlados: lo escrito no se borra cuando la reserva vuelve con error. Solo se recuerda un celular con 8+ dígitos y un nombre de 2+ letras (antes se guardaba un celular mal escrito).
- `src/lib/booking-errors.ts`: catálogo único código → mensaje corto + acción. `lib/booking-messages.ts` ahora sale de ahí (las server actions no cambiaron; devuelven los mensajes nuevos). Acciones: `other_times` (turno tomado / pasado / fuera de grilla → "Ver otros horarios" reemplaza a Confirmar; en la hoja cierra y recarga el día; en /reservar vuelve al complejo con la fecha), `field` (nombre / celular → se marca el campo con `aria-invalid`, mensaje debajo y foco), `none` (límite de 3 turnos, teléfono bloqueado, complejo/cancha no disponible, sin precio → solo el mensaje, sin botón), `wait` (pago en curso; rate limit de S2: "Esperá un minuto y probá de nuevo"), `pay_at_venue_or_retry` (Mercado Pago → "Pagar en el lugar" si el complejo lo permite —cambia la opción y reserva en un toque— y "Reintentar el pago"), `change_payment`, `retry` (genérico).
- La validación del servidor (zod) devolvía textos genéricos en inglés para nombre/celular: el formulario muestra los del catálogo.
- Al mergear S2: `ABUSE_MESSAGES.tooMany` debería usar `bookingError("too_many_attempts").message` (mientras tanto el catálogo reconoce el texto actual de S2 como alias).
- `tests/integration/booking-errors.test.ts`: lee de las migraciones la definición vigente de `create_booking`, `create_booking_hold` y `_validate_booking_slot` (más los códigos propios de la acción de pago) y exige que cada código tenga mensaje (≤ 110 caracteres) y acción; contra la base real, la server action devuelve errores del catálogo. Encontró `invalid_period`, que antes caía en el mensaje genérico.
- E2E: `errores.spec.ts` (celular inválido marca el campo y no se borra; teléfono bloqueado sin reintento) y `hoja.spec.ts` (turno tomado → "Ver otros horarios" recarga el día; error de MP → "Pagar en el lugar" reserva en un toque).
- Capturas: `13-hoja-recordada`, `14-error-tomado`, `15-error-celular`, `16-error-bloqueado` (claro/oscuro).

Rediseño M2 (reserva en la hoja del complejo):
- `src/components/booking-sheet.tsx`: tocar un turno libre abre una hoja (abajo en el celular, centrada en escritorio) con el mismo `BookingForm` y las MISMAS server actions que /reservar (online → `startPaymentAction` → Mercado Pago; en el lugar → `createBookingAction` → /turnos/…). Las server actions no cambiaron. Con datos recordados: turno → Confirmar = 2 toques.
- El turno sigue siendo un `<a href="/reservar?…">`: sin JavaScript (o Ctrl/Cmd + clic) se usa la página /reservar, que sigue igual.
- `BookingForm`: pie fijo abajo (`sticky`) con el error pegado al botón (`data-testid="reserva-error"`), en la hoja y en /reservar. Lugar reservado para Turnstile: `<div data-captcha-slot>` (se completa al mergear `s2-captcha`; no se trajo código de esa rama).
- `src/lib/payment-options.ts`: `buildPaymentOptions` (sacado de /reservar, mismo cálculo) para la página y la hoja.
- Celular: las migas de pan se reemplazan por "← Volver" (44 px) al paso anterior lógico (`components/breadcrumbs.tsx`): localidad → inicio, complejos → localidad, complejo → complejos, reservar → complejo con su fecha, mi turno / pago → inicio. Escritorio: migas completas.
- Inicio: título "¿Dónde jugamos?"; el saludo usa solo el primer nombre.
- `tests/e2e/hoja.spec.ts`: 2 toques con datos recordados, Confirmar a la vista, lugar del captcha, error pegado al botón cuando el turno se ocupa con la hoja abierta, Cerrar/Escape, sin JS → /reservar, pago online desde la hoja con la cuenta MP falsa (error de MP; se restaura el cobro), "← Volver" y migas en escritorio.
- Capturas: `11-hoja` y `12-hoja-error` (claro/oscuro).

Rediseño M1 (recordar al jugador, 44 px en el flujo público):
- `src/lib/player-memory.ts`: localStorage `turnazo-jugador` con SOLO nombre, celular, última localidad y último deporte (`sanitizePlayerMemory` descarta cualquier otro campo, slugs raros y textos largos). Nunca el email ni nada del pago. `tests/unit/player-memory.test.ts`.
- Nombre y celular se guardan al enviar el formulario de reserva; la próxima reserva viene precargada con "Reservás como Juan · No soy yo". Localidad y deporte se guardan al mirar la lista de complejos o un complejo.
- Inicio: tarjeta "Hola, Juan" + "Seguir en Tunuyán · Pádel" + "No soy yo". "No soy yo" (44 px, en el inicio y al reservar) borra todo lo recordado.
- 44 px en todo el flujo público: migas de pan, "Cómo llegar", links de texto ("Volver al inicio", "Buscar otro turno"…), casilla "Entiendo que no hay devolución" y los botones de zoom del mapa. `tests/e2e/tactil.spec.ts` recorre inicio → localidad → complejos → complejo → reservar → mi turno y las pantallas de error, y falla con la lista de lo que mida menos de 44 × 44.
- `tests/e2e/recordar.spec.ts`: "Seguir en…", reserva real en el complejo de prueba (borrada al final) que guarda solo los 4 campos (sin email aunque se haya escrito), precarga, "No soy yo" en reservar y en el inicio, y un valor manipulado en localStorage que se ignora.
- Capturas 390 px claro/oscuro: `9-inicio-seguir`, `10-reservar-recordado`, `2-complejo` (con el "Ocupado" nuevo).

Rediseño D2 (panel del dueño, login y registro):
- Todo el panel, login y registro con los colores por función (modo oscuro completo). El botón "Conectar Mercado Pago" pasó de `#009ee3` (3.1:1 con blanco) a `#0072a8` (5.3:1).
- Menú: barra lateral en escritorio; en el celular, barra arriba con "Menú" / "Cerrar menú" que despliega los links (44 px), el tema, notificaciones y cerrar sesión. La agenda usa todo el ancho (antes la barra lateral fija dejaba ~140 px). Dentro de la agenda de un complejo el ítem activo es "Agenda".
- `/panel` entra directo a la agenda (antes a Complejos).
- Agenda: "← Anterior", "Siguiente →", "Hoy" (si no es hoy) y selector de fecha, todos de 44 px. Columnas con encabezado de 44 px y botón "+" de 44 px. Turnos confirmados en lima; pendientes en warning; textos de 11–14 px (antes 9–10 px).
- Acciones de un turno: tocar la tarjeta abre una hoja (abajo en el celular, centrada en escritorio; `role="dialog"`, Escape o tocar afuera la cierra) con botones de ancho completo y 44 px: WhatsApp, Marcar pagado, Marcar ausente, Cancelar turno (con el aviso de devolución), Bloquear teléfono, Cerrar. Mismos textos que antes (los E2E existentes no cambiaron).
- Bloqueo manual: campos y botón de 44 px.
- Ajustes del revisor (2026-11-24):
  - Celular (< 640 px): pestañas por cancha, una columna a la vez a todo el ancho; la elegida queda en localStorage (`turnazo-agenda-cancha:<venue>`, solo el id de la cancha). Escritorio: grilla completa.
  - Color por pago: confirmado con pago total o seña = lima; sin pagar = tarjeta neutra (surface + borde line) con etiqueta "Sin pagar $X" en warning. Pendiente de pago online (`hold`) sigue en warning.
  - Íconos de línea SVG inline (estilo lucide; `lucide-react` no está instalado y no se sumó) en lugar de emojis: WhatsApp, Marcar pagado, Marcar ausente, Cancelar, Bloquear, Cerrar, "+" de bloqueo y candado de los bloqueos.
  - "Cancelar turno" y "Bloquear teléfono" siempre piden confirmación ("Confirmar cancelación" / "Confirmar bloqueo" o "Volver"); antes solo pedía confirmar la cancelación con pago online. `audit.spec.ts` suma ese clic.
  - `agenda.spec.ts`: el chequeo genérico de "cancha" busca solo elementos visibles (las pestañas del celular están ocultas en escritorio).
  - "Ocupado" (decisión del revisor): sin fondo, borde punteado `line`, hora tachada en ink-muted; se distingue del libre en los dos modos. E2E en `rediseno.spec.ts`.
- `tests/e2e/panel-movil.spec.ts` (390 px): entrada a la agenda, menú cerrado/abierto, ítem activo, "Hoy" y selector de fecha, hoja de acciones con 44 px y dentro de la pantalla. Reserva propia "E2E Rediseño Panel" (sábado 9+ días) que se borra al final.
- Capturas 390 px claro/oscuro: agenda, menú abierto y acciones de un turno (reservas "Captura D2", borradas).

Rediseño D1 (pantallas públicas):
- Inicio, localidad, complejos, complejo, reservar, pago, mi turno y cancelación usan solo los colores por función: en oscuro cambia todo el contenido, no solo el encabezado. Turnos libres en tarjeta neutra (surface, borde line, hora en ink 800, precio en ink-muted, 44 px o más; ajuste del revisor: en lima quedaba "una pared amarilla"). El lima queda para el turno elegido, "Confirmado" y los botones principales; éxito con lima de fondo; errores en `danger`; pendiente en `warning`. "Cancelar turno" pasó a botón con contorno rojo (se lee en los dos modos).
- Días: los botones "Ayer"/"Manana" (que en realidad iban al día anterior/siguiente) pasan a ‹ › de 44 px con `aria-label` "Día anterior"/"Día siguiente".
- `/turnos/[token]` ya no muestra el estado interno en inglés (`hold`, `expired`…): "Esperando el pago", "Vencido", "Jugado". La fecha se ve "Martes, 8 de diciembre" (antes `capitalize` ponía "De Diciembre").
- `/pago` confirmado: tarjeta neutra con tilde en lima (antes el botón quedaba lima sobre lima en oscuro).
- Inicio: las localidades sin complejos dicen "Próximamente", en ink-muted sin opacidad (pasa AA) y no son tocables (`aria-disabled`).
- `tests/e2e/rediseno.spec.ts`: mide en el navegador el contraste real de esas tarjetas y de los turnos libres en los dos modos, que los turnos no sean lima y que midan 44 px o más.
- Capturas en celular (390 px, claro y oscuro) tomadas con una spec temporal contra el complejo de prueba; la reserva "Captura D1" se borró.
- Preview: comparte la base de producción; reservar ahí crea reservas reales.

Fase 7 S1 (seguridad) — CERRADO (2026-11-19):
- Con la 021 aplicada: Vitest 227/227 y Playwright 65/65; la base quedó igual que antes de correr (3 complejos, 3 usuarios, 14 reservas, 0 teléfonos bloqueados).
- Choque entre tests encontrado al cerrar: el cron de reintento de devoluciones (`/api/mp/refund-retry`) barre **todos** los pagos `refund_failed` de la base. `cancellation.test.ts` exigía `attempted: 1` y, corriendo en paralelo con `webhook.test.ts` (que deja un pago propio en `refund_failed`), el cron tomó los dos. Arreglo: el test comprueba solo su propio pago (llamadas al reembolso con su orden, estado de su fila, `failed: 0`), no los totales del cron.
- **Este choque es otro motivo para S7 (base de tests separada de producción):** hoy los tests corren contra la misma base que producción, así que un test puede tocar los pagos de otro test, y en el futuro los de clientes reales (el cron que dispara un test reintentaría devoluciones reales con el `refundMpOrder` simulado de ese test).
- `tests/integration/security-s1.test.ts` — 18 tests: cada ataque del informe S1 (C1, C2, A1, A2, M2) intentado con la anon key, con un dueño ajeno y con service_role; todos tienen que fallar. Requieren la 021. Fixture propio (dos dueños, dos complejos); `afterAll` borra por dueño, así también limpia lo que un ataque llegue a crear.
- La contraseña del dueño de prueba ya no está en el repo: `E2E_OWNER_PASSWORD` en `.env.local` (rotada el 2026-11-19; la vieja quedó en el historial de git y ya no sirve). Los E2E preparan y limpian datos con `SUPABASE_SERVICE_ROLE_KEY` (helpers `serviceHeaders()`): desde la 021 el dueño no escribe `bookings` / `notification_outbox` ni lee `audit_log`.
- El selector de fechas público no avanza más de 30 días (hoy + 29), coherente con `too_far_ahead`.
- `security-s1.test.ts`: la limpieza da varias vueltas (el cron de devoluciones de otro archivo puede grabar un pago de sus reservas en el medio y la FK frena el borrado) y falla en voz alta si no puede borrar los complejos. Pasó una vez que quedaron 4 complejos "S1 …" y rompieron los conteos de `public.spec.ts`; se borraron.

Archivos Vitest nuevos (Bloques 3 y 4):
- `tests/unit/mp-orders.test.ts` — 14 tests del cliente de Orders con `fetch` simulado: `createMpOrder` (cuerpo exacto con `payer.email` / `first_name` / `last_name` e `items[].description` / `category_id`, headers, sin `marketplace_fee`, errores), `getMpOrder` / `isMpOrderPaid` / `mpOrderPaymentId`, `refundMpOrder` (409 `order_already_refunded` = éxito), `cancelMpOrder`.
- `tests/unit/mp-signature.test.ts` — 11 tests de la firma `x-signature`: manifiesto (minúsculas, partes ausentes), HMAC, firma válida, otra clave, manipulada, header ausente/malformado, ts viejo/futuro, sin `x-request-id`.
- `tests/integration/payment-flow.test.ts` — 16 tests de `startPaymentAction` (incluye: sin email válido no se crea ni el hold ni la orden), `getPaymentStatusAction` y `cancelHoldAction` contra la base real con `getMpToken`, `createMpOrder`, `cancelMpOrder` y `redirect` simulados (fixture propio, se borra en `afterAll`).
- `tests/integration/cancellation.test.ts` — 17 tests (Bloque 5): `cancelBookingAction` sin pago (igual que siempre), con pago online (`full` dentro del plazo → devuelve, idempotente; reembolso que falla → cancela igual, `refund_failed`, y `/api/mp/refund-retry` lo completa; `none` → sin devolución; fuera del plazo → sin devolución; turno empezado → no; pagado a mano → nada que devolver), `get_booking_by_token` v2, `cancelBookingPanelAction` del dueño (devuelve todo aunque la política sea `none` y esté fuera del plazo; reembolso que falla → `refund_failed` y el cron lo completa; sin pago online → como siempre; otro dueño → no autorizado), y `updateCancellationPolicyAction` (guarda + audit, valida, rechaza otro dueño y anon). 5 marcados "migración 020". Para probar el cron no se puede "envejecer" la fila de `payments` (el trigger `trg_payments_updated_at` pisa `updated_at` en cada UPDATE): el test adelanta 3 min el reloj de `Date` con `vi.useFakeTimers({ toFake: ["Date"] })`.
- `tests/integration/webhook.test.ts` — 20 tests de `POST /api/mp/webhook` y `reconcilePaymentAction` contra la base real con `getMpToken`, `getMpOrder`, `refundMpOrder` y `triggerPushSend` simulados (fixture propio; borra `payments`, `webhook_events`, `audit_log`, bookings y venue en `afterAll`). 11 pasan sin la migración (firma inválida/ausente/vieja/manipulada → 401 y nada más; monto, moneda o `external_reference` distintos → `mismatch` sin tocar nada; orden no pagada; body que miente; orden desconocida; `type` ≠ order; sin token / MP caído → 500). **9 marcados "migración 019"** (orden pagada → confirmada + `payments` + outbox + push; pago total → `paid`; evento repetido; misma orden con otro evento → `already_confirmed`; pago tarde con horario libre → confirma; pago tarde con horario tomado → reembolso; reserva cancelada → reembolso; reembolso fallido → 500 y reintento; reconciliación desde `/pago`).

---

## Fase 5 — Push al dueño + PWA instalable ✓

Definida en SPEC §9 y §14.

**Completado:**
- `notification_outbox` table + RLS (service role reads/updates, owner delete via migration 016).
- `push_subscriptions` table + RLS.
- Service worker `/public/sw.js`, Web App Manifest `/public/manifest.json`.
- `PushSubscribeButton` component en panel nav (usa `navigator.permissions.query` para compatibilidad con Playwright).
- `PwaInstallGuide` — banner para iOS Safari no-standalone (dismissible vía localStorage).
- `ServiceWorkerRegistrar` — registra `/sw.js` al montar el panel layout.
- Route handler `/api/push/send` + `src/lib/push.ts`: lógica de reintentos, descarte de rows >24h u orphan booking_id.
- `markPaidAction` inserta en `notification_outbox` (tipo `payment_received`) y dispara send.
- `create_booking` RPC v4→v5 inserta `booking_created` en outbox; `cancel_booking` inserta `booking_cancelled`.
- Playwright: `workers: 1`, `storageState` global (login 1 sola vez vía `setup/auth.setup.ts`).
- Cleanup E2E: `deleteTestOutboxRows` en afterAll de todos los spec files.
- Stale/orphan row discard antes de enviar.

**Deuda para Fase 8:**
- `notif_outbox_owner_delete` policy (migration 016) existe **solo para limpieza de tests E2E**. En producción la limpieza de outbox debe hacerse con service role key (desde la propia route handler o un cron), no con el token del owner. Reemplazar antes de lanzar.
- **Límite de holds por IP.** Hoy `create_booking_hold` limita a 1 hold activo por teléfono y complejo, pero el teléfono lo escribe el jugador: alguien con teléfonos inventados puede bloquear todos los turnos de un complejo durante 10 minutos cada vez. Falta un límite por IP (y/o por sesión) en la acción de pago o en la base.

---

## Fase 5: Push + PWA — CERRADA (ver arriba)

---

## Fase 6 — Mercado Pago — CERRADA (2026-11-18)

Definida en SPEC §7 y §14. Ver plan detallado en `docs/FASE6-PLAN.md`.

**Estado:** Bloques 1 a 6 terminados; migraciones 018, 019 y 020 aplicadas y verificadas; Vault configurado; desplegado en Vercel.

**Cómo se probó (con plata real, 2026-11-18):** complejo `futmates` conectado por OAuth a una cuenta real de MP.
1. Seña de $100 pagada con dinero en cuenta (orden `ORD01M7R2S6NDBQ5NRBKAT6YHZ0FE`) → reserva confirmada por reconciliación, pago registrado en `payments`, aviso al dueño enviado.
2. El dueño canceló la reserva desde la agenda → devolución de $100 hecha en MP, pago en `refunded`, aviso enviado.

**Qué aprendimos:**
- **El `ts` de `x-signature` viene en segundos**, no en milisegundos (ejemplo oficial `ts=1704908010`). Leerlo como ms hacía que todos los avisos se rechazaran con `stale_timestamp`.
- **El sandbox con una app real + usuarios de prueba no cobra.** El checkout rechaza sin crear ningún pago ("No pudimos procesar tu pago"). Tampoco sirve pedir credenciales de prueba por OAuth con `test_token: true`: MP responde "Test credentials are not supported, use test users with production credentials". Se probó con un `MP_OAUTH_TEST_MODE` que mandaba ese parámetro; se sacó el 2026-11-18 porque no servía. La prueba que valió fue con plata real y montos chicos.
- **`payer.email` es obligatorio** en las órdenes de Checkout Pro según la referencia de Orders; por eso el formulario pide "Tu email" cuando el pago es online.
- **Loguear el resultado de la reconciliación** (sin tokens): sin esa línea no había forma de saber si el polling de `/pago` corrió.

**Pendientes para lanzar:**
- [ ] Nombre y dominio definitivos
- [ ] Separar la base de pruebas de la de producción
- [ ] Vercel Pro
- [ ] Cobro de la suscripción mensual a los dueños ($40.000, 2 meses gratis; al 3ro se cobra)
- [ ] Panel de superadmin para aprobar complejos
- [ ] Términos y condiciones y política de privacidad
- [ ] Seguridad: límite de reservas por IP, Sentry, protección de contraseñas filtradas

**App de Mercado Pago:** creada (Checkout Pro, API de Orders, ambiente de prueba/sandbox).

**Migración 017:** aplicada en Supabase. No modificar — cambios futuros van en 018+.

**Variables de entorno necesarias (Vercel + .env.local):**

| Variable | Descripción |
|---|---|
| `MP_CLIENT_ID` | ID de la app MP |
| `MP_CLIENT_SECRET` | Secret de la app MP |
| `MP_STATE_SECRET` | Secret para firmar HMAC del state OAuth |
| `MP_REDIRECT_URI` | URL de callback OAuth (`/api/mp/oauth/callback`) |
| `MP_WEBHOOK_SECRET` | Secret para verificar firma HMAC de webhooks |
| `MP_TOKEN_ENCRYPTION_KEY` | 32 bytes hex — clave AES-256-GCM |
| `PLATFORM_FEE_PERCENT` | Ya no se usa: el modelo es cuota mensual, 0 % por reserva (no se manda `marketplace_fee`) |
| `NEXT_PUBLIC_APP_URL` | Base de las URLs de vuelta de Mercado Pago (`/pago/[token]`). Obligatoria para pagar online |

**Bloques del plan:**
1. OAuth por dueño (AES-256-GCM, HMAC state, disconnect check, column REVOKE) — ✅ completado
2. UI configuración de cobro (ya en schema) — ✅ aprobado
3. Flujo de pago jugador (create_booking_hold, startPaymentAction, /pago/[token]) — ✅ aprobado (con 3 arreglos aplicados, ver abajo)
4. Webhook (firma, idempotencia, confirmación, reembolso si no se puede confirmar, outbox, reconciliación desde /pago) — ✅ aprobado (con 2 arreglos aplicados, ver abajo)
5. Cancelaciones con devolución (política de cancelación, cron de reintentos, cancelación del dueño con devolución total) — ✅ implementado, 020 aplicada
6. Prueba real (webhook configurado en el panel de MP, `payer.email`, `expiration_time`, una devolución real) — ✅ hecha con plata real el 2026-11-18: pago, confirmación, cancelación del dueño y devolución

**Bloque 1 — OAuth (completado 2026-11-14):**
- Callback route: `/api/mp/oauth/callback`
- `src/lib/mp/crypto.ts` — AES-256-GCM encrypt/decrypt con `MP_TOKEN_ENCRYPTION_KEY`
- `src/lib/mp/state.ts` — HMAC-SHA256 state con `MP_STATE_SECRET` (TTL 5 min)
- `src/lib/mp/token.ts` — `getMpToken(venueId)` con auto-refresh si expira en <1h
- `src/app/api/mp/oauth/connect/route.ts` — genera state, redirige a MP auth
- `src/app/api/mp/oauth/callback/route.ts` — verifica state, intercambia code, cifra tokens, upsert mp_accounts (service role)
- `src/app/actions/mp.ts` — `disconnectMpAction` (verifica no haya pagos activos, borra mp_accounts, revoca token best-effort)
- `src/components/panel/mp-connect-section.tsx` — UI conectar/desconectar en página de edición del complejo
- `src/lib/supabase/panel-queries.ts` — `getMpConnectionStatus(venueId)`
- Tipos regenerados desde Supabase (columnas `access_token_enc`, `refresh_token_enc`, `mp_email`, nuevos enums)

**Arreglos post-revisión del Bloque 1 (2026-11-14):**
- `disconnectMpAction`: bloquea solo si hay una reserva confirmada y pagada cuyo período todavía no terminó (antes: heurística de 30 días por `created_at`).
- `disconnectMpAction`: primero resetea el cobro en `venues` (con chequeo de error) y recién después borra `mp_accounts`.
- `getMpToken`: si falla el guardado del token refrescado, loguea y devuelve `null`.

**Bloque 2 — Configuración de cobro (2026-11-14, pendiente de revisión):**
- `src/app/actions/panel.ts` — `updatePaymentSettingsAction`: seña fija o porcentaje, pago total, pago en el lugar. Escribe `audit_log` (`action: update_payment_settings`).
- `src/components/panel/payment-settings-section.tsx` — sección "Cobro de reservas" en la página de edición del complejo.
- Reglas validadas en el servidor: seña y pago total exigen Mercado Pago conectado; seña obligatoria fuerza `allow_pay_at_venue = false`; porcentaje entre 1 y 100; seña fija mayor a 0; tiene que quedar al menos una forma de pago activa.
- Sin migración. Fuera de este bloque: política de cancelación (`cancel_limit_hours`, `refund_policy`).

**Migración 018 — reglas de cobro en la base (escrita 2026-11-15, NO aplicada):**
- `create_booking`: con `allow_pay_at_venue = false` devuelve `pay_at_venue_not_allowed` sin crear nada (check después de `deposit_required`, antes del INSERT). Todo lo demás igual que 017.
- Trigger `trg_venues_payment_rules` → `enforce_venue_payment_rules()` (SECURITY DEFINER, `search_path = ''`, sin EXECUTE para anon/authenticated). `BEFORE INSERT OR UPDATE OF deposit_required, deposit_type, deposit_value, allow_full_payment, allow_pay_at_venue`; además salta si ninguna de esas columnas cambió. Reglas: seña/pago total exigen fila en `mp_accounts` (`mp_not_connected`); seña obligatoria fuerza `allow_pay_at_venue = false`; `percent` entre 1 y 100 (`deposit_percent_out_of_range`); `fixed` > 0 (`deposit_fixed_not_positive`); seña sin tipo (`deposit_type_required`); al menos una forma de pago (`no_payment_method`). Errores con ERRCODE `check_violation`, MESSAGE = código, DETAIL en español.
- `DO` final que falla si algún complejo existente no cumple (los 2 actuales cumplen).
- Probada el 2026-11-15 en una sola sentencia `DO` que termina en `RAISE EXCEPTION` (rollback total): 14 casos OK, verificado después que no quedó nada escrito.
- Código ya adaptado: `booking.ts` mapea `pay_at_venue_not_allowed` → "Este complejo solo acepta reservas pagando online."; `reservar/page.tsx` muestra ese aviso en lugar del formulario cuando `allow_pay_at_venue = false`; `mp.test.ts` crea la cuenta MP antes de activar seña en el fixture.
- Al aplicarla deben pasar a verde los 5 tests marcados "migración 018". → Aplicada el 2026-11-15: los 5 pasaron sin tocarlos.

**Bloque 3 — Pago del jugador (2026-11-15, pendiente de revisión):**

Verificación previa en la documentación oficial de Mercado Pago (API de Orders, Checkout Pro con redirección):
- `POST https://api.mercadopago.com/v1/orders` con `type: "online"` y `processing_mode: "manual"` (únicos valores para Checkout Pro) devuelve `201` con `id` y `checkout_url`; el jugador se redirige a `checkout_url`. **Orders sí soporta la redirección.**
- El token del vendedor (OAuth) va en `Authorization: Bearer`. `X-Idempotency-Key` es obligatorio.
- `expiration_time` es una duración ISO 8601 desde la creación (ej. `PT10M`). La guía de migración a Orders documenta mínimo 30 s; se manda `PT10M` para que venza junto con el hold.
- `marketplace_fee` es opcional: no se manda (0 % por reserva).
- **No existe `notification_url` por orden en Orders.** El webhook se configura en el panel de la app de MP: Integraciones → Webhooks → URL `https://<dominio>/api/mp/webhook`, tema "Order (Mercado Pago)". Hay que hacerlo antes de probar el Bloque 4 en sandbox.
- `config.online.{success_url,failure_url,pending_url,auto_return}` para las URLs de vuelta; `config.payment_method.not_allowed_types: ["ticket"]` para excluir Rapipago/Pago Fácil (no acreditan en 10 minutos).
- `payer.email`: la referencia actual (`/reference/online-payments/checkout-pro/create-order/post`, leída el 2026-11-16) lo marca **"Required for all Checkout Pro orders"**. Sin él la orden se crea igual (201) pero el checkout rechaza el pago ("No pudimos procesar tu pago"): fue lo que pasó en el primer intento en sandbox. Desde el 2026-11-16 se pide el email en el formulario cuando el pago es online y se manda como `payer.email` (ver Bloque 6).

Código:
- `src/lib/mp/orders.ts` — `createMpOrder()`: arma y envía la orden; devuelve `{ ok, orderId, checkoutUrl }` o `{ ok: false, status, code, message }`. Sin dependencia del SDK.
- `src/lib/booking-messages.ts` — mensajes en español de todos los códigos de `create_booking` / `create_booking_hold` y de la acción de pago (`hold_limit_reached`, `slot_taken`, `mp_not_connected`, `full_payment_not_allowed`, `deposit_not_configured`, `mp_token_unavailable`, `mp_order_failed`). `booking.ts` ahora importa de acá.
- `src/lib/payment-status.ts` — `getPaymentStatus(token)`: estado real de la reserva por `cancel_token` (service role, solo en servidor, solo devuelve estado): `confirmada` / `pendiente` (+ `expiresAt`, `amount`) / `vencida` (hold vencido aunque el cron no lo haya marcado, o `expired`) / `cancelada` / `no_encontrada`.
- `src/app/actions/payment.ts` — `startPaymentAction`: valida con zod → `create_booking_hold` (anon; el monto es `amount_to_pay` de la base, el form no puede mandarlo) → `getMpToken(venue)` → `createMpOrder` con `external_reference = booking_id`, `X-Idempotency-Key = booking_id`, `expiration_time = PT10M`, URL de vuelta `${NEXT_PUBLIC_APP_URL}/pago/${cancel_token}` → guarda `mp_order_id` (solo si sigue en hold) → `redirect(checkout_url)`. Si falla el token, la orden o el guardado del `mp_order_id`: el hold pasa a `expired` (libera el horario) y se muestra el mensaje correspondiente. Idempotencia: el doble toque lo corta la base (`hold_limit_reached` / `slot_taken`) antes de llegar a MP; el botón se deshabilita mientras envía. `getPaymentStatusAction(token)` para el polling.
- `reservar/page.tsx` + `booking-form.tsx` — radios "Pagar la seña online" / "Pagar el total online" / "Pagar en el lugar" según `deposit_required` / `allow_full_payment` / `allow_pay_at_venue` (montos orientativos calculados en la página; el real lo calcula la base). "En el lugar" sigue usando `create_booking`; las otras, `startPaymentAction`. Botón "Ir a pagar con Mercado Pago" / "Confirmar reserva". Desaparecieron los avisos "disponible próximamente". `getVenueWithCourts` ahora trae `deposit_type` y `deposit_value`.
- `src/app/(public)/pago/[token]/` — pantalla de vuelta. Ignora los parámetros de MP en la URL; lee el estado de la base al cargar y, mientras está pendiente, reconcilia con MP cada 15 s (ver Bloque 4). Pendiente: "Estamos confirmando tu pago" + cuenta regresiva (mm:ss hasta `hold_expires_at`) + monto + botón "Cancelar y elegir otro horario". Confirmada: link a `/turnos/[token]`. Vencida: "Se venció el tiempo para pagar" (si pagó, se le devuelve: lo hace el webhook).
- Sin migración. No se escribe en `payments` (exige `mp_payment_id`, que recién existe cuando MP procesa el pago: lo inserta `confirm_order_payment`).

**Arreglos post-revisión del Bloque 3 (2026-11-15):**
1. `/pago/[token]` pendiente: botón "Cancelar y elegir otro horario" → `cancelHoldAction(token)`: pasa el hold a `expired` solo si sigue en `hold` y el `cancel_token` coincide, cancela la orden en MP best-effort (`POST /v1/orders/{id}/cancel`; si ya se pagó, el webhook la reembolsa) y redirige a `/{localidad}/{deporte}/{venue}/reservar?cancha=&inicio=&fin=&fecha=` del mismo horario. Así el jugador que se arrepiente en MP no queda 10 minutos bloqueado por `hold_limit_reached`. Token inexistente → `/`. Reserva que no está en hold → no toca nada, solo redirige.
2. `payment.ts`: ante una respuesta inválida de `create_booking_hold` ya no se loguea `res` completo (traía `cancel_token`); se loguea solo `booking_id` y qué campo faltó.
3. Deuda anotada en Fase 8: límite de holds por IP (ver arriba).

Pendiente:
- Probar en sandbox real: `payer.email`, `expiration_time: PT10M`, `not_allowed_types: ["ticket"]`. En `.env.local` no hay variables `MP_*`, así que localmente todo corre con mocks.
- La agenda del panel no muestra holds (fuera de este bloque).

**Bloque 4 — Confirmación del pago por webhook (2026-11-15, pendiente de revisión):**

Verificación previa en la documentación oficial de Mercado Pago (Orders, notificaciones):
- **Firma del webhook:** header `x-signature: ts=<ms>,v1=<hex>`, header `x-request-id`, query `data.id` y `type`. Manifiesto `id:[data.id];request-id:[x-request-id];ts:[ts];` (data.id en minúsculas si es alfanumérico; las partes ausentes se omiten), HMAC-SHA256 con la clave secreta de la app (`MP_WEBHOOK_SECRET`) en hex, comparado con `v1`. MP recomienda tolerancia sobre `ts`. Hay que responder 200/201 en < 22 s; si no, reintenta cada 15 min.
- **Estado de la orden (`GET /v1/orders/{id}`):** pagada y acreditada = `status: "processed"` + `status_detail: "accredited"`. Otros: `created`, `processing`/`in_process`, `action_required`, `failed/*`, `canceled`, `refunded`, `processed/partially_refunded`. Trae `external_reference`, `total_amount`, `total_paid_amount`, `currency`, `transactions.payments[] { id, amount, paid_amount, status, status_detail }`.
- **Reembolso:** `POST /v1/orders/{id}/refund` con `X-Idempotency-Key`, body vacío = total; 201 `refunded`; 409 `order_already_refunded` / `idempotency_key_already_used` (se tratan como éxito) / `cannot_refund_order`.
- **Cancelar orden:** `POST /v1/orders/{id}/cancel` (solo `created` / `action_required`); 409 `order_already_canceled` / `cannot_cancel_order`.
- **El webhook se configura en el panel de la app de MP** (Integraciones → Webhooks → URL `https://<dominio>/api/mp/webhook`, tema "Order (Mercado Pago)"); la clave secreta que muestra ahí es `MP_WEBHOOK_SECRET`. Sin esto no llega ninguna notificación.

Migración 019 (`confirm_order_payment`, **NO aplicada**):
- En una sola transacción, con `SELECT ... FOR UPDATE` sobre la reserva: ya confirmada con ese pago → `{ ok, already_processed: true }`; `hold` o `expired` → `confirmed`, `payment_status` `paid` si `deposit_amount >= price_total` o `deposit_paid` si no, `amount_paid`, fila en `payments` (`approved`, `platform_fee` 0, `type` deposit/full), fila en `notification_outbox` `payment_received` (`online: true`); `exclusion_violation` → `slot_taken` sin tocar nada; `cancelled` → `booking_cancelled`; confirmada con otro pago → `already_paid`; pago ya en `payments` → `payment_already_recorded`; `order_mismatch`; `amount_mismatch`. EXECUTE solo `service_role`.
- Probada el 2026-11-15 en una sola sentencia `DO` que la crea, recorre 11 escenarios (los de arriba + permisos anon/authenticated/service_role) y termina en `RAISE EXCEPTION 'ROLLBACK_OK 1:ok … 11:ok'`. Verificado después que la función no existe en la base.
- `types.ts`: `confirm_order_payment` agregado a mano en `Functions` (regenerar tipos después de aplicar).

Código:
- `src/lib/mp/webhook-signature.ts` — `verifyMpSignature({ xSignature, xRequestId, dataId, secret })`: parsea `ts`/`v1`, arma el manifiesto, HMAC-SHA256, `timingSafeEqual` (comparación en tiempo constante), rechaza `|now − ts| > 5 min`. Devuelve `missing_header` / `malformed_header` / `stale_timestamp` / `bad_signature`.
- `src/lib/mp/orders.ts` — además de `createMpOrder`: `getMpOrder`, `isMpOrderPaid`, `mpOrderPaymentId`, `refundMpOrder`, `cancelMpOrder`. Un helper HTTP común que nunca loguea el token ni el body.
- `src/lib/mp/process-order.ts` — `processMpOrder(orderId, 'webhook' | 'reconcile')`, núcleo compartido: busca la reserva por `mp_order_id` → token del dueño de ESE complejo → `GET /v1/orders/{id}` (no se confía en el body del webhook) → si no está `processed/accredited` → `not_paid` → verifica `currency = ARS`, `external_reference = booking_id`, `total_paid_amount = deposit_amount` (si no: `mismatch`, no toca nada, queda logueado para revisar a mano) → `confirm_order_payment` (con la orden sin `client_token` ni `payer` como `raw`) → `confirmed` / `already_confirmed` (+ `triggerPushSend`). Si devuelve `slot_taken` / `booking_cancelled` / `already_paid`: `refundMpOrder` con `X-Idempotency-Key = refund-<payment_id>`, fila en `payments` con status `refunded` (o `refund_failed`) y `raw.reason`, fila en `audit_log` (`entity: payment`, `action: refund` / `refund_failed`, `profile_id` null). Solo loguea ids y códigos.
- `src/app/api/mp/webhook/route.ts` — `POST`: sin `MP_WEBHOOK_SECRET` → 500; firma inválida → **401 y nada más** (no lee la base ni registra el evento); `type ≠ order` → 200 ignorado; idempotencia con `webhook_events (provider 'mercadopago', event_id = body.id ?? x-request-id)`: evento ya `processed`/`refunded` → 200 `duplicate`; si no, lo inserta como `received` (payload mínimo: type, action, order_id, request_id) → `processMpOrder` → actualiza el evento (`processed` / `refunded` / `mismatch` / `ignored` / `failed`) → 200, o **500 si falló de nuestro lado o el reembolso** (para que MP reintente). `runtime = 'nodejs'`.
- `src/app/actions/payment.ts` — `reconcilePaymentAction(token)`: si la reserva del token sigue en `hold` con `mp_order_id`, llama a `processMpOrder(..., 'reconcile')` y devuelve el estado real. `/pago` la usa cada 15 s (no cada 3) mientras está pendiente; al llegar la cuenta regresiva a 00:00 consulta el estado una vez más sin esperar el tick.
- `src/lib/push.ts` — `payment_received` con `online: true` dice "X pagó $N por Mercado Pago" (el caso manual sigue igual).

**Bloque 4 — revisión (2026-11-15): aprobado con 2 arreglos, aplicados:**
1. **Devolución fallida que nunca se reintentaba.** Antes, si el reembolso fallaba quedaba `payments.status = 'refund_failed'` y el siguiente aviso de MP terminaba en `payment_already_recorded` → 200 → MP dejaba de reintentar. Ahora `process-order.ts`, al recibir `payment_already_recorded` con `recorded_status` `refund_failed` o `refund_pending`, vuelve a llamar a `refundMpOrder` con la **misma** clave de idempotencia `refund-<mp_payment_id>`; si sale → `refunded` (200), si vuelve a fallar → `refund_failed` (500, MP reintenta). Además hay un cron (ver Bloque 5) que cada 30 min reintenta los pagos en `refund_failed` / `refund_pending`. La lógica de reembolso quedó en un solo lugar: `src/lib/mp/refunds.ts` (`refundPayment`, `retryPendingRefunds`).
2. **Pago que no coincide (`mismatch`) quedaba olvidado.** Ahora `recordMismatch` inserta en `audit_log` (`entity: payment`, `action: payment_mismatch`, `new_data` con ids, montos y detalle, sin datos del pagador) y una fila `payment_mismatch` en `notification_outbox` → push al dueño: "Recibiste un pago que no coincide con la reserva de <nombre> del <fecha>. Revisalo y devolvelo desde Mercado Pago si corresponde." Sin duplicados: antes de insertar busca un `payment_mismatch` previo para la misma (reserva, orden).

Pendiente:
- Configurar la URL del webhook y copiar la clave secreta al entorno; probar un pago real en sandbox (incluye `payer.email`, `PT10M`, `not_allowed_types`).

---

**Bloque 6 — primer intento en sandbox (2026-11-16):**

Resultado de la prueba: la conexión OAuth funcionó (complejo `futmates`, venue `2d2bbf26-5d46-4f54-97de-3cdd8595ff3e`, vendedor de prueba, token vigente hasta 2027-05), las órdenes se crearon bien (`ORDTST01M7K5KEQECXTY8015WV118HS4` y `ORDTST01M7K5YBP2E1845QD73NHTRM58`, seña $1.000 de $10.000), pero el checkout de MP rechazó el pago con "No pudimos procesar tu pago", incluso con el comprador de prueba pagando con saldo en cuenta. En la base los dos holds quedaron `expired` sin fila en `payments` (nunca hubo pago), y a Vercel no llegó ningún webhook.

Diagnóstico pendiente del lado de MP: hay un script local (no versionado, en el scratchpad de la sesión: `mp-diag.ts`) que con `.env.local` lee el token del vendedor con `getMpToken`, hace `GET /v1/orders/{id}` de las dos órdenes e imprime solo `status`, `status_detail`, `total_amount` y, por pago, `status` / `status_detail` / `payment_method`. No se pudo correr porque `.env.local` no tiene `MP_TOKEN_ENCRYPTION_KEY` (el token está cifrado con la clave de Vercel). Hay que copiar esa variable a `.env.local` y correr `npx tsx --tsconfig tsconfig.json <ruta del script>`.

Causa más probable, según la referencia oficial de Orders / Checkout Pro leída el 2026-11-16: `payer.email` es **"Required for all Checkout Pro orders"**, y no se mandaba (el jugador no se registra y no se le pedía email). Cambios:
- `booking-form.tsx`: campo "Tu email" (`customer_email`, `type=email`, obligatorio) que aparece solo cuando la forma de pago es online ("Mercado Pago te manda ahí el comprobante del pago."). Con "Pagar en el lugar" no se pide nada nuevo.
- `payment.ts`: valida el email con zod (`z.email`, normalizado en minúsculas); sin email válido devuelve `fieldErrors.customer_email` antes de crear el hold.
- `orders.ts`: la orden lleva `payer: { email, first_name, last_name }` (nombre partido en la primera palabra / el resto) e `items[0]` con `description: "Reserva de cancha en Turnazo"` y `category_id: "services"` (opcionales, los usa el antifraude de MP).
- El email **no se guarda en la base** (no hay columna; harían falta una migración 021 `customer_email` en `bookings` y pedirla también al reservar sin pago, si se quiere). Solo viaja del formulario a la orden de MP.
- Para la prueba en sandbox, en "Tu email" conviene poner el email del **comprador de prueba** (`@testuser.com`).

Tres errores chicos de la misma prueba, arreglados:
- a. `/api/mp/oauth/callback`: el intercambio del `code` y el cifrado + guardado están en `try/catch`; cualquier excepción (fetch caído, respuesta incompleta, `MP_TOKEN_ENCRYPTION_KEY` ausente o malformada, falta de service key) redirige con `mp_error=exchange_failed` / `mp_error=save_failed` en lugar de un 500 crudo. Nunca se loguean los tokens.
- b. "Cobro de reservas": después de guardar, el formulario mostraba la seña destildada, "Porcentaje" y el monto vacío aunque lo guardado estuviera bien. Causa: React 19 hace `form.reset()` al terminar una acción pasada por `action=`, y los inputs controlados quedan en el DOM con sus valores por defecto. El form ahora se envía desde `onSubmit` con `startTransition(() => formAction(formData))`, sin reset. Reproducido primero con dos asserts nuevos en `payment-settings.spec.ts` (fallaban) y verificado después (pasan).
- c. `/registro`: el mensaje ya no dice "(Desarrollo: desactivá email confirmation en Supabase Auth settings.)"; queda "Revisá tu email para confirmar la cuenta."

**Bloque 6 — diagnóstico del sandbox (2026-11-17/18):**

Con las `MP_*` ya en `.env.local` corrió el diagnóstico sobre las tres órdenes de `futmates` (`ORDTST01M7MYEKMFA0ECMH8QZJFPW0H7` del 17/11, ya con `payer.email`, y las dos del 16/11): las tres `canceled` / `expired`, $1.000 ARS, **sin ningún pago**. El checkout rechazó antes de crear un intento de pago. El cuerpo de la orden está completo; `payer.email` no era la causa. El vendedor era usuario de prueba, pero la aplicación que creó la orden (`MP_CLIENT_ID`) es de la cuenta real.

Se intentó pedir credenciales de prueba por OAuth (`test_token: true`, detrás de una variable `MP_OAUTH_TEST_MODE`). MP lo rechazó: "Test credentials are not supported, use test users with production credentials". El código se sacó el 2026-11-18 (sin código muerto) y la prueba se hizo con plata real.

**Bloque 6 — primer pago real (2026-11-18):**

Pago real aprobado en MP: orden `ORD01M7R2S6NDBQ5NRBKAT6YHZ0FE`, $100 con dinero en cuenta, operación 190377045688, vendedor real `1056941618` conectado a `futmates`. La reserva `a160a375-…` no se confirmó y quedó `expired` a las 19:50 UTC. Diagnóstico con `mp-diag`: orden `processed` / `accredited`, `total_paid_amount` 100.00, un pago `processed` / `accredited` con `account_money`. `isMpOrderPaid` y las verificaciones de `processMpOrder` (moneda, monto, `external_reference`, id de pago) dan bien contra esa orden.

1. **Webhook:** los seis avisos de MP fueron rechazados con `stale_timestamp`. El `ts` de `x-signature` viene en **segundos** (ejemplo oficial `ts=1704908010`; los avisos reales también), y se comparaba como milisegundos. Ahora `ts < 1e12` se toma como segundos; la tolerancia sigue en 5 minutos y el manifiesto usa el `ts` tal como llega. Tests con el `ts` real en segundos; el test de integración del webhook firma en segundos por defecto.
2. **Reconciliación desde `/pago`:** el polling llama a `reconcilePaymentAction` cada 15 s y eso llama a `processMpOrder`; con la forma exacta de la orden real confirma (test nuevo). En los logs de Vercel no hay ninguna línea de reconciliación entre 19:40 y 19:51, pero tampoco podía haberla: no se logueaba nada cuando salía bien o daba "no pagada". No hay pruebas de que haya corrido después de las 19:40:37 con la reserva en `hold`. Cambios:
   - `reconcilePaymentAction` loguea `[pago] reconcile <booking> <orden> <outcome>` (sin tokens) en cada llamada.
   - También reconcilia con la reserva `expired`: `confirm_order_payment` (019) la confirma si el horario sigue libre, o devuelve la plata si no.
   - Al llegar la cuenta regresiva a cero, la pantalla llama a `reconcilePaymentAction` en lugar de solo leer la base.
3. Después del deploy se corre una vez `processMpOrder("ORD01M7R2S6NDBQ5NRBKAT6YHZ0FE", "reconcile")` para confirmar esa reserva por el camino normal.

---

**Bloque 5 — Cancelación del jugador con devolución (2026-11-15, pendiente de revisión):**

Reglas (se deciden en la base, `cancel_booking_by_token` v3, migración 020):
- Sin pago online (nada en `payments` con status `approved`, o `amount_paid = 0`; incluye "pagado" marcado a mano por el dueño): igual que siempre → solo hasta `cancel_limit_hours` antes, si no `too_late`.
- Con pago online: se puede cancelar hasta que empiece el turno (después `too_late`). Devolución solo si `now <= inicio − cancel_limit_hours` **y** `refund_policy = 'full'`; si no, cancela sin devolver.
- Si corresponde devolver, la función marca el pago `refund_pending` (`raw.reason = 'player_cancelled'`) en la misma transacción y devuelve `{ refund_due, refund_amount, mp_order_id, mp_payment_id, payment_type }`. Así, si el servidor se cae entre la cancelación y el reembolso, el cron lo completa igual.
- La fila `booking_cancelled` del outbox suma `amount_paid`, `refund_due`, `refund_amount` → el push al dueño dice "canceló su turno. Se le devuelven $N por Mercado Pago." / "canceló su turno sin devolución (había pagado $N)." / "canceló su turno".
- `get_booking_by_token` v2 suma `refund_policy`, `refund_available` (hay pago `approved` y `amount_paid > 0`) y `refund_status` (status del último pago).

Migración 020 (`020_cancellation_refunds.sql`, **NO aplicada**): las dos funciones de arriba + `refund_retry_cron()` (SECURITY DEFINER, lee `refund_retry_url` y `push_secret` de Vault, `net.http_post` con header `x-push-secret`) + `cron.schedule('turnazo-refund-retry', '*/30 * * * *')`. Probada el 2026-11-15 en una sola sentencia `DO` con rollback total: crea las funciones, inserta 8 reservas sobre el complejo de prueba (sin pago lejana / cercana, pagada con `full`, pagada con `none`, pagada fuera del plazo, pagada ya empezada, pagada a mano lejana / cercana), recorre 10 escenarios y termina en `RAISE EXCEPTION 'ROLLBACK_OK 1:ok … 10:ok'`. Verificado después: la política del complejo quedó `2/none`, 0 filas de prueba, `refund_retry_cron` no existe, `get_booking_by_token` sigue en v1 y `cron.job` sigue con solo `expire-holds` y `turnazo-push-send`. La parte del cron (Vault + pg_net) no se puede probar con rollback sin tocar `cron.job`; sigue el mismo patrón que `push_send_cron()` (migración 015).

Código:
- `src/lib/mp/refunds.ts` — `refundPayment(admin, { bookingId, venueId, orderId, paymentId, amount, paymentType, reason, source, markBookingRefunded })`: token del dueño → `refundMpOrder` con `X-Idempotency-Key = refund-<mp_payment_id>` → upsert en `payments` (`refunded` / `refund_failed`, `raw.refund_attempts`, `raw.refund_source`) → si salió y `markBookingRefunded`, `bookings.payment_status = 'refunded'` → `audit_log` (`refund` / `refund_failed`, `profile_id` null). `retryPendingRefunds(admin)`: toma hasta 20 pagos en `refund_failed` / `refund_pending` con `updated_at` de hace más de 2 min y los reintenta.
- `src/app/api/mp/refund-retry/route.ts` — `POST` protegido con `x-push-secret = PUSH_SEND_SECRET` (mismo secreto que el push); 401 si no coincide; devuelve `{ attempted, refunded, failed }`. Lo llama el cron `turnazo-refund-retry`.
- `src/app/actions/booking.ts` — `cancelBookingAction`: tras el RPC, si `refund_due`, llama a `refundPayment(..., reason 'player_cancelled', markBookingRefunded)`; devuelve `{ success, refund: 'refunded' | 'pending' | 'none', refundAmount }`. Si el reembolso falla, la reserva queda cancelada igual y el pago en `refund_failed` para el cron.
- `src/app/(public)/turnos/[token]/cancel-form.tsx` — antes de confirmar: con devolución → aviso verde "Si cancelás ahora, te devolvemos $X a tu medio de pago de Mercado Pago." y botón "Cancelar turno y pedir devolución"; sin devolución (política `none` o fuera del plazo) → aviso ámbar "Si cancelás ahora, NO se te devuelve lo que pagaste ($X)." con el motivo, checkbox obligatorio "Entiendo que no hay devolución." y botón "Cancelar turno sin devolución"; sin pago online → igual que antes. Turno pagado ya empezado → "No es posible cancelar: el turno ya empezó."
- `src/app/(public)/turnos/[token]/page.tsx` — muestra "Seña pagada / Pagado / Devuelto" y, en reservas canceladas, "Te devolvimos $X por Mercado Pago." / "La devolución de $X está en proceso." / "Lo que pagaste no se devolvió automáticamente. Consultá con el complejo."
- Panel: `src/components/panel/cancellation-policy-section.tsx` ("Cancelaciones": plazo en horas 0–168 + radio Devolución total / Sin devolución) y `updateCancellationPolicyAction` en `panel.ts` (auth, dueño del complejo, `audit_log` `update_cancellation_policy`). Va en `/panel/complejos/[id]` entre "Cobro" y los datos del complejo.
- `src/lib/push.ts` — textos nuevos de `booking_cancelled` y `payment_mismatch`.

En local no hay token de MP real (`MP_TOKEN_ENCRYPTION_KEY` ausente), así que toda devolución termina en `refund_failed` y la UI muestra "en proceso": es determinista y es lo que verifican los E2E.

**Bloque 5 — revisión (2026-11-16): 020 aplicada; caso extra, la cancelación del dueño:**
- Cuando el dueño cancela desde la agenda una reserva con pago online acreditado, se le devuelve **todo** al jugador, sin importar `cancel_limit_hours` ni `refund_policy` (cancela el complejo). `cancelBookingPanelAction` en `panel.ts`: busca el último pago `approved`, cancela solo si la reserva sigue `confirmed` (dos clicks no disparan dos devoluciones), marca el pago `refund_pending` (`raw.reason = 'owner_cancelled'`) y llama a la misma `refundPayment` idempotente con `markBookingRefunded`. Si falla, la reserva queda cancelada y el pago en `refund_failed` para el cron (`CANCEL_REFUND_REASONS` en `refunds.ts` cubre `player_cancelled` y `owner_cancelled`). `audit_log` `cancel` lleva `new_data { refund: refunded | pending | none, refund_amount }`; el outbox `booking_cancelled` lleva `cancelled_by: 'owner'` y el push dice "Cancelaste el turno de X. Se le devuelven $N por Mercado Pago." (+ "La devolución está en proceso." si falló).
- Agenda (`agenda-grid.tsx`): `AgendaBooking.online_paid` (suma de `payments` `approved`, el dueño los lee por RLS `payments_owner_read`). Si es > 0, "Cancelar turno" abre un aviso "Se le devolverán $X al jugador por Mercado Pago." con "Confirmar cancelación" / "Volver"; si no, cancela directo como siempre.
- Sin migración nueva.

Pendiente para los bloques siguientes:
- Probar en sandbox una devolución real (`POST /v1/orders/{id}/refund`) y el cron con un pago en `refund_failed`.
- Fase 8: límite de reintentos del cron (hoy reintenta para siempre cada 30 min); vista en el panel de los `payment_mismatch` y de los pagos `refund_failed`.

---

## Deploy en Vercel (pre-Fase 6)

### Región
- Supabase project: `sa-east-1` (São Paulo) — detectado por CF-RAY `-EZE`.
- Vercel functions: configurar región `gru1` (São Paulo) en `vercel.json` para minimizar latencia DB.

### Variables de entorno en Vercel

| Variable | Entornos |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production + Preview |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production + Preview |
| `SUPABASE_SERVICE_ROLE_KEY` | Production (server only) |
| `NEXT_PUBLIC_APP_URL` | Production (URL final del deploy) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Production + Preview |
| `VAPID_PUBLIC_KEY` | Production (server only) |
| `VAPID_PRIVATE_KEY` | Production (server only) |
| `VAPID_SUBJECT` | Production (server only) |
| `PUSH_SEND_SECRET` | Production (debe coincidir con Vault `push_secret`; también protege `/api/mp/refund-retry`) |
| `PLATFORM_FEE_PERCENT` | Production |
| `MP_CLIENT_ID` | Production — cargada el 2026-11-16 |
| `MP_CLIENT_SECRET` | Production — cargada |
| `MP_REDIRECT_URI` | Production = `https://turnazo-chi.vercel.app/api/mp/oauth/callback` — cargada |
| `MP_STATE_SECRET` | Production — cargada |
| `MP_TOKEN_ENCRYPTION_KEY` | Production (32 bytes hex) — cargada; con ella se conectó `futmates` en sandbox |
| `MP_WEBHOOK_SECRET` | Production — cargada |

Las seis `MP_*` están en Production desde el 2026-11-16 (verificado por la lista de variables de Vercel; los valores no se leen). En `.env.local` siguen sin estar: localmente todo corre con mocks, y para correr el script de diagnóstico de órdenes hay que copiar `MP_TOKEN_ENCRYPTION_KEY` (la misma de Vercel) a `.env.local`. `.env.example` quedó alineado con los nombres que lee el código.

### Supabase Auth — URL Configuration
Agregar (no reemplazar) en Dashboard → Authentication → URL Configuration:
- Site URL: `https://<dominio-final>`
- Redirect URLs: `https://<dominio-final>/**`

### Vault — cron push (después del primer deploy)
```sql
SELECT vault.create_secret('https://<dominio-final>/api/push/send', 'push_send_url');
SELECT vault.create_secret('<mismo-valor-que-PUSH_SEND_SECRET>', 'push_secret');
```

### ⛔ Bloqueantes antes del primer dueño real

1. **Base compartida con tests** — el proyecto Supabase actual tiene datos de prueba
   (complejo, canchas, usuario `dueno@turnazo.test`, reservas de E2E). No es apta para
   producción real. Antes de onboardear el primer dueño: crear un segundo proyecto
   Supabase limpio para tests y dejar el actual solo para producción (sin seed ni fixtures).

2. **No correr E2E contra la URL publicada** — los tests crean y cancelan bookings reales,
   borran outbox rows y bloquean teléfonos. Solo correr `pnpm test:e2e` contra
   `localhost:3001`.

## Pendiente S5: create_booking que reemplaza el hold (p_replace_hold_token)

Aprobada la idea, pero no ahora: va en S5, en una migración aparte (no en la 023).

Hoy "Pagar en el lugar" después de un error de Mercado Pago hace dos pasos: la acción de pago libera el hold (`status = 'expired'`) y después el formulario llama a `create_booking`. La restricción `no_overlap` (holds + confirmadas) impide dos reservas activas, pero entre los dos pasos el turno queda libre unos segundos y otro jugador podría tomarlo (el jugador lo ve: "Este turno ya fue reservado" + "Ver otros horarios").

Para que sea atómico cambiaría `create_booking` (migración nueva, misma firma más un parámetro opcional):

- `p_replace_hold_token text DEFAULT NULL`.
- Si viene, en la misma transacción y antes del INSERT: `UPDATE bookings SET status = 'expired' WHERE cancel_token = p_replace_hold_token AND status = 'hold' AND court_id = p_court_id AND period = tstzrange(p_start, p_end, '[)') AND customer_phone = v_val.norm_phone`. Solo libera un hold del mismo jugador, la misma cancha y el mismo horario; si no coincide, no toca nada.
- El resto igual. Si el INSERT falla, la transacción se revierte y el hold sigue a su nombre (no pierde el turno).
- La acción de pago tendría que dejar de liberar el hold en los errores de MP y devolver su `cancel_token` (solo al cliente que lo creó) para pasarlo a `create_booking`; la orden de MP, si llegó a crearse, se cancela como en `cancelHoldAction`.
- Grants: los mismos (solo service_role).

## Permisos por empleado (rama `permisos-empleados`, 2026-12-03) — sin integrar, 041 aplicada el 09/12

**Migración `041_permisos_empleados.sql` aplicada el 09/12/2026.**
- `venue_members.permissions` y `venue_invites.permissions` (`text[]`, por defecto `{agenda}`), con CHECK contra la lista: agenda, fijos, canchas, stock, caja, torneos, clases, ranking, historias. Los encargados y las invitaciones pendientes que ya existen pasan a `{agenda,fijos,stock,caja,torneos,clases,ranking}` (lo que tenían; canchas e historias eran solo del dueño).
- `has_venue_perm(venue, perms[])`: dueño siempre; empleado si tiene alguno. Reemplaza a `is_venue_member` en las RLS de bookings, payments, blocked_phones, recurring_bookings, products, stock_movements, sales, sale_items, tournaments, tournament_teams, classes, ranking_players, y en 27 RPC del panel (se reescriben tomando su definición actual). Canchas: nuevas policies de escritura en courts, court_hours y court_prices con `canchas`.
- Solo del dueño, nunca habilitable: suscripción, Mercado Pago, Mi complejo, equipo.
- `panel_invite_member(venue, mail, permisos)`, `panel_set_member_permissions`, `panel_set_invite_permissions` (con auditoría), `panel_team` devuelve los permisos y `accept_my_invites` los copia.
- Probada en PGlite (Postgres en memoria con roles de Supabase): sin caja → 0 filas en sales, sin stock no vende, sin canchas no escribe precios, encargado viejo conserva todo, lo del dueño se rechaza, anon sigue leyendo lo público.

**App:** menú (barra y "Más") según permisos; aviso "No tenés habilitada esta sección" con links a lo habilitado si entra por link; chequeo en cada acción (`requireVenuePerm`) y en el Excel de la caja (403). Equipo: casillas al invitar (arranca solo con agenda) y "Cambiar" en cada empleado e invitación. Desde la revisión del 14/12, una lectura fallida de permisos no concede acceso al empleado.

**Tests:** `tests/unit/panel-perms.test.ts`, nav en `money-xlsx-nav.test.ts`, `tests/integration/permisos-empleados.test.ts` (empleado sin caja lee `sales` por la API REST → `[]`; se saltea sin la 041) y `tests/e2e/permisos-empleados.spec.ts` (partes con 041 se saltean). Capturas en `diseno/capturas-permisos/` (375 y 320 px).

## Complejos de prueba ocultos (rama `ocultar-complejos-prueba`, 2026-12-02) — MERGEADA (040 aplicada)

**Migración `040_venues_is_test.sql` — APLICADA por el revisor (2026-12-02).** `venues.is_test boolean not null default false`, `true` para el complejo de los E2E (`b2c3d4e5-…0001`) y "Complejo Test Concurrencia" (`ec296ff4-…`). `GRANT SELECT (is_test)` a anon y authenticated. No toca RLS: la página directa y las reservas tienen que seguir andando.

- `src/lib/supabase/test-venues.ts`: lista de ids de prueba en la caché pública (60 s, `PUBLIC_TAG`); `withoutTestVenues()` filtra adentro de la caché de cada consulta. Sin la 040 devuelve [] y todo sigue como antes.
- Fuera de: conteos del inicio, buscador, lista + mapa + "Lo antes posible" (`getVenuesForList`), franja y aviso de torneos, `/torneos` y la página pública de sus torneos.
- Siguen igual: página del complejo (también la pre-armada), link del club, `/c/…`, `/reservar`, pago, Mi turno y panel. Página del complejo, club y `/reservar` con `noindex`.
- No hay sitemap en el repo (nada que excluir).
- `SHOW_TEST_VENUES=1` (reemplaza a `SHOW_TEST_VENUE_TOURNAMENTS`): solo en el servidor de Playwright, para que los E2E sigan viendo el complejo de prueba en el inicio y la lista. No existe en Vercel.
- Tests: `tests/unit/test-venues.test.ts`, `tests/integration/test-venues.test.ts` y `tests/e2e/complejos-prueba.spec.ts`. Con la 040 aplicada: integración 3/3 y complejos-prueba 3/3 (más el setup). Vitest 604 ✓ + 3 que se salteaban sin la 040; E2E en 15 tandas de 3 archivos con `--workers=1`: 288 ✓, 0 fallas, 4 salteados (2 del noindex, repetidos después en verde con la 040; "sin la 032"; `PROD_CHECK`).

---

## Mejoras de diciembre (rama `mejoras-dic`, 2026-12-01) — SIN MERGEAR (espera aprobación)

Migraciones escritas y **sin aplicar** (las aplica el revisor; el código que las usa va después):
- `036_cuentas_jugador.sql`: rol `player` (el alta con `tipo=jugador` nace jugador; el resto sigue `owner`), solo los dueños dan de alta complejos, `become_owner()`, `bookings.player_id`, `link_my_booking()` (prueba con el cancel_token) y `my_bookings()`. "Mis turnos" NO busca por teléfono (no está verificado).
- `037_turnos_fijos.sql`: completa `recurring_bookings` (001, sin uso) con complejo, duración y desde/hasta; genera turnos reales 12 semanas adelante como las clases (`panel_create_recurring`, `panel_end_recurring`, `panel_recurring_topup`); `recurring_id` legible para la marca "Fijo".
- `038_torneos_deportes.sql`: `tournaments.sport` (futbol/padel/tenis, los de hoy quedan pádel), rama `mixto`, categoría opcional (no en fútbol), `team_size` 5/7/11 en fútbol, `panel_save_tournament_v2` (el de la 033 queda igual).

Hecho en código (sin base):
1. Superadmin: barra propia (Complejos · Suscripciones · Ver la web · Salir; "Mi panel" si tiene complejos), `/admin/suscripciones`; sin complejos, `/panel/*` lo manda a `/admin`. Causa: no era de permisos; el admin no tiene complejos y veía la barra del dueño (todos los botones iban a "No tenés complejos / Crear el primero").
2. "Entrar" / ícono de cuenta en la barra pública (sesión leída en el navegador), `/login` ↔ `/registro`, `/registro` elige "Quiero reservar" (muestra "Muy pronto" hasta la 036) o "Tengo un complejo" (`?tipo=complejo`, el alta de siempre).
3. Velocidad: datos públicos con caché de 60 s (cliente anon sin cookies, `src/lib/supabase/public-db.ts`, solo en producción; `updateTag` al guardar en el panel); disponibilidad siempre fresca; el proxy no consulta Auth en la web pública; panel con un solo `getUser` por pedido, complejos del usuario en paralelo, layout en paralelo; torneos del inicio en paralelo; `loading.tsx` en cada sección del panel y /admin (en la web pública no: sin JavaScript la página quedaría en el esqueleto y los 404 saldrían con 200).
4. Tarjeta del inicio azul pádel (`--court-bg` #2E6DB4 / #2A5F9E, `--court-title` blanco, líneas al 60%); alternativas ladrillo y arena comentadas.
6. Clases: ícono del deporte de la cancha en la agenda y en la lista; la cancha se elige de cualquier deporte.
7. Stock: aclaración debajo del título.

Tests: `tests/e2e/mejoras-dic.spec.ts` (tanda 14).

---

## Inicio compacto (rama `inicio-compacto`, 2026-12-01) — MERGEADA

Sin cambios de base ni migraciones.

- **¿Dónde?:** la localidad (solo el nombre) y "Mi ubicación" en la misma fila, mitad y mitad, de 44 px.
- **Hora:** chips Cualquiera · Mañana · Tarde · Noche (`?hora=manana|tarde|noche`).
  - Mañana es hasta 12:59, Tarde de 13:00 a 18:59, Noche de 19:00 en adelante y la madrugada.
  - "Otra" abre el desplegable de horario exacto (`?hora=HH:MM`).
  - Los chips se ven de 36 px y se tocan en 44 px.
  - Con una franja elegida, las tarjetas muestran solo los turnos de esa franja.
- **Deportes y días:** tarjetas de deporte de 64 px (ícono a la izquierda, "N complejos" abajo); chips de días de 60 px.
- **Tarjeta de cancha:** polvo de ladrillo (`--court-bg`), `#E9A07A` en claro y `#D98C65` en oscuro.
  - `#C9784F` daba 3,65:1 con el texto verde y no llega a AA.
  - Líneas blancas al 55%; "No soy yo" en la misma línea que "¿Jugamos hoy?".
  - Se sacó la línea "Localidad · Deporte · cambiar".
- **Franja de torneos** dentro de la tarjeta: muestra los que tienen la inscripción abierta o están en juego, de esa localidad y deporte.
  - Textos: "Inscripción abierta" / "En juego · ver torneo".
  - Rota cada 4 s, con puntitos y deslizando.
  - "Ver →" lleva a la página pública `/torneos/[id]` (solo lectura, solo los nombres de las parejas, el cuadro todavía no existe en la base).
  - Solo complejos aprobados y no ocultos; nunca el complejo de prueba, salvo con `SHOW_TEST_VENUE_TOURNAMENTS=1` (solo en local y en el servidor de Playwright; no existe en Vercel).
- **Apertura:** 1,5 s, SVG + CSS (`src/lib/splash.ts`, `src/components/splash.tsx`).
  - Solo la primera carga de la sesión en "/" (sessionStorage); tocar la pantalla la saltea.
  - Con "reducir movimiento", solo el logo con un fundido de 0,4 s.
  - Nunca con `navigator.webdriver` (tests).
- **En 375×812** se ven el nombre y la dirección del primer complejo sin scrollear, aun con la franja de torneos.
- **Tests:** `tests/e2e/inicio-compacto.spec.ts` (tanda 13) y unit de franjas y `activeState`.

## Precio de la suscripción: $40.000 por mes (rama `precio-40000`, 2026-12-01)

- 2 meses gratis y al 3ro se cobra $40.000 por mes por complejo (antes $50.000).
- `035_precio_40000.sql` (aplicada por el revisor): default de `venue_subscriptions.price_ars` = 40000 y los que estaban en 50000 sin débito en MP pasan a 40000 (quedaron los 2 complejos en 40000).
- Textos: términos para dueños ("Suscripción"), con `LEGAL.actualizado` y `LEGAL.version` = 2026-12-01. "Tu suscripción" y el admin muestran `price_ars` de la base (no tenían el número fijo). En /admin, la columna "Pago" muestra el precio solo cuando no es el estándar (ahora 40000). El registro no menciona el precio.
- Tests: legales (texto y fecha), suscripción (unit, integración y e2e) con 40000.

## Arreglo: "document is not defined" en la página del complejo (rama `fix-document-ssr`, 2026-12-01) — MERGEADA

- **La 034 la aplicó el revisor sin cambios.**
- **Causa:** la hoja de reserva arranca abierta cuando la URL trae un turno elegido (`?cancha=&inicio=`, el link que arman el inicio y la lista). El servidor la renderizaba y `createPortal(…, document.body)` necesita `document`, que en el servidor no existe.
  - Producción respondía **500** al abrir ese link directo: compartido, pegado o en una pestaña nueva. Se verificó con un GET al complejo de prueba.
  - Navegando dentro de la app no fallaba, porque el servidor no renderiza el componente cliente en la navegación. Por eso ningún test lo veía.
  - Las 3 apariciones en Vercel son de esto.
- **Arreglo:**
  - Hook `useIsClient` (`src/lib/use-is-client.ts`, con `useSyncExternalStore`). El portal se arma solo en el navegador: en el servidor la hoja no se dibuja y aparece al hidratar.
  - El foco y el bloqueo del scroll se aplican cuando la hoja ya está.
  - Lo mismo en la hoja de la agenda del panel. Hoy no fallaba porque solo se abre tocando, pero queda a salvo.
- **Test nuevo `tests/e2e/ssr.spec.ts` (va en la tanda 4):** con un turno libre elegido, el HTML del servidor da 200, sin el error y sin caer a render en el cliente; en el navegador la hoja abre con ese turno y sin errores.
  - Antes del arreglo daba 500.
  - Con el build de producción local también da 200 y el log del servidor queda sin el error.
- **De paso:**
  - En Inscriptos, la hoja de la dupla guardaba una copia de la dupla al abrirse. Si se abría justo después de "Pagó", antes del refresco, mostraba "Debe". Ahora guarda el id y lee la dupla de la lista actual. Apareció como falla intermitente en `torneos.spec`.
  - En `torneos.spec` (clase), `waitForURL(/clases/)` ya coincidía con la URL del formulario y no esperaba el guardado. Ahora espera `/torneos?tab=clases`.
- **Tests:**
  - Vitest: 552 verdes.
  - Las 12 tandas, de a una: 252 pasan y 1 se saltea ("sin la 032").
    - En la tanda 4, `errores.spec` falló una vez (teléfono bloqueado). Corrido solo y con la tanda entera, pasa: no tiene que ver con el cambio.
    - La tanda 12 falló una vez por lo de `torneos.spec` de arriba. Después del arreglo pasa, y `torneos.spec` pasó 4 veces seguidas.
  - En una corrida, Vitest falló en dos tests de integración contra la base (timeout de 14 s). Pasan al repetirlos y en la corrida completa siguiente.
- **Base después:** bookings 17, filas E2E 0.

---

## Revisión de stock y torneos: 032 y 033 aplicadas, arreglos y 034 (2026-12-01)

**032 y 033: las aplicó el revisor.** Los archivos se igualaron a lo que quedó en la base:
- **032:**
  - `notif_outbox_member_read/delete`: `is_venue_owner(venue_id) OR (is_venue_member(venue_id) AND type NOT LIKE 'subscription%')`.
  - `audit_log_member_read`: `is_venue_owner(venue_id) OR (is_venue_member(venue_id) AND entity <> ALL ('subscription', 'venue_invite', 'venue_member'))`.
  - Es decir, el encargado no ve los avisos de suscripción ni la auditoría de suscripción y equipo.
- **033:** REVOKE de `anon` en todas las RPC. En las internas (`_tournament_add_team`, `_class_fill_blocks`, `_class_clear_blocks`) y en `tournament_register` también se revoca `authenticated`. Se verificó leyendo `pg_proc.proacl`.

**`types.ts` regenerado desde la base** (`generate_typescript_types`).
- Después se le suma `| null` a los argumentos de las RPC.
- Postgres acepta null y el código lo usa: `p_id: null` = nuevo, `p_stock: null` = "siempre hay", y otros casos.
- Los tipos que se escribían a mano ya lo hacían.
- Hay que repetir este paso cada vez que se regenera.

**Pantallas arregladas:**
- **Inscriptos:** tres botones iguales: "Pagó efectivo", "Pagó transferencia" y, si ya pagó, "Marcar que debe". La forma con la que pagó queda marcada con ✓. WhatsApp va arriba, en su propio botón.
- **Ranking (panel y público):** la rama es un selector de dos opciones (Masculino | Femenino) arriba. Debajo, separado, el título "Categoría" y las categorías. En el público, si solo hay una rama, no aparece el selector y se ve "Categoría · Masculino".
- **Equipo:** el mail de la invitación va completo en su propio renglón (corta en varias líneas si hace falta). Debajo: Pendiente · Enviada hace… · Cancelar.
- **Crear torneo:** el botón fijo ahora tiene fondo y borde propios y queda arriba de la barra del panel. Los campos tienen margen abajo para que, al tocarlos, queden por encima del botón.
- **Mover de categoría:** mientras el botón está gris, debajo dice "Elegí qué hacemos con la pareja".
- **Vender:** la forma de pago son tres botones a la vista (Efectivo · Transferencia · A la cuenta), sin desplegable. La lista tiene espacio abajo para que la cuenta no tape el último producto.

**Bug encontrado al correr `torneos.spec` con la 033 aplicada:** "+ Jugador" en Ranking no abría la hoja.
- Es un link a `?nuevo=1` en la misma página y la pantalla no se vuelve a montar.
- Ahora la hoja se abre cuando cambia la prop.
- Al cerrar la hoja se saca `nuevo=1`, así se puede volver a tocar.

**Foto de producto con el encargado: anda, no hace falta migración.**
- El storage `venue-logos` sigue siendo solo del dueño.
- La foto la sube el servidor con la cuenta de servicio, después de `requireVenueRole` (dueño o encargado), dentro de `<venue>/productos/`.
- Si la RPC rechaza el guardado, la foto se borra.
- Lo mismo vale para el flyer del torneo.

**034 (`034_extras_pago_tarde.sql`) — APLICADA por el revisor sin cambios (2026-12-01).**
- **El caso:** el hold vence con extras (vuelven al stock y la venta se anula) y después llega el pago de Mercado Pago. `confirm_order_payment` confirma el turno, pero los extras quedaban anulados.
- **Con la 034, si el turno estaba `expired`:** `_booking_extras_restore` (solo la llama el servidor) revisa cada venta de la app que anuló el vencimiento.
  - **Si hay stock de todo:** se descuenta de nuevo (movimiento `reserva`) y la venta vuelve a valer. Si iba con la seña, entra a la Caja como Mercado Pago.
  - **Si falta algo o el producto se borró:** la venta queda anulada y se avisa al dueño (`notification_outbox` tipo `extras_sin_stock`).
- `confirm_order_payment` es la misma de la 032, más ese paso. También devuelve `extras: {restored, failed}`.
- No cambia tablas. Es re-ejecutable.
- **Probada en PGlite:** 23 verificaciones, con la 034 cargada dos veces. Casos:
  - hay stock;
  - el kiosco vendió mientras tanto;
  - el producto se borró;
  - el webhook llega repetido (no descuenta dos veces);
  - pago a tiempo (igual que antes);
  - permisos.
- **El aviso al dueño:** push "Pagó tarde: faltan extras" y una tarjeta amarilla arriba de la Agenda con qué falta (y cuánto hay).
  - Si se pagó con la seña, dice cuánto devolver.
  - Tiene "💬 Avisarle" (WhatsApp con el mensaje listo) y "Listo", que borra el aviso y deja registro en audit_log.
- **Sin la 034** la tarjeta no aparece nunca, porque nadie crea ese tipo de aviso.

**Tests (rama `torneos`, solo contra el complejo de prueba):**
- **Vitest:** 52 archivos, 552 tests verdes. Nuevo: `extras-pago-tarde.test.ts`.
- **Typecheck limpio. Lint:** solo los 3 errores que ya estaban.
- **E2E:** `panel-stock.spec` + `torneos.spec` con la 032 y la 033 aplicadas: 19 pasan.
  - El único salteado es "sin la 032", que ya no puede correr.
- **Las 12 tandas con `--workers=1`, de a una, cerrando navegador y servidor entre tanda y tanda:** 251 pasan, 1 salteado (el mismo), 0 fallan.
- **Base después:** bookings 17, filas E2E 0. Torneos, duplas, clases, ranking, productos, ventas e invitaciones abiertas: 0.

**Merge a main (2026-12-01), sin squash:** `47884fd` (panel-stock) y `7cbbbba` (torneos). Antes, `pnpm build` local OK.
- **Deploy de producción:** `dpl_5UXE4EuoYShr71DrctX2RgbqrvgD` en READY (depoturnos.com y turnazo-chi.vercel.app).
- **Verificación solo lectura en producción, a 390 px en claro y oscuro:**
  - Inicio (sin aviso de torneo: no hay torneos abiertos), `/torneos` y el complejo de prueba (con turnos): 200 y sin scroll horizontal.
  - Panel del dueño de prueba: Agenda, Stock, Caja, Torneos, Ranking (con el selector nuevo), Clases y Equipo. Todas 200, ninguna dice "Próximamente" (la 032 y la 033 están aplicadas) y sin scroll horizontal.
  - El login por formulario lo frena el captcha (el navegador automatizado no recibe token). Se entró con una sesión directa de Supabase Auth. No se guardó nada.
  - 0 errores de JavaScript en esas páginas. Los únicos mensajes son del script de Turnstile en `/login`.
  - Vercel: 0 errores de runtime del deploy nuevo.
  - Hay un error que ya estaba, del deploy anterior: `ReferenceError: document is not defined` en `/[locality]/[sport]/[venue]`, 3 veces desde el 2026-11-29. **Queda pendiente.**

---

## Torneos, ranking y clases (rama `torneos`, sale de `panel-stock`, 2026-12-01) — mergeada a main el 2026-12-01 (033 aplicada)

Diseños: `diseno/torneos-ranking.png` y `diseno/calendario-torneos-entrenamientos.png`. Capturas a 390 px, en claro y oscuro: `diseno/capturas-noche/` (48 archivos, ver abajo).

**Migración 033 (`033_torneos_ranking_clases.sql`) — SIN APLICAR. Va después de la 032 (usa `is_venue_member`).** Probada en local con PGlite, nunca contra Supabase: 48 verificaciones, corrida dos veces seguidas (es re-ejecutable), "Todo bien".
- **Tablas:**
  - `tournaments`: una categoría o dos seguidas (CHECK `cat_max = cat_min OR cat_min + 1`); hasta 2 semanas; `closed`; borrado suave.
  - `tournament_teams`: la dupla, con celular normalizado y categoría. Una vez por celular y torneo. Pagó con método, monto y quién. `created_by` NULL = se anotó desde la app.
  - `ranking_players`: puntos y `wins` jsonb por categoría.
  - `classes`: días ISO 1–7, horario, cancha, lugares/ocupados (ocupados ≤ lugares), precio, profe y WhatsApp.
  - `bookings.class_id`: los bloqueos que crea una clase.
- **RLS:**
  - Miembros (dueño o encargado), siempre `TO authenticated`, igual que en la 032.
  - Público: lectura de torneos, ranking y clases solo de complejos aprobados y no ocultos, con grants por columna.
  - **Las duplas (celulares) no son públicas.**
  - Todo se escribe por RPC.
- **RPC:**
  - Torneos: `tournament_spots` (cupos ocupados; el público puede llamarla), `panel_save_tournament` (el flyer va en `<venue>/torneos/`), `panel_delete_tournament` y `panel_close_tournament`.
  - Inscripción:
    - `panel_add_team` y `tournament_register` (solo `service_role`: la app pasa primero por captcha y límites, y se respetan los teléfonos bloqueados).
    - El cupo se controla con `FOR UPDATE`: un torneo completo no acepta más.
  - `panel_team_paid` (Pagó / Debe, efectivo o transferencia).
  - `panel_move_team` (cambia la categoría; si la nueva no juega, la pasa a otro torneo abierto de esa categoría o la saca) y `panel_remove_team`.
  - Ranking: `panel_save_ranking_player` y `panel_delete_ranking_player`.
  - Clases:
    - `panel_save_class`: bloquea la cancha 12 semanas hacia adelante y devuelve los días que chocaban con turnos, que no se pisan.
    - `panel_class_taken` (+/−), `panel_delete_class` (libera los bloqueos futuros) y `panel_class_topup`, que renueva las 12 semanas al abrir la pestaña.
- **También cambia `club_slug_reserved()` (031):** suma `torneo` y `torneos`, porque `/torneos` es una ruta pública nueva. Se verificó con un SELECT que ningún complejo usa esos links.

**Sin la 033 la app sigue andando:**
- Torneos muestra "Próximamente".
- El complejo, el inicio y la Caja no muestran nada de torneos.
- `/torneos` dice "Ahora no hay torneos con lugar".

**Panel → Torneos (pestañas Torneos · Clases · Ranking):**
- **Torneos:**
  - Lista con "Inscripción abierta" / "Completo" / "Terminado", "12 de 16 parejas · quedan 4" y barra de progreso.
  - "+ Torneo": nombre; Masculino/Femenino; categorías 1ª–8ª (tocás una, o la de al lado; con dos, el resto se apaga y se ve "Elegiste: Masculino 3ª + 4ª"); fecha con "Sigue al día siguiente"; cupo; precio por pareja; flyer; "Publicar torneo".
- **Inscriptos:**
  - Lista de duplas con Pagó/Debe y WhatsApp en cada fila; "+ Anotar pareja" y "Mandar aviso" (un WhatsApp por dupla).
  - Tocar una dupla abre la hoja: Marcar pagó (efectivo o transferencia) / Marcar que debe, y "Mover de categoría". Si la nueva no juega: "Pasarlos al Relámpago 5ª + 6ª" o "Sacarlos de este torneo", y después "Avisar por WhatsApp" con el mensaje listo.
  - Cerrar o abrir la inscripción.
  - **Lo cobrado entra solo en la Caja como "Torneo":** tarjeta propia, segmento en la barra, fila con 🏆 y fila en el Excel.
- **Ranking:** filtros Masc./Fem. y Todas/1ª…8ª. Tocar al jugador abre la hoja: nombre, rama, categoría, puntos y torneos ganados ("Ganó · 3ª + Sumar"; se ve "🏆 3 ganados · 3ª ×2, 4ª ×1"). "+ Jugador".
- **Clases:**
  - Lista con días, horario, cancha, profe, precio y "4 de 6 ocupados · quedan 2", con − / +.
  - Formulario: Nombre, Días L M M J V S D, Desde/Hasta, Cancha, Lugares/Ocupados, Precio, Profe y WhatsApp. Aclara: "La cancha queda bloqueada en ese horario… Cuando alguien se suma, tocás + en ocupados".

**Jugador:**
- **Fila de días:** el día de torneo en dorado con la copa animada (quieta si el celular pide menos movimiento); punto azul en los días de entrenamiento.
- **Día de torneo:** tarjeta con la copa, rama y categoría, "quedan N lugares" o "Completo", fechas y precio, y "Anotarme". La hoja pide los dos nombres, el celular y la categoría, con captcha. Abajo, "Turnos libres ese día".
- **Entrenamiento:** tarjeta azul entre los turnos, a su hora. Al tocarla: días, horario, lugares, profe y precio, más "Hablar con el profe", que abre WhatsApp con el texto exacto: "Hola <profe>! Vi en Depoturnos que hay entrenamiento los <días> a las <hora> en <complejo> y me gustaría empezar. ¿Hay lugar?"
- **Ranking público** en la página del complejo, con filtros.
- **Aviso al entrar** (inicio): el torneo abierto más cercano, con "Anotarme" y "Ver todos los torneos" (`/torneos`, nueva). Se cierra con ✕ y no vuelve para ese torneo (localStorage por id).
- **Modo club:** el aviso y las tarjetas son solo de ese complejo, y "Ver todos" lleva al día del torneo dentro del club.

**Arreglos de paso (también tocan lo de `panel-stock`):**
- **Barra:** en Equipo, Canchas, Cobros y las demás secciones de "Más", ahora se marca "Más" (antes no se marcaba ninguna).
- **Caja:** la barra de "Entró" ahora tiene tres tramos del color del texto de la tarjeta. Antes, en oscuro, el tramo de Canchas y su punto no se veían: lima sobre lima.
- **Fila de días:** espacio arriba para que la copa no quede cortada.

**Tests:**
- Vitest: 547 (antes 535). Nuevo `torneos.test.ts`: categorías, fechas, estados, ranking, días, mensaje al profe, mensaje de mover y Caja "Torneo".
- `club-link.test.ts` compara con la última migración que define `club_slug_reserved` (ahora la 033).
- E2E: `torneos.spec.ts` (nuevo). Sin la 033 corre lo básico (Próximamente; el complejo y `/torneos` sin errores) y saltea los flujos: crear torneo, aviso al entrar, anotarse desde el día dorado, anotar pareja y Pagó → Caja, completo, mover/sacar con aviso, ranking en el panel y público, y la clase que bloquea la cancha con el mensaje al profe.
- La limpieza borra los torneos, duplas, jugadores y clases "E2E*" y los bloqueos de esas clases.

**Capturas** (`diseno/capturas-noche/`, 390 px, `-claro` y `-oscuro`): 01 panel con la barra · 02 Más · 03 stock · 04 vender · 05 editar producto · 06 caja · 07 equipo · 08 torneos · 09 crear torneo · 10 inscriptos · 11 mover de categoría · 12 ranking · 13 hoja del jugador · 14 clases · 15 formulario de clase · 16 fila de días con torneo (y entrenamiento) · 17 anotarme · 18 entrenamiento entre los turnos · 19 hoja del entrenamiento · 20 hoja de reserva con extras · 21 ranking público · 22 aviso al entrar · 23 modo club · 24 /torneos.
- Como la 032 y la 033 no están aplicadas, se sacaron con un servidor local aparte (puerto 3002, `CAPTURAS=1`) cuyas consultas devolvían datos de muestra.
- Ese código temporal se borró antes de commitear. No se escribió nada en la base.
- Los datos de ejemplo no siempre cuadran entre sí (por ejemplo, "12/16" con 4 duplas en la lista).
- El botón redondo "N" abajo a la izquierda es el indicador de desarrollo de Next; no sale en producción.

**Pendiente / para mirar:**
- Después de aplicar la 032 y la 033: correr `panel-stock.spec.ts` y `torneos.spec.ts` sin salteados y regenerar `types.ts` (los tipos de la 033 se escribieron a mano).
- El aviso al entrar aparece en el inicio para cualquier visitante mientras haya un torneo abierto con lugar. Si hay torneos reales abiertos, los E2E del inicio podrían tener que cerrarlo primero.
- El torneo no tiene deporte: se muestra en todos los deportes del complejo (las categorías 1ª–8ª son de pádel).
- Los avisos push siguen yendo solo al dueño.

**Corrida de la rama `torneos` (2026-12-01): INCOMPLETA.**
- Vitest: 51 archivos, 547 tests, todos verdes. Typecheck limpio. Lint: solo los 3 errores que ya estaban.
- PGlite 033: "Todo bien".
- E2E en 12 tandas con `--workers=1`, solo contra el complejo de prueba:
  - Tandas 1 a 4 en verde (85 tests).
  - En la tanda 5, Chromium se cayó por falta de memoria ("Target crashed"; no son fallas de los tests).
  - En la tanda 6, Claude Code cortó la corrida por memoria baja. **Las tandas 6 a 12 (con `torneos.spec.ts`) quedan por correr.**
- Base después del corte: bookings 17, filas E2E 0.
- Se cerró el servidor de desarrollo que quedó colgado en :3001.

## Panel: barra, stock, caja y equipo (rama `panel-stock`, 2026-12-01) — mergeada a main el 2026-12-01 (032 aplicada)

Diseños: `diseno/panel-navegacion.png` y `diseno/stock-caja-equipo.png` (v2). Pedido central: "que sea MUY fácil e intuitivo".

**Migración 032 (`032_stock_caja_equipo.sql`) — SIN APLICAR (la aplica el revisor).** Probada en local con PGlite (Postgres en memoria, en el scratchpad; nunca contra Supabase): ~55 escenarios, corrida dos veces seguidas (es re-ejecutable: cada `CREATE POLICY` va precedido de `DROP POLICY IF EXISTS`).
- **Equipo:**
  - `venue_members` (dueño = `owner`, encargado = `manager`), con backfill desde `venues.owner_id`.
  - `venue_invites` (una pendiente por mail y complejo).
  - Funciones `is_venue_owner` / `is_venue_member` (SECURITY DEFINER, `search_path = ''`).
  - Trigger: el que crea un complejo queda como `owner`.
  - RPC: `panel_team`, `panel_member_names`, `panel_invite_member`, `panel_revoke_invite`, `panel_remove_member` (al dueño no se lo puede sacar) y `accept_my_invites` (usa el mail confirmado de `auth.users`; corre al entrar al panel).
- **Seguridad: revisión de todo lo que usaba `owner_id`.** Lo que el encargado tiene que poder hacer pasó a `is_venue_member(venue_id)`:
  - Políticas `bookings_member_all`, `blocked_phones_member_all`, `notif_outbox_member_*`, `audit_log_member_insert/read`, `recurring_member_all`, `payments_member_read`.
  - Lecturas nuevas de `venues`, `courts`, `court_hours` y `court_prices`, solo para miembros.
  - RPC `panel_create_booking`, `panel_create_block`, `panel_cancel_booking`, `panel_mark_no_show`, `panel_mark_paid` y `enforce_billing_visibility`.

  **Sigue siendo solo del dueño:** UPDATE/INSERT/DELETE de venues, courts, horarios y precios; suscripción; Mercado Pago (tokens y conexión); equipo.

  **Todas las políticas de miembro van `TO authenticated`.** Sin eso, Postgres las evalúa también para el público (anon), que no puede ejecutar `is_venue_member`, y leer venues, courts o products da "permission denied": se caería el sitio público. Lo encontró la prueba de PGlite (nueva: "anon lee venues/courts/products sin error"; falla sin el arreglo y pasa con él).

  Todo se filtra por el `venue_id` de la fila, así que un encargado ve solo SU complejo. PGlite lo verifica con dos complejos y un encargado de uno solo: no lee ni escribe nada del otro, y un ex encargado no ve nada.
- **Stock y ventas:**
  - `products`: `stock NULL` = "siempre hay"; foto; "mostrar en la app"; borrado suave.
  - `sales` + `sale_items`, con el nombre y el precio congelados.
  - `stock_movements`, con quién y por qué.
  - **Las tablas son de solo lectura para `authenticated`: todo se escribe por RPC.** `panel_save_product`, `panel_delete_product`, `panel_restore_product` (10 min), `panel_sell` (bloquea las filas y da error `out_of_stock` con el producto) y `panel_undo_sale` (10 min).
- **Extras al reservar:**
  - `booking_add_extras` (solo `service_role`): el jugador nunca toca el stock.
  - `venues.extras_payment`: `complejo` | `sena`.
  - Con "seña", la seña sube y `confirm_order_payment` no cuenta los extras para decidir si el turno quedó pagado.
  - Trigger: si el turno se cancela o vence, los extras vuelven al stock.
- **Caja:** `bookings.paid_method/paid_by/paid_at` (lo carga `panel_mark_paid`, que ahora recibe `p_method`); `created_by` en turnos, bloqueos y ventas.

**Sin la 032 la app sigue andando:**
- Stock, Caja y Equipo muestran "Muy pronto vas a poder usar esta sección".
- La reserva no muestra "¿Sumás algo?".
- "Cobrado" vuelve a llamar a `panel_mark_paid` sin el método.
- `isMissing032()` reconoce los códigos 42P01, PGRST205, PGRST202, 42883 y 42703.

**1. Barra del panel:** Agenda · Stock · Torneos · Caja · Más.
- **Celular:** abajo, fija, con los ítems de 44 px o más. Arriba queda solo el logo y el complejo (si hay más de uno, se cambia desde ahí).
- **Compu:** a la izquierda, con las secciones y además lo de "Más", el correo, el tema, el aviso push y cerrar sesión.
- **"Más"** (`/panel/complejos/[id]/mas`): Canchas y precios, Equipo, Mi complejo (con el link del club), Cobros y suscripción, Teléfonos bloqueados, Mis complejos y Superadmin.
- **El encargado** ve solo Teléfonos bloqueados. Si entra por URL a algo del dueño, ve "Esto lo maneja el dueño del complejo".
- **Torneos:** "Próximamente".
- **Cobros y suscripción** (nuevo): Mercado Pago, cobro de reservas, extras al reservar, cancelaciones y el link a la suscripción. Todo eso salió de "Mi complejo".

**2. Stock y venta en la misma pantalla** (`/stock`, `components/panel/stock-screen.tsx`).
- Lista con foto, precio y "quedan X" (o "siempre hay" / "Agotado"), más el buscador (sin tildes).
- Aviso "⚠ Quedan pocas: …" con lo que está en 3 o menos.
- "Vender" en cada producto suma a la cuenta de abajo: total, forma de pago (efectivo / transferencia / a la cuenta de un turno de hoy) y "Cobrar".
- Al cobrar, el stock se descuenta en la base y aparece "Deshacer" durante 8 segundos, sin "¿Está seguro?". Borrar un producto funciona igual.
- Tocar el producto abre la hoja para editarlo:
  - Foto, nombre y precio. El precio acepta "$ 2.800" o "2.800,50".
  - Cantidad con − / + y los atajos +6, +12 y +24.
  - "Siempre hay", "Mostrar en la app al reservar" y Borrar.

**3. Extras del jugador:**
- En la hoja de reserva (y en `/reservar`) aparece "¿Sumás algo? Te lo tienen listo", con los productos marcados para la app que tienen stock.
- Muestra "Turno $X + extras $Y" y aclara si se pagan con el pago online o en el complejo.
- Se descuentan al confirmar (o al crear el hold, si va a Mercado Pago).
- Mi turno muestra "Te tienen listo: 2 × Agua" y el total con los extras.

**4. Caja** (`/caja`): "Cuánto entró".
- Hoy / Semana (desde el lunes) / Mes / Elegir fechas (hasta un año).
- Total con Canchas y Kiosco por separado, y totales por forma de pago.
- "Falta cobrar", desplegable: turnos ya jugados sin cobrar y lo anotado a la cuenta.
- Detalle con hora, qué, cómo pagó y quién lo cargó ("Vos", el nombre o "App").
- "Descargar Excel": `.xlsx` real, sin dependencias (`lib/xlsx.ts`).
- Sin cierre de caja: se suma sola.
- En la agenda, "Cobrado" pregunta efectivo (botón grande) o transferencia.

**5. Equipo** (`/equipo`, solo el dueño).
- Lista de miembros con su rol y de invitaciones pendientes. Botones "Sacar" y "Cancelar".
- "+ Invitar por mail": como no hay servicio de mail, después de invitar aparecen "Mandar mail" (mailto) y "Mandar por WhatsApp", con el mensaje listo. La persona entra o se registra con ese mail y ve el complejo.
- Recuadro "Qué puede hacer cada uno".

**Tests:**
- Vitest: 535 (antes 504). Nuevos: `caja.test.ts` y `money-xlsx-nav.test.ts`.
- E2E: `panel-stock.spec.ts` (nuevo). `panel-movil.spec.ts` se reescribió para la barra de abajo y "Cobrado efectivo/transferencia". `payment-settings`, `cancellation` y `suscripcion` apuntan a `/cobros`.
- Los flujos de stock, caja, equipo y extras **se saltean hasta que se aplique la 032**. Mientras tanto se prueba el aviso "falta la 032".

**Pendiente / para mirar:**
- Los avisos push siguen yendo solo al dueño, no al encargado.
- Después de aplicar la 032: correr `panel-stock.spec.ts` sin salteados y regenerar `types.ts`.

**Corrida completa (2026-12-01):**
- Vitest: 50 archivos, 535 tests, todos verdes. Typecheck limpio. Lint: solo los 3 errores que ya estaban (payment-status-panel, push-subscribe-button, pwa-install-guide).
- E2E: 12 tandas con `--workers=1`, solo contra el complejo de prueba. 227 pasaron y 6 fallaron en la primera vuelta; los 6 se arreglaron y se volvieron a correr en verde: `panel`, `settings`, `cancha`, `panel-movil`, `panel-stock` y `audit` (este último era un tropiezo de tiempos y pasó sin cambios).
- Lo que encontraron los E2E y se arregló:
  - La barra de abajo tapaba los botones fijos ("Siguiente" del alta de cancha, la barra de la agenda y la cuenta del stock). Ahora quedan arriba de la barra en el celular.
  - Caja: el embed `courts(name)` desde `bookings` era ambiguo por la FK compuesta de la 021 (PGRST201). Ahora usa `courts!bookings_court_id_fkey(name)`.
  - `Sheet`: el efecto de foco dependía de `onClose` y le robaba el foco al campo al re-renderizar. Ahora corre solo al abrir.
- Base después de correr todo: bookings 17 (igual que antes), filas E2E 0.

## Link del club, buscador y portada (rama `club-link`, 2026-11-30) — MERGEADO 2026-12-01

Diseño de referencia: `diseno/club-buscador-portada.png`.

**Migración 031 (`031_club_link.sql`) — APLICADA por el revisor (2026-12-01)**, con `search_path = ''` en las tres funciones y los triggers sin EXECUTE para anon/authenticated (`club_slug_reserved` sigue ejecutable). El archivo quedó igual a lo aplicado.
- Agrega `venues.club_slug`:
  - De 3 a 40 caracteres: minúsculas, números y guiones; sin "--".
  - Índice único entre complejos.
  - Grants por columna.
- Trigger `club_slug_reserved`: rechaza las rutas de la app, las palabras reservadas y los slugs de localidades y deportes. La lista es la misma que `CLUB_RESERVED` en `src/lib/club-link.ts`; un test compara las dos y verifica que cubra todas las rutas de `src/app` y los archivos de `/public`.
- Trigger inverso: una localidad o un deporte nuevos no pueden usar el link de un complejo.
- No toca datos: ningún complejo arranca con link.

**1. Link propio del complejo** (`depoturnos.com/<nombre>`)
- **Panel:** sección "Link de tu complejo" en `/panel/complejos/[id]`.
  - Arranca con una sugerencia sacada del nombre ("Padel Mates" → `padelmates`) y lo normaliza mientras el dueño escribe.
  - Valida que no sea una ruta de la app, una localidad, un deporte ni el link de otro complejo, y muestra el mensaje en el campo.
  - Botón "Copiar link". Escribe en `audit_log`.
  - La sección aparece recién cuando existe la columna (031 aplicada).
- **Ruta:** `/[locality]` ahora es "localidad o club". Si es una localidad, abre el inicio como antes. Si es el link de un complejo publicado (aprobado y no oculto por pago), abre el **modo club**. Si no, da 404.
- **Modo club:** la página del complejo es la misma, ahora en `components/venue-view.tsx` y compartida.
  - No tiene migas, flecha a la lista, recordar búsqueda, otros complejos ni sugerencias. El logo y el pie de la app se esconden con CSS (`body:has([data-club-mode])`), sin JavaScript y sin parpadeo.
  - Arriba muestra "Reservá online" y el botón de tema. Abajo, chiquito, "Reservas con depoturnos" (sin link al inicio) más Términos y Privacidad.
  - Si el complejo tiene más de un deporte, se elige adentro con `?deporte=`.
- **El recorrido queda dentro del complejo:** la reserva lleva `club` en un campo oculto.
  - Mi turno: `/turnos/<token>?club=`.
  - Vuelta de Mercado Pago: `/pago/<token>?club=`.
  - "Cancelar y elegir otro horario": vuelve a `/<club>` con el turno elegido.
  - `/reservar` sin JavaScript: `&club=`.
  - Cada página compara el `?club=` con el `club_slug` real del complejo de esa reserva (`resolveClubFor*`). Uno inventado o de otro complejo no cambia nada.
- **Sin la 031:** todo sigue como antes. Las consultas toleran que falte la columna.

**2. Buscador en el inicio**, arriba de todo.
- Busca por nombre del complejo, localidad, deporte o formato ("futbol 5 tunuyan"), sin tildes ni mayúsculas, y resalta en el nombre lo que coincide.
- Muestra primero los que coinciden por el nombre. Al tocar un resultado se entra directo al complejo.
- Usa un índice chico (`getSearchIndex`: los complejos publicados, uno por deporte) y filtra en el navegador.
- No muestra el "libre 18:30" del diseño: pediría los horarios de todos los complejos en cada carga del inicio.

**3. Portada**
- La foto de portada también aparece arriba de la tarjeta de cada complejo en la lista y en el inicio.
- En oscuro, la portada sin foto es una cancha crema (`#F6F3EA`) con texto verde oscuro y líneas verdes (`#14523F` al 30%), en el inicio, el complejo y el modo club. Antes era un bloque verde. En claro queda igual.
- Panel sin foto: "Subí una foto de tu complejo: los jugadores eligen más los que tienen foto."

**Tests**
- **Vitest:** 504 en total. Nuevos: `unit/club-link` (9) y `unit/venue-search` (6). Cubren la sugerencia, el formato, la lista reservada igual a la 031, que todas las rutas estén reservadas, `?club=` y el buscador.
- **E2E:** 8 nuevos en `tests/e2e/club-link.spec.ts`, en la tanda 5.
  - 4 corren ya: buscador, aviso del panel, foto en la tarjeta y 404.
  - 4 se saltean hasta que se aplique la 031: panel del link, modo club, reservar → Mi turno → cancelar en el club, pago y `/reservar` en el club, y un `?club=` inventado.
  - **Tests existentes que cambié:**
  - `inicio.spec`: el test de las líneas en oscuro ahora espera la cancha crema con líneas verdes (cambio pedido).
  - `theme.spec` (D1): miraba el h1 del inicio, que ahora está sobre la portada crema. Ahora mira el h2 "¿Qué querés jugar?" y además verifica que la portada sea crema.
  - `recordar.spec`: falló a las 23:15 de Mendoza porque el inicio, sin turnos hoy, dice "¿Jugamos mañana?", que es lo correcto. No tenía hora fija; ahora usa `?_now=MORNING_NOW`. No viene de esta rama.
- **12 tandas con `--workers=1`:** verdes. La 5 y la 10 las repetí enteras después de esas correcciones: 13 pasan con 4 salteados, y 11 pasan. Base después: 17 reservas, 0 de E2E.
- **Con la 031 aplicada:** pasan los 8 de `club-link.spec` y la tanda 5 entera (17). Tuve que corregir tres cosas del test, no de la app:
  - El botón de tema del encabezado está en el HTML aunque esté oculto; el test ahora cuenta solo el visible.
  - Los links a `/reservar?…&club=` de los turnos son parte del club.
  - Un turno de prueba caía 21:30 un sábado, cuando la cancha cierra a las 22.
- Al terminar, el complejo de prueba quedó con `club_slug` en NULL.
- **Merge y producción (2026-12-01):** merge `3f9daf6` (sin squash), deploy `dpl_FUG23nXorUANsntczqiDQv2tgzoz` en READY. Verificado solo mirando, a 390 px en claro y oscuro:
  - El buscador está arriba de la portada: "PADELERO tunuyan" encuentra el complejo de prueba y "zzzz" muestra "No encontramos…".
  - En oscuro, la portada es crema (#F6F3EA) con texto verde y líneas #14523F al 30%. En claro queda igual que antes.
  - `/esto-no-existe-123` y `/padelmates-inventado` dan 404, y `/tunuyan` sigue llevando al inicio.
  - Sin desbordes ni errores de JavaScript.

## Legales (rama `legales`, 2026-11-30) — MERGEADA

- **Merge:** `e3626e3`, sin squash.
- **Deploy de producción:** `dpl_H5EjyhrZrjRezYqkbGcdsg4bpFM6` en READY.
- **Verificación solo lectura en producción, en claro y oscuro con el celular:**
  - `/terminos` y `/privacidad`: sin corchetes, titular completo, la localidad aparece una sola vez, mail `mailto:` y fecha visible, sin scroll horizontal.
  - Pie: los dos links.
  - Registro: casilla obligatoria, sin marcar, con links. No se envió.
  - Hoja de reserva del complejo de prueba: aviso con links de 46 px de alto y sin casilla. No se reservó.
  - 0 errores de JavaScript. La prueba de humo da igual que antes.

- **Datos completados (2026-11-30):** Juan Ignacio Amieva, CUIT 20-46326713-9, Alem 548, Tunuyán, Mendoza, ignaamieva999@gmail.com. Test E2E nuevo: sin corchetes, la localidad no se repite y el mail es un link `mailto:`.
- **Textos:** `TEXTOS-LEGALES.md` (borrador revisado). La lista interna de "datos a completar" y la nota "no es asesoramiento legal" no se publican.
- **Datos del titular, en un solo archivo:** `src/lib/legal-config.ts`.
  - Campos que completa Igna: `titular`, `cuit`, `domicilio` y `mail`.
  - Además: `localidad` (Tunuyán, Mendoza), `actualizado` (fecha que muestran las páginas) y `version` (se guarda con la aceptación del dueño).
  - Mientras un valor siga entre corchetes, se muestra tal cual y el mail no es link.
- **Páginas:**
  - `/terminos`: sección "Para jugadores" (8 puntos) y "Para dueños de complejos" (9 puntos), con anclas `#jugadores` y `#duenos`.
  - `/privacidad`: los datos en tarjetas, que se leen bien en el celular (no en tabla), y los derechos según la Ley 25.326.
  - Las dos con diseño V2 en claro y oscuro, con "Última actualización".
- **Pie de página** del layout público: links a Términos y Privacidad.
- **Registro de dueños:**
  - Casilla obligatoria "Acepto los términos para dueños y la política de privacidad", con links que abren en otra pestaña.
  - El servidor también la exige (zod) y no crea la cuenta sin ella.
  - Se guardan `terms_accepted_at` y `terms_version` en la cuenta de Supabase Auth.
    - En `user_metadata`, al hacer el signUp.
    - Copia en `app_metadata` con service_role, porque el usuario no puede modificarla. Si el mail ya existía, no se toca nada.
  - **No hizo falta migración (no hay 031).**
- **Hoja de reserva:** texto chico "Al reservar aceptás los términos y la política de privacidad", con links y sin casilla. Los links tienen área táctil de 44 px (test `tactil`).
- **Tests:**
  - Vitest: 489, de los cuales 6 son nuevos en `tests/unit/legal.test.ts`, con Supabase simulado y sin crear cuentas.
  - E2E: 8 nuevos en `tests/e2e/legales.spec.ts`, agregados a la tanda 12.
  - Las 12 tandas con `--workers=1` quedan verdes.
  - En la primera corrida falló `tactil` por el tamaño de los links de la hoja. Lo corregí y repetí la tanda 11 entera: 22 pasan.
  - Base después: 17 reservas, 0 de E2E (igual que antes).
- **Al completar los datos:** cambiar `actualizado` y `version` si cambia algún texto. Registrar la base ante la AAIP si corresponde: es tarea de Igna, no del código.

## Merge de `suscripcion` a `main` — HECHO (2026-11-30)

- **Merge:** `53bfedc`, sin squash.
- **Deploy:** `dpl_Df2LeMh111JUKwmmPMYJQUW33cMA` en READY (cle1), con los alias de siempre, incluidos `depoturnos.com` y `www.depoturnos.com`.
- **Prueba de humo, solo lectura, comparada con la que hice antes del merge:**
  - Responden 200 el inicio, fútbol, pádel, la lista con hora, la página del complejo y la de un día con 10 turnos libres (igual que antes), login y registro.
  - El link corto `/c/b2c3d4e5/padel` hace 307 a la página del complejo.
  - Sin sesión, `/panel`, `/admin` y `/panel/.../suscripcion` hacen 307 a `/login`.
  - `/api/mp/webhook`: GET responde 405 y POST sin firma responde 401.
- **Con sesión** (navegador headless; sesión abierta por link mágico generado con service_role, sin contraseña):
  - /admin: los 2 complejos, cada uno con "Prueba gratis · hasta el 30/1".
  - Detalle del complejo de prueba: la sección Suscripción, a $50.000, cubierto hasta el 30/01/2027, sin débito en MP.
  - Panel del dueño: agenda, complejo con el link "Suscripción" y "Tu suscripción" con "Te quedan 61 días gratis".
  - 0 errores de JavaScript.
- **Pendiente para la prueba real:** `MP_PLATFORM_ACCESS_TOKEN` todavía no está cargada en Production. Igna la carga y activa "Planes y suscripciones" en el webhook antes de seguir `PRUEBA-SUSCRIPCION.md`.

## Suscripción de los dueños (rama `suscripcion`, 2026-11-30; mergeada el 2026-11-30)

- **Propuesta:** `PROPUESTA-SUSCRIPCION.md`. Decisiones de Igna: los complejos ya aprobados arrancan los 2 meses gratis al aplicar la 030; el mail de Mercado Pago se pide en la pantalla, con el del registro precargado; el arrepentimiento devuelve lo cobrado y conserva lo que quede de la prueba.
- **Migración 030:** APLICADA por el revisor el 2026-11-30. Los 2 complejos aprobados quedaron en prueba hasta el 30/01/2027, y `turnazo-subscription-tick` está programado a las 09:00 UTC.
- **App:**
  - `lib/mp/subscriptions.ts`: preaprobación, cobros, baja, cambio de monto y devolución, con `MP_PLATFORM_ACCESS_TOKEN`.
  - `lib/mp/process-subscription.ts` y el despacho en `/api/mp/webhook`: temas `subscription_preapproval` y `subscription_authorized_payment`, con la misma firma.
  - `app/actions/subscription.ts`: activar, dar de baja y arrepentimiento.
  - Pantalla `/panel/complejos/[id]/suscripcion`, con el link "Suscripción" en el complejo.
  - /admin: columna "Pago" en la lista y, en el detalle del complejo, el estado, el historial, el pago manual, los meses de regalo y el cambio de precio. Si hay débito en MP, el precio se cambia primero allá.
  - Lo público filtra `billing_hidden` además de `status`: inicio, lista, página del complejo, horarios libres y link corto `/c/...`. Así no aparece ni siquiera para el dueño con sesión.
  - Mensaje para `venue_unavailable` en la reserva y en el pago, sin reintento.
  - Los 5 avisos push nuevos.
- **Tests:**
  - `tests/unit/subscription.test.ts`: 33 tests.
  - `tests/integration/subscription.test.ts`: 12 tests.
  - `tests/e2e/suscripcion.spec.ts`: 8 tests.
  - Todos usan solo el complejo de prueba, y guardan y restauran su suscripción.
- **Falta:** la prueba real en producción. La hace Igna con el token real y la cuenta de un amigo, siguiendo `PRUEBA-SUSCRIPCION.md`. Ahí se confirman las dos dudas de MP: la baja con `"cancelled"` y el link para cargar la tarjeta sin plan. Se descartó probar con el token de prueba.

## Merges de `ajustes-reserva` y `s2` a `main` — HECHOS (2026-11-30)

**`ajustes-reserva`** (aprobada por el revisor con las capturas):
- Merge `b37cf8c` sin squash. Deploy de producción `dpl_FgSjhmXGC1AUaPVPLNhzvURFWxqk` en READY (cle1); sin errores ni avisos en los logs los 30 minutos siguientes.
- Prueba de humo de solo lectura (GET, mediana de 5 hasta el primer byte), todas 200: inicio fútbol 582 ms ("Tipo de cancha", "¿A qué hora querés jugar?", "Cualquier hora", "Ver en el mapa", iniciales en la tarjeta), inicio pádel 474 ms, lista con `?hora=18:00` 492 ms, complejo futmates 453 ms (portada verde con líneas: ningún complejo tiene foto), Complejo Padelero 458 ms, login 206 ms. `/panel` y `/admin` sin sesión → 307 a `/login`.

**`s2`** (captcha Turnstile y límites con HMAC; 022 aplicada desde antes):
- Rebasada sobre el `main` con `ajustes-reserva` (único conflicto: la línea de conteo de tests de CLAUDE.md). Vitest 437 ✓; E2E 198 ✓ en 12 tandas (detalle en la sección de S2).
- Prueba real con el captcha en el Preview comprobada por logs de pedidos y `rate_limit_hits`; reservas de prueba, aviso y contadores borrados (detalle en la sección de S2).
- Merge `d984fcb` sin squash. Deploy de producción `dpl_8aE4nyBXSvJ9uXXCQQWust25X8Zm` en READY (cle1), alias `turnazo-chi.vercel.app`, `depoturnos.com`, `www.depoturnos.com`, `depoturnos.vercel.app`.
- Prueba de humo de solo lectura (GET, mediana de 5), todas 200: inicio 644 ms, inicio fútbol 504 ms, inicio pádel 490 ms, lista con hora 455 ms, complejo futmates 461 ms, Complejo Padelero 445 ms, login 204 ms y registro 206 ms (los dos con `data-captcha-slot`). `/panel` y `/admin` sin sesión → 307.
- Widget en producción (Chromium headless, sin enviar nada): en `/login` y en `/reservar` (de un turno libre del complejo de prueba) el script de Cloudflare carga (13 pedidos a `challenges.cloudflare.com`) sin errores de dominio en la consola. Como en el Preview, al navegador automatizado no le da token: es lo esperado.
- **Ojo:** `depoturnos.com` todavía no resuelve DNS (el alias existe en Vercel). Cuando apunte, hay que agregar `depoturnos.com` y `www.depoturnos.com` a los hostnames del widget en Cloudflare si no están; si no, el captcha no deja reservar ni entrar al panel desde ese dominio.
- Base después de todo: 17 reservas, 0 de prueba, 0 contadores, 0 teléfonos bloqueados, 4 canchas, complejos sin logo ni portada, bucket del complejo de prueba vacío.

## Ajustes de la reserva (rama `ajustes-reserva`, 2026-11-27; mergeada el 2026-11-30)

Pedidos por Igna después de probar la app. Un commit por punto:
1. **"Tipo de cancha"** (`fa9a2b0`): desplegable con "Todos" por defecto en lugar de los chips de formato. Usa `FilterSelect`, que funciona sin JavaScript (formulario GET); 44 px y AA.
2. **"¿A qué hora querés jugar?" con horarios reales** (`e27b53d`):
   - Desplegable con "Cualquier hora" y solo los horarios de inicio que existen libres ese día en esa localidad y deporte (`?hora=HH:MM`; con turnos de 90 min: 18:30, 20:00, 21:30…).
   - Al elegir uno quedan solo los complejos con un turno libre que empieza a esa hora, con ese turno primero.
   - Las franjas `?franja=` viejas se ignoran. "Lo antes posible" no cambia.
3. **Mapa chiquito con look de mapa** (`b55a403`):
   - Gris claro, calles blancas, avenida amarilla, plaza verde, agua celeste y pin rojo; versión oscura del mismo estilo (tokens `--map-*`).
   - Abajo, "Ver en el mapa ↗︎" (flecha en presentación de texto). Sigue siendo SVG sin pedidos externos y abre Google Maps con la ubicación real.
4. **Logo redondo del club** en la tarjeta y en "Lo antes posible" (`e6d6f70`). Sin logo, las iniciales (invertidas sobre el lima). El mapa sigue de 76 px.
5. **Foto de portada** (029 aplicada por el revisor; código en `61d6316`):
   - Panel: "Foto de portada", hasta 10 MB; el servidor la deja en 1600 px como máximo y < 500 KB con sharp, mismo formato, validando los primeros bytes. Subida y borrado genéricos con el logo, en `venue-logos/{venue_id}/cover-…`.
   - Página del complejo: la foto ocupa la portada con un degradado oscuro abajo y el nombre en blanco (AA). Sin foto, la portada verde con líneas.
   - Test `portada.spec` (3).
6. **Líneas de la cancha en oscuro** (`1eba07b`): `#F6F3EA` al 13% en las portadas (`.court-lines`) y en la historia pizarra (antes verde `#14523F`). En claro, igual.

**Corrección:** `f152c77` arregla el punto 6 en la historia. El cambio de firma de `FieldLines` no se había aplicado (finales de línea CRLF) y la pizarra dibujaba las líneas crema al 100%; ahora van al 13%.

**Punto 2 del revisor (logo en la tarjeta):** la captura de antes era del punto 3, sacada antes de hacer el punto 4. En la captura nueva se ven el logo o las iniciales al lado del nombre.

**Tests (2026-11-27):**
- Vitest 412 ✓.
- E2E 193 ✓ (con el setup) en 12 tandas chicas de 2 o 3 archivos, cada tanda en primer plano para que el corte por memoria no se lleve la corrida entera.
- `audit.spec` › mark no-show pasó: la falla anterior no se repitió.
- Base limpia: 17 reservas (incluye la de Igna), 0 de prueba, bucket vacío, plantilla del seed.
- Después del corte por memoria de la corrida anterior se restauró lo que había dejado `settings.spec` (teléfono `2615009001` y la plantilla).
- Un aviso de React en la salida del servidor sobre "/" apareció una vez durante las capturas. Revisado en el navegador: inicio de fútbol, de pádel y lista con hora, sin errores ni avisos en consola. No se repitió.

**Capturas** en `scratchpad/capturas-d1/`:
- `ajustes-inicio-futbol-{light,dark}.png`, `ajustes-lista-1830-{light,dark}.png`, `ajustes-tarjeta-{light,dark}.png`.
- `ajustes-portada-sin-foto-{light,dark}.png`, `ajustes-portada-con-foto-{light,dark}.png`, `ajustes-historia-pizarra.png`.

## Merge de `superadmin` a `main` — HECHO (2026-11-26)

- Merge `f7eaa52` (sin squash). Deploy de producción `dpl_G1CdguyjaV5L9XYcyTcBuMYYjXzq` en READY, cle1, alias `turnazo-chi.vercel.app`. Sin errores de runtime en los 30 minutos siguientes.
- Prueba de humo de solo lectura (GET, mediana de 5; sin cambiar el estado de ningún complejo):
  - `/admin` y `/admin/complejos/{id}` sin sesión → 307 a `/login` (91 y 82 ms).
  - Con la sesión del dueño de prueba → 404 (781 y 743 ms). Su panel sigue en 200 sin el link "Superadmin".
  - La base le niega `superadmin_summary` y `superadmin_venues` al dueño (42501).
  - Complejos sin cambios: Complejo Padelero Tunuyán y futmates aprobados, 0 filas `venue_*` en `audit_log`.
- Contraseña de `superadmin@turnazo.test` rotada (2026-11-26, autorizado por Igna): era insegura; la nueva es aleatoria de 43 caracteres. Se cambió con `auth.admin.updateUserById` desde un script de un solo uso que verificó el mail antes y después se borró. Está solo en `.env.local` como `E2E_SUPERADMIN_PASSWORD` (nunca en logs ni commits). El test de login con contraseña pasa en `main` y en `s2`.
- Orden decidido por el revisor: primero `superadmin` (hecho), después `s2` (rebasado sobre este `main`, espera las variables de Turnstile en Preview y el hostname del Preview en Cloudflare para probarlo con el captcha real).

## Panel de superadmin (rama `superadmin`, 2026-11-26; mergeado el 2026-11-26)

- **Migración 028:** aplicada por el revisor tal cual el archivo. Rechazado es el cuarto estado (aprobado por el revisor). Hay dos superadmins: `superadmin@turnazo.test` y el de Igna. padelmates fue borrado; quedan futmates y el complejo de prueba.
- **Acceso:**
  - Sin sesión, el proxy manda a `/login`.
  - El layout de `/admin` llama a `is_superadmin()` en el servidor; un dueño recibe 404.
  - La base vuelve a verificar en cada `superadmin_*` y en las políticas.
  - El login lleva al superadmin a `/admin`, y el menú del panel le muestra "Superadmin" (el rol sale del servidor).
- **`/admin`:**
  - Resumen arriba: pendientes (resaltado si hay), aprobados, suspendidos, rechazados, reservas de los últimos 7 días y dueños nuevos.
  - Filtro por estado con contadores.
  - Tarjetas con nombre, estado, mail del dueño, localidad, teléfono, alta, Mercado Pago, cantidad de canchas y motivo.
- **`/admin/complejos/[id]`:** logo, estado y motivo, dueño, teléfono con botón de WhatsApp, dirección, alta, Mercado Pago, mapa real con el pin y "Abrir en Google Maps", y canchas con horarios y precios (también de complejos pendientes).
- **Acciones según el estado** (las mismas transiciones que la base): Aprobar, Rechazar (motivo obligatorio), Suspender (motivo opcional) y Reactivar.
  - Cada una con hoja de confirmación (`<dialog>`) y "Cancelar".
  - La base escribe en `audit_log` (`venue_approve`, `venue_reject`, `venue_suspend`, `venue_reactivate`, con estado viejo/nuevo y motivo) y, al aprobar o rechazar, encola el push al dueño. La acción lo manda en el momento.
  - Después aparece "Avisarle por WhatsApp", al teléfono del complejo y con el mensaje armado (`lib/venue-status.ts`).
- **Push** (`lib/push.ts`):
  - `venue_approved`: "Tu complejo fue aprobado" / "{nombre} ya está publicado: los jugadores pueden encontrarlo y reservar.".
  - `venue_rejected`: "Tu complejo no fue aprobado" / "{nombre}: {motivo}".
  - Los dos abren `/panel/complejos`.
- **Panel del dueño:** "Rechazado" (y Suspendido) con "Motivo: …" y una línea que explica cada estado.
- **Tests:**
  - `tests/unit/superadmin.test.ts` (6).
  - `tests/e2e/admin.spec.ts` (9): acceso; lista y filtro; detalle; las cuatro acciones con `audit_log`, `notification_outbox`, WhatsApp y el panel del dueño; 44 px y AA en claro y oscuro; transiciones inválidas en la base. El login con contraseña se saltea si falta `E2E_SUPERADMIN_PASSWORD` (hoy no está en `.env.local`).
  - El superadmin entra en los tests con un link mágico de un solo uso (service_role) y la cookie la escribe el mismo `@supabase/ssr`: no necesita contraseña.
  - El complejo de prueba lo crea el dueño de prueba (sin canchas: nunca aparece en la web) y `afterAll` lo borra con su `audit_log` y su `notification_outbox`.
## S2 anti-abuso integrado (rama `s2`, 2026-11-26; rebasada sobre `main` con `ajustes-reserva` y mergeada el 2026-11-30)

**Estado:** rebasada sobre el `main` con superadmin.
- Conflictos resueltos dejando las dos partes:
  - `types.ts`: funciones de la 028 y `rate_limit_hit`.
  - `tests/e2e/helpers.ts`: `superadminCookies`, `waitIdle` y `clearTestRateLimits`.
  - `actions/auth.ts`: captcha y límite antes del login, y después redirección a `/admin` si es superadmin.
  - CLAUDE.md y ESTADO.md.
- `admin.spec` usa `waitIdle`, porque el login ahora tiene captcha.
- Vitest 439 ✓ y E2E 192 ✓ en 8 tandas (1 salteado: login del superadmin con contraseña). Base limpia: 16 reservas, 0 contadores, complejos sin cambios.

**No se mergea todavía.** Falta que Igna:
- cargue `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` y `RATE_LIMIT_SECRET` también en Preview (hoy están solo en Production);
- agregue `turnazo-git-s2-juan-ignacio-amieva-tardittis-projects.vercel.app` a los hostnames del widget en Cloudflare.

Después: redeploy del Preview, reserva real con el captcha en el complejo de prueba y se borra.

**Prueba en el Preview con el captcha real (2026-11-26):**
- **Configuración:** las 3 variables ya están en Preview y el hostname del Preview está en Cloudflare. Redeploy `dpl_sq2zbirbZt8QmHboQ4FYWgKYiDuw` en READY.
- **Resultado con Chromium headless:**
  - El widget real carga en el Preview, así que la clave del sitio y el hostname están bien.
  - Cloudflare desconfió del navegador automatizado y mostró la casilla ("Verifique que es un ser humano"); al tocarla, rechazó la verificación. Es lo que tiene que hacer con un bot.
  - No se intentó engañarlo (eso sería saltear el captcha propio). No se reservó nada: 16 reservas, 0 de prueba, 0 contadores.
- **Falta:** la reserva real la tiene que hacer una persona desde su navegador (Igna o el revisor), con nombre "E2E Preview Captcha". Después se borra por nombre.
- **Reserva de Igna del 26/11 18:38 (revisada el 2026-11-30): NO se pudo confirmar que el servidor verificó el token.**
  - La reserva existe: `7b83b674-…`, "Juan ignacio Amieva", Complejo Padelero Tunuyán, Cancha 1, 26/11 20:00, confirmada, sin outbox, audit ni pagos. Se hizo después del último deploy del Preview (`dpl_AxVy4WW7aw1LzGRw5pUrNQQq9w4W`, 79cbf74).
  - Los logs del Preview ya no están: el plan Hobby guarda los runtime logs 1 hora.
  - Los contadores de `rate_limit_hits` (que solo se escriben si el captcha dio `ok`) se borran a los 2 días (`purge_rate_limit_hits`): la tabla está vacía.
  - Tampoco se puede saber si la reserva entró por el Preview o por producción (`main` no tiene captcha y comparte la base).
  - Por eso **no se borró la reserva ni se mergeó `s2`**.
- **Cómo repetir la prueba para que quede comprobada:** una reserva nueva desde el Preview y, dentro de la hora siguiente, revisar los logs de ese deploy (POST a la página de reserva sin `[turnstile]`) y `rate_limit_hits` (una fila `booking_ip` y una `booking_phone` con `window_start` de ese momento: solo existen si Cloudflare dijo que sí).
- **Mejora que salió de la prueba:** el aviso ahora distingue si el widget no cargó ("Revisá tu conexión") o si cargó pero Cloudflare no pudo verificar ("No pudimos verificar que no seas un robot. Tocá Reintentar."). Tiene un test E2E nuevo con un widget simulado.
- **Prueba comprobada (2026-11-30):** después de rebasar `s2` sobre el `main` con `ajustes-reserva`, Igna reservó desde el Preview `dpl_91iisJFtu3gumoCAReTDxMpzwwCc` (`79e601c`) a las 11:25:55 (quedó con sus datos recordados, no con el nombre de prueba).
  - Logs de pedidos del Preview (`vercel logs --branch s2`): `POST /tunuyan/padel/b2c3d4e5-…` → 200 a las 14:25:55 UTC y después `GET /turnos/…` → 200. Ninguna línea `[turnstile]` ni `[abuso]`.
  - Base: la reserva creada a las 14:25:55.785 UTC, `rate_limit_hits` con una fila `booking_ip` (ventana 14:00 UTC) y una `booking_phone` (ventana del día). Esas filas solo se escriben si Cloudflare dio `ok`: el captcha pasó y la verificación fue en el servidor.
  - Limpieza (pedida por el revisor; script de un solo uso con service_role, por id exacto, verificando el nombre antes): se borraron esa reserva (`474dc06e-…`) y la del 26/11 (`7b83b674-…`), el aviso `booking_created` de la nueva (la del 26/11 no tenía), y las dos filas de `rate_limit_hits`. No tenían `audit_log` ni pagos. Quedan 17 reservas y 0 contadores.
- Para la próxima vez: los logs de pedidos (`vercel logs`) sí muestran el POST; los runtime logs del MCP solo muestran lo que el código escribe (y en el camino feliz no escribe nada). Ojo: `vercel logs` filtra por la rama actual del repo si no se pasa `--branch`.
- `errores.spec` (teléfono bloqueado) falló una vez en una tanda y no se repitió: pasó solo y en la misma tanda repetida (23/23).

Reemplaza a la rama vieja `s2-captcha` (no se mergea: se rehízo encima del rediseño). La 022 ya estaba aplicada.
- **Captcha Turnstile, modo Managed** (`components/turnstile.tsx`), en el lugar reservado `data-captcha-slot`:
  - Va en el formulario de reserva (es el mismo en la hoja y en `/reservar`), en el login y en el registro.
  - Usa `appearance: interaction-only`: si Cloudflare no duda, no se ve nada.
  - Si se toca Confirmar antes de que llegue el token, espera y envía solo ("Verificando…").
  - El token se renueva después de cada respuesta del servidor.
  - Si el script no carga o el widget falla, aparece un aviso con "Reintentar" (44 px) y nunca queda trabado; a los 15 s sin token también avisa.
- **Verificación siempre en el servidor** (`lib/turnstile.ts`), antes de cualquier RPC, hold, orden de Mercado Pago o pedido a Supabase Auth:
  - Devuelve `ok`, `invalid` o `unavailable`.
  - Si Cloudflare no responde (red, timeout de 4 s, HTTP 5xx/429 o `internal-error`), reintenta una vez a los 300 ms con el mismo `idempotency_key`.
  - Si sigue sin responder, `captcha_unavailable`: "No pudimos hacer la verificación en este momento. Probá de nuevo en unos segundos." Confirmar sigue.
  - Sin `TURNSTILE_SECRET_KEY` no se reserva ni se entra.
- **Límites** (`lib/abuse.ts`): HMAC-SHA256 con `RATE_LIMIT_SECRET`; la rama vieja usaba la clave del servicio.
  - Reserva: 20 por IP por hora y 8 por teléfono por día. Login: 20 por IP cada 15 min. Registro: 10 por IP por hora. Consultas a Mercado Pago desde `/pago`: 1 cada 10 s por reserva.
  - Si la base no responde o falta la clave, se loguea y se deja pasar.
- **Mensajes:** salen del catálogo (`too_many_attempts`, `captcha_failed`, `captcha_unavailable`). Se quitó el alias del texto viejo y "Esperá un minuto" pasó a "Esperá un rato", porque los límites son de una hora y de un día.
- **Login y registro:** pasan de ~40 px a 44 px.
- **Tests**, solo con las claves de prueba oficiales de Cloudflare:
  - `tests/unit/turnstile.test.ts` (7, con fetch simulado: reintento, caído, sin clave).
  - `tests/integration/turnstile-cloudflare.test.ts` (4, contra el siteverify real: la clave que pasa, la que falla y la de "token ya usado"; reservar con la que falla no crea nada).
  - `tests/integration/security-s2.test.ts` (12: captcha, Cloudflare caído y reintento, login sin captcha, límites por IP, teléfono, pago, login y `/pago`, HMAC, anon sin acceso).
  - `tests/e2e/captcha.spec.ts` (4: token sin tocar nada, sin token no reserva y el reintento sí, widget que no carga con "Reintentar", login y registro).
- **E2E:**
  - `waitIdle()` reemplaza a `networkidle`, porque el widget no deja la red quieta.
  - El setup y el `globalTeardown` borran solo los contadores de las IPs locales y de los teléfonos de los tests (`clearTestRateLimits`). Después de la corrida: 0 contadores y 16 reservas.
  - Vitest 433 ✓ y E2E 184 ✓ en 8 tandas (2026-11-26).

## Merge de `marca` a `main` — HECHO (2026-11-26)

- Merge `cf8d2da` (sin squash; incluye "de noche pasa a mañana"). Deploy de producción `dpl_Chb2pWFm6JqKvPZQ9wn9AAiXJ9Pz` en READY, región cle1, alias `turnazo-chi.vercel.app`. Sin errores de runtime en los 30 minutos siguientes.
- Prueba de humo de solo lectura (GET, mediana de 5): inicio 661 ms, lista 476 ms, complejo 448 ms, login 84 ms. Todas 200 y con "— Depoturnos" en el título y el logo nuevo; ningún "turnazo" en el texto visible; el inicio y la lista muestran el título del día ("Hoy, jueves 26").
- Manifest: Depoturnos / Depoturnos / #0B3D2E, con los 4 íconos (192 y 512 any, 192 y 512 maskable) en 200 image/png. `/icon.svg`, `/apple-icon.png`, `/favicon.ico` y `sw.js` (dice Depoturnos) también en 200.
- Dominio `depoturnos.com.ar`: comprado. El paso a paso está más abajo, en "Pendiente para cuando esté depoturnos.com.ar".

## Marca: Turnazo → Depoturnos (rama `marca`, 2026-11-25; aprobada y mergeada el 2026-11-26)

Material en `diseno/marca/` (no versionado). Cambiado todo lo visible; el código interno (variables, carpetas, repo, proyectos de Vercel y Supabase) NO.
- `APP_NAME = "Depoturnos"` (títulos y metadatos de todas las páginas: `%s — Depoturnos`, `appleWebApp.title`).
- Logo `components/brand-logo.tsx`: pin + "depo" (Outfit 500) + "turnos" (800), con las variables del tema: claro = pin verde lleno y texto verde; oscuro = pin de contorno lima (`--logo-pin-fill` transparente), "depo" crema y "turnos" lima. Por debajo de 360 px queda solo el pin (el nombre sigue para lectores de pantalla). En el encabezado público, el del panel (celular y escritorio), login y registro.
- Íconos (del `icono-oscuro` del diseño): `public/icon-192.png` y `icon-512.png` (purpose any), `icon-maskable-192/512.png` (pin más chico, holgado en la zona segura del 80%), `src/app/apple-icon.png` (180), `src/app/icon.svg` y `src/app/favicon.ico` (16/32/48). Antes el manifest apuntaba a `icon-192/512.png` que no existían y el favicon era el de Next.
- Manifest: name/short_name "Depoturnos", `theme_color` y `background_color` #0B3D2E.
- Notificaciones push (título por defecto, service worker), descripción del pago en Mercado Pago ("Reserva de cancha en Depoturnos"), historias (marca nueva abajo a la derecha), guía para instalar en iPhone, PRODID del .ics.
- Sin cambios porque no hay: términos (no hay página), mails propios (la app no manda mails; los de Supabase Auth están en su panel, ver abajo), páginas de error (no nombran la marca), mensajes de WhatsApp (no la nombran).
- Tests: Vitest 402 ✓ y E2E 174 ✓ en 8 tandas (2026-11-25). Cuatro tests abrían la lista sin `?_now=` y de noche (sin turnos libres hoy) no veían el complejo de prueba: ahora usan `MORNING_NOW` (helpers). `tests/e2e/marca.spec.ts` (logo, pesos y colores AA en claro y oscuro, solo pin a 320 px, manifest, íconos, favicon, apple-touch-icon, y que ninguna pantalla pública ni del panel muestre "Turnazo").

Queda "turnazo" a propósito (interno, no se ve):
- Claves de localStorage `turnazo-theme`, `turnazo-jugador`, `turnazo-agenda-cancha:*`, `turnazo_pwa_guide_dismissed` y eventos `turnazo-guardado` / `turnazo-agenda-cancha`: cambiarlas borraría lo que cada celular ya recuerda.
- `tag` de las notificaciones (`turnazo-notification`), UID del .ics (`{id}@turnazo`: cambiarlo duplicaría los eventos ya agregados al calendario), nombres de los cron (`turnazo-push-send`, `turnazo-refund-retry`), `package.json`, comentario de `globals.css`, migraciones viejas, docs (CLAUDE.md, ESTADO.md, SPEC.md), `.env.example` y el usuario de prueba `dueno@turnazo.test`.

Pendiente para cuando esté **depoturnos.com.ar** (depende del dominio; no se tocó):
- Vercel: agregar el dominio; `NEXT_PUBLIC_APP_URL` (Production; arma las URLs de vuelta del pago en `actions/payment.ts`) → `https://depoturnos.com.ar`; `MP_REDIRECT_URI` → `https://depoturnos.com.ar/api/mp/oauth/callback` (y registrarla en la app de Mercado Pago).
- Mercado Pago: nombre de la aplicación (lo ven los dueños al conectar la cuenta) y la URL del webhook, que se carga en el panel de MP (Orders no lleva `notification_url` por orden).
- Supabase Auth: Site URL y Redirect URLs; plantillas de mail (asunto/remitente si dicen Turnazo) y remitente SMTP.
- Vault: `refund_retry_url` y `push_send_url` (hoy `turnazo-chi.vercel.app`).
- `VAPID_SUBJECT` (`mailto:admin@turnazo.app`) → un mail del dominio nuevo.
- El link de las historias y de Mi turno usa el host del pedido: con el dominio nuevo sale solo.

## De noche, la lista pasa sola a mañana (rama `marca`, 2026-11-26)

- Regla (`noRoomLeftToday` en `lib/free-slots.ts`): hoy ya no hay lugar si no queda ningún turno libre que empiece dentro de 30 minutos o más (`LATE_MINUTES`). Así cubre los dos casos: no queda nada, o falta poco para cerrar y lo único libre empieza enseguida. No depende de una hora fija: sirve igual para canchas que cierran a las 23:00 o a las 02:00.
- Sin `?fecha=`: el inicio, la lista y "Lo antes posible" pasan solos a mañana (`listDaySlots`, `earliestFreeSlot`). El título dice "Hoy ya no hay lugar · Mañana, jueves 27" y el inicio pregunta "¿Jugamos mañana?".
- Fila de días (7 días, `lib/list-day.ts`) en el inicio y en la lista, igual a la del complejo. Elegir un día pone `?fecha=`; con `?fecha=` de hoy se ve hoy aunque esté vacío, que es como se vuelve a hoy. La franja elegida se mantiene al cambiar de día. Una fecha vieja, lejana o mal escrita se ignora.
- En otro día que no es hoy, "Ahora" se llama "Todo el día". Los textos dicen "con lugar mañana" o "de 20–22 el sábado 28", y la tarjeta y los turnos abren el complejo en ese día.
- La lista ya no tiene el subtítulo "Hoy · …": lo reemplaza el título del día.
- Tests: `tests/unit/list-day.test.ts` y `tests/e2e/noche.spec.ts` (lunes futuro a las 23:10, 22:40 y 21:00 con `?_now=`; contraste AA del título y los días). Para las 22:40 se usa el último turno de futmates (23:00): si futmates cambia sus horarios, ese test hay que revisarlo.

## Merge de `rediseno` a `main` — HECHO (2026-11-25)

- Merge `74a1c18` (sin squash), deploy de producción `dpl_GMm5pk9qm8F8KQJmX8dwkEoRCNwm` en READY, región **cle1**, alias `turnazo-chi.vercel.app`. Sin errores de runtime en los 15 minutos siguientes.
- Prueba de humo de solo lectura (`GET`, 9 pedidos por pantalla desde Argentina, mediana hasta el primer byte; agenda y panel con el dueño de prueba). Todas 200 y con su contenido nuevo:

| Pantalla | Antes del merge (gru1, versión vieja) | Después (cle1, rediseño) |
|---|---|---|
| Inicio | 562 ms | 521 ms |
| Inicio pádel (ahora con los complejos abajo) | 542 ms | 431 ms |
| Inicio fútbol (ahora con chips de formato) | 279 ms | 375 ms |
| Lista | 428 ms | 369 ms |
| Complejo | 762 ms | 339 ms |
| Agenda | 1218 ms | 523 ms |
| Complejo en el panel | 649 ms | 499 ms |
| Cancha nueva | 607 ms | 610 ms |

  El inicio ahora calcula los turnos libres de todos los complejos del deporte (antes solo "Lo antes posible"); aun así quedó igual o más rápido salvo "inicio fútbol", que antes no mostraba la lista.

## Antes del merge de `rediseno` a `main` (lista, 2026-11-24; mergeado el 2026-11-25)

Ramas y orden
- [x] `d27ec19` (cierre de S1) pusheado a `main` (2026-11-24). `rediseno` sale de ese commit: el merge es directo.
- [x] Orden decidido: primero `rediseno` → `main` (juntos con el revisor), después `s2-captcha`. La 022 ya está aplicada; a S2 solo le faltan las claves de Turnstile (sitio + secreta), que carga el revisor en Vercel. Al integrarlo:
  - el captcha va en el lugar reservado del pie de la hoja y de /reservar (`data-captcha-slot`);
  - `ABUSE_MESSAGES.tooMany` tiene que salir del catálogo (`bookingError("too_many_attempts").message`); hoy el catálogo reconoce el texto viejo como alias.
- [x] Merge sin squash (`74a1c18`, 2026-11-25): los 32 commits de `rediseno` quedan en `main`. `s2-captcha` sigue aparte, sin mergear.

Base de datos (es la misma para Preview y producción)
- [x] 023 (etiquetas de cancha) aplicada por el revisor; `main` no la usa, no rompe nada.
- [x] 024 (logo del club) aplicada.
- [x] 025 (corrige las políticas de la 024) aplicada (2026-11-25).
- [x] 026 (`panel_create_booking`, cargar turnos desde la agenda) aplicada por el revisor (2026-11-25); suites en verde.
- [x] 027 (localidades con centro, formato y aclaraciones de cancha) aplicada por el revisor (2026-11-25). Inicio "¿Dónde?", formatos de fútbol y aclaraciones hechos encima.
- [ ] padelmates: pin en Guaymallén (el centro de Mendoza que el mapa traía por defecto) con localidad Tunuyán. No se tocó: lo revisa Igna.
- [ ] Pendiente S5 (`p_replace_hold_token`), migración aparte: no bloquea el merge.
- [ ] Datos: futmates no tiene precio de 22:00 a 00:00 (lo carga el dueño; el panel ya lo avisa). El "Complejo Padelero Tunuyán" de prueba está aprobado y se ve en producción (inicio, "Lo antes posible", lista): **queda visible por ahora; hay que ocultarlo antes de que entren dueños reales (va con S7, base de tests separada)**.
- [ ] Antes de mergear, verificar que no queden datos de prueba: 0 reservas "E2E*" / "Audit Test*", 0 teléfonos bloqueados, cancha de prueba sin etiquetas, cobro del complejo de prueba solo "en el lugar", complejo de prueba sin logo, bucket `venue-logos` vacío, 4 canchas (sin "E2E Cancha*"). Hoy hay 16 reservas: las 14 de antes más 2 que hizo Igna en el Preview el 2026-11-25 en el complejo de prueba (una cancelada y una confirmada a las 12:30). Además futmates tiene una cancha de pádel real desde el 2026-11-25 (por eso el inicio ya no muestra "1 complejo" de pádel).

Vercel
- [x] Los deploys de Preview de `rediseno` construyen (READY hasta `dd8cb07`, el de cle1).
- [x] Funciones en cle1 (`vercel.json`), medido en el Preview (tabla en "Velocidad").
- [ ] Probar en el Preview subir un logo de más de 4,5 MB (el navegador lo achica antes) y uno WebP.
- [ ] Probar a mano en el Preview la imagen de la historia (`/panel/complejos/{id}/historia/imagen`): en Vercel lee las fuentes con fs (`outputFileTracingIncludes`) y, con un logo WebP, usa `sharp`. En local anda; en Vercel falta confirmarlo.
- [ ] Variables: el rediseño no agrega ninguna. Producción ya tiene `NEXT_PUBLIC_APP_URL` y las `MP_*`. En Preview falta `NEXT_PUBLIC_APP_URL` (el pago online no funciona ahí; no se agrega a Preview por decisión anterior).
- [ ] Los links de Mi turno, el .ics y la historia usan el host del pedido: en producción salen con el dominio final.

Cambios de comportamiento a tener presentes
- [ ] Reservar desde el complejo ahora son 3 toques con datos recordados (turno → Reservar → Confirmar).
- [ ] `/[localidad]` redirige al inicio con la localidad; los links viejos a `/tunuyan/padel` y a los complejos siguen andando.
- [ ] "Seguir en…" ya no existe (lo reemplaza la portada del inicio, que abre la búsqueda recordada).
- [ ] Turnos sin precio ya no se ofrecen como libres ("Consultá").
- [ ] `?_now=` solo funciona fuera de producción (NODE_ENV): confirmado en el código.

Calidad
- [x] `pnpm test` (402) y `pnpm test:e2e --workers=1` (167, en 8 tandas) en verde sobre la rama final (2026-11-25).
- [x] Plantilla de WhatsApp del complejo de prueba: había quedado "Test template {nombre} — settings spec" (corridas viejas de `settings.spec` guardaban ese valor como "original"). El test ahora lo detecta y restaura la del seed; quedó la del seed. Repetir si entra algo más antes del merge.
- [ ] Lint: quedan 3 errores viejos de `react-hooks/set-state-in-effect` (payment-status-panel, botón de push, guía de PWA), anteriores al rediseño. `next build` no corre lint, así que no bloquean el deploy.
- [x] CLAUDE.md actualizado (Next 16, conteo de tests, migraciones hasta la 025 aplicadas, regla de migraciones).
