# Propuesta: suscripción de los dueños (rama `suscripcion`)

Estado: propuesta para revisar. La migración `supabase/migrations/030_suscripcion.sql` está escrita y **sin aplicar**. No hay código de la app ni variables nuevas en Vercel.

## 1. Cómo cobrar

**Recomendación: Suscripciones de Mercado Pago (preapproval) sin plan, cobradas a la cuenta de Igna con un token de plataforma propio.**

- **Token:** se usa el Access Token de producción de la **misma aplicación de MP** que ya usamos para conectar a los dueños. Esa aplicación es de la cuenta de Igna, así que su token cobra a Igna. Va en una variable nueva, `MP_PLATFORM_ACCESS_TOKEN`, distinta de los tokens OAuth de los dueños, que siguen cifrados en `mp_accounts`.
- **Alta ("Activar suscripción"):** la app hace `POST /preapproval` con:
  - `external_reference = venue_id`;
  - `payer_email` = mail del dueño;
  - `auto_recurring = { frequency: 1, frequency_type: "months", transaction_amount: price_ars, currency_id: "ARS", start_date: <fin de la prueba> }`;
  - `back_url` = `/panel/suscripcion`.
  
  Después redirige al `init_point`, donde el dueño carga la tarjeta en Mercado Pago. Nosotros no tocamos datos de tarjetas.
- **Prueba gratis con `start_date`, no con `free_trial`:** el `free_trial` de MP cuenta desde que el dueño se suscribe. La regla dice "desde que se aprueba el complejo". Con `start_date` en el fin de la prueba, MP hace el primer cobro justo ese día. Si el dueño se suscribe con la prueba ya vencida, `start_date` es "ahora" y el cobro es inmediato.
- **Mes adelantado:** MP cobra al principio de cada período.
- **Si falla un cobro:** MP reintenta solo. Nosotros contamos los 7 días de gracia en nuestra base, con `paid_until`. No dependemos de los reintentos de MP.
- **Baja y arrepentimiento:** `PUT /preapproval/{id}` con `{ status: "cancelled" }`.
- **Devolución por arrepentimiento:** `POST /v1/payments/{id}/refunds` con el token de plataforma, igual que las devoluciones de reservas, con clave de idempotencia `sub-refund-<id>`.
- **Cambio de precio:** `PUT /preapproval/{id}` con `auto_recurring.transaction_amount`. Rige desde el próximo cobro.
- **Webhook:**
  - Es la **misma ruta** `/api/mp/webhook`, con la **misma verificación de firma**: `verifyMpSignature` y `MP_WEBHOOK_SECRET`, porque es la misma aplicación de MP.
  - Se agrega un despacho por `type`:
    - `subscription_preapproval`: `GET /preapproval/{id}` → `subscription_set_preapproval(venue_id, id, status)`.
    - `subscription_authorized_payment`: `GET /authorized_payments/{id}` → `subscription_record_mp_payment(...)`, aprobado o rechazado. Es idempotente por id de pago.
  - Como en los pagos de reservas, nunca se confía en el cuerpo del aviso: siempre se consulta a MP con el token de plataforma.

**Alternativas descartadas:**
- **Links de pago mensuales (Checkout Pro):** el dueño tendría que pagar a mano cada mes, y la gracia y el vencimiento serían la regla, no la excepción.
- **Stripe:** no cobra en pesos con tarjetas argentinas de forma práctica.

**Puntos a tener en cuenta de MP:**
- El `payer_email` tiene que ser el mail con el que el dueño entra a Mercado Pago. Si no coincide, MP rechaza la autorización. En la pantalla le pedimos ese mail, con el del registro precargado.
- MP cobra su comisión sobre cada cobro de la suscripción.
- La factura (ARCA) queda fuera de este bloque.

## 2. Migración 030 (escrita, sin aplicar)

Archivo: `supabase/migrations/030_suscripcion.sql`.

- **`venue_subscriptions`:** una fila por complejo.
  - `status`: `trial`, `active`, `grace`, `expired` o `cancelled` (prueba, activa, en gracia, vencida, baja).
  - `price_ars`, con valor por defecto 50.000.
  - `trial_ends_at` y `paid_until`, que es "cubierto hasta". La prueba, los meses pagados y los regalados lo corren hacia adelante.
  - `grace_ends_at`.
  - `contracted_at`: la primera autorización online, de donde se cuenta el arrepentimiento.
  - `cancelled_at` y `cancel_reason`.
  - `mp_preapproval_id` y `mp_preapproval_status`.
  - Las marcas de los avisos de 7 y 1 días.
- **`subscription_payments`:** el historial.
  - `kind`: Mercado Pago, efectivo, transferencia, regalo o devolución.
  - `status`: aprobado, rechazado o devuelto.
  - Monto, meses y período cubierto.
  - `mp_payment_id` único, para la idempotencia.
  - Nota, quién lo cargó y `raw` (el dueño no ve `raw`).
- **`venues.billing_hidden`:** el estado de pago va **aparte** de `venues.status`.
  - Esta columna solo la escriben las funciones de la 030. Los dueños no tienen UPDATE sobre ella, porque los grants son por columna desde la 021.
  - Está en `true` si la suscripción está vencida, o dada de baja con lo cubierto ya terminado.
- **Lo público oculta un complejo si cualquiera de los dos estados lo bloquea:**
  - Se recrean `venues_public_read`, `courts_public_read`, `court_hours_public_read` y `court_prices_public_read` con `status = 'approved' AND NOT billing_hidden`.
  - Un trigger `BEFORE INSERT` en `bookings` rechaza las reservas nuevas de un complejo oculto con `venue_unavailable`. Así no hace falta reescribir `create_booking`.
  - El dueño desde su panel y el superadmin pueden seguir cargando turnos.
  - **Las reservas ya hechas no se tocan.**
- **Inicio de la prueba:** un trigger crea la fila en `trial` (2 meses) la **primera vez** que el complejo pasa a `approved`. Suspender y reactivar no reinicia la prueba.
- **Complejos ya aprobados:** al aplicar la 030 empiezan su prueba de 2 meses desde ese día. **A confirmar por Igna:** la otra opción es contarla desde `status_changed_at`.
- **Funciones:** todas escriben en `audit_log` y devuelven `{ok}` o `{error}`, como las de la 028.

  | Función | Quién la llama | Qué hace |
  |---|---|---|
  | `subscription_set_preapproval` | webhook (service_role) | Guarda la preaprobación. La primera autorización fija `contracted_at`. Volver a suscribirse saca la baja. |
  | `subscription_record_mp_payment` | webhook (service_role) | Si el cobro se aprobó: +1 mes, `active`, y vuelve a mostrar el complejo. Si se rechazó: queda en el historial y se avisa al dueño. Idempotente. |
  | `subscription_mark_refunded` | servidor (service_role) | Marca como devuelto un cobro devuelto por arrepentimiento. |
  | `owner_cancel_subscription` | dueño | Baja. No se cobra más y el complejo sigue visible hasta `paid_until`. |
  | `owner_withdraw_subscription` | dueño | Arrepentimiento, hasta 10 días desde `contracted_at`. Da de baja, recorta lo cubierto a lo que quede de la prueba y devuelve los cobros que hay que reintegrar. |
  | `superadmin_subscriptions` | superadmin | Datos para la columna "Pago" de /admin. |
  | `superadmin_subscription_credit` | superadmin | Pago manual (efectivo o transferencia) o meses regalados, de 1 a 12. Un regalo durante la prueba la alarga. |
  | `superadmin_subscription_set_price` | superadmin | Cambia el precio de un complejo. |
  | `subscription_tick` | pg_cron | Pasa los estados (ver la sección 4). |

## 3. Pantallas y avisos

**Panel del dueño, `/panel/suscripcion` (o una tarjeta "Tu suscripción" en el complejo):**
- Estado con su color: "Prueba gratis", "Activa", "Pago pendiente (en gracia)", "Vencida: tu complejo no se muestra" o "Dada de baja".
- **Prueba:** "Te quedan N días gratis (hasta el dd/mm)".
- **Activa:** "Próximo cobro: $50.000 el dd/mm".
- **En gracia:** "Si no se acredita el pago antes del dd/mm, tu complejo deja de mostrarse. Tus reservas no se tocan".
- **Botones:**
  - **Activar suscripción:** si no hay preaprobación autorizada. Pide el mail de MP y lleva al `init_point`.
  - **Dar de baja:** pide confirmación y dice "Tu complejo sigue visible hasta el dd/mm".
  - **Arrepentimiento:** solo los primeros 10 días desde `contracted_at`. Muestra cuánto se devuelve.
- Historial de pagos: fecha, medio, monto y período.
- Aviso arriba en la agenda del panel cuando está en gracia o vencida.

**/admin:**
- Columna "Pago" en la lista de complejos, con el estado y "hasta dd/mm".
- Filtro "Con problemas de pago" (gracia o vencida).
- En el detalle del complejo:
  - **Marcar pago manual:** medio, meses, monto (con el precio precargado) y nota.
  - **Regalar meses.**
  - **Cambiar precio.** Si tiene suscripción en MP, también se actualiza allá.
  - El historial de pagos.

**Avisos por push al dueño:** son tipos nuevos de `notification_outbox`. Los manda el envío de siempre, y hay que sumarlos a `buildPushPayload`.

| Tipo | Cuándo | Texto propuesto |
|---|---|---|
| `subscription_trial_7d` | 7 días antes del fin de la prueba | "Te quedan 7 días de prueba gratis en {complejo}. Activá la suscripción para seguir apareciendo." |
| `subscription_trial_1d` | 1 día antes | "Mañana termina tu prueba gratis en {complejo}." |
| `subscription_payment_failed` | MP rechazó un cobro | "No se pudo cobrar la suscripción de {complejo}. Revisá tu medio de pago en Mercado Pago." |
| `subscription_grace` | pasa a gracia | "Tu suscripción de {complejo} está impaga. Tenés hasta el dd/mm para que no deje de mostrarse." |
| `subscription_expired` | pasa a vencida | "{complejo} dejó de mostrarse en Depoturnos. Activá la suscripción para volver; tus reservas siguen en pie." |

## 4. Cron de estados

`subscription_tick()` va en **pg_cron**, todos los días a las 09:00 UTC (06:00 de Mendoza). Es SQL puro: no llama a la app ni necesita secreto, y los avisos los manda el cron de push que ya existe.

| Estado | Condición | Pasa a |
|---|---|---|
| `trial` | quedan 7 días (o 1 día) | avisa una sola vez cada uno |
| `trial` | `paid_until` pasado, con suscripción de MP autorizada | `active` (MP cobra ese día) |
| `trial` | `paid_until` pasado, sin suscripción | `expired`: se oculta y avisa |
| `active` | `paid_until` + 1 día sin cobro acreditado | `grace` (gracia hasta `paid_until` + 7 días) y avisa |
| `grace` | `grace_ends_at` pasado | `expired`: se oculta y avisa |
| `cancelled` | `paid_until` pasado | se oculta (el estado sigue en baja) |

- El día de tolerancia de `active` a `grace` es para que el webhook del cobro de ese día llegue antes de avisar un "pago fallido" que no es.
- Un pago aprobado, sea de MP o manual, saca de `grace` o `expired` en el momento, sin esperar al cron.

## 5. Qué tiene que hacer Igna a mano

**En Mercado Pago (Tus integraciones → la aplicación de Depoturnos):**
1. Copiar el **Access Token de producción** de la aplicación y pasárselo al revisor para `MP_PLATFORM_ACCESS_TOKEN`. Es el de la cuenta de Igna, que es la que cobra.
2. **Webhooks:** en la misma URL que ya está (`https://<dominio>/api/mp/webhook`), activar además el tema **"Planes y suscripciones"**. Así llegan `subscription_preapproval` y `subscription_authorized_payment`. La clave secreta sigue siendo la misma (`MP_WEBHOOK_SECRET`).
3. Para probar en Preview: crear dos **usuarios de prueba** (vendedor y comprador) y usar el Access Token de prueba del vendedor en Preview.
4. Revisar que la cuenta de Igna pueda cobrar suscripciones (datos fiscales y cuenta verificada).

**Variables nuevas:**

| Variable | Dónde | Valor |
|---|---|---|
| `MP_PLATFORM_ACCESS_TOKEN` | Production | Access Token de producción de la aplicación (cuenta de Igna) |
| `MP_PLATFORM_ACCESS_TOKEN` | Preview / local | Access Token del usuario de prueba vendedor |

Nada más. El webhook reutiliza `MP_WEBHOOK_SECRET`, el cron de estados vive en pg_cron sin secreto, y el precio vive en la base, no en una variable.

**Al aplicar la 030 (el revisor):** verificar que `cron.job` tenga `turnazo-subscription-tick` y que los complejos aprobados tengan su fila en `trial`.

## Después de aprobar esta propuesta (código, en la rama)

1. `lib/mp/subscriptions.ts`: alta, consulta, baja, cambio de monto y devolución con el token de plataforma.
2. Despacho de los tipos de suscripción en `/api/mp/webhook`.
3. Pantalla del panel y acciones (`activateSubscription`, `cancelSubscription`, `withdrawSubscription`).
4. Columna, filtro y acciones en /admin.
5. Los 5 tipos nuevos en `buildPushPayload`.
6. Lo público:
   - Sumar `.eq("billing_hidden", false)` donde se consulta con el cliente admin (`free-slots.ts` y `c/[code]/[sport]/route.ts`).
   - Agregar `venue_unavailable` a los mensajes de error de la reserva.
7. Tests:
   - Vitest de integración: las transiciones de `subscription_tick`, la idempotencia de los cobros, el arrepentimiento y el ocultamiento con reservas intactas.
   - E2E: la pantalla del dueño y las acciones del admin.
   - Prueba real en Preview con usuarios de prueba de MP.
