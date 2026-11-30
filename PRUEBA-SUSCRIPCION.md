# Prueba real de la suscripción (después del merge)

Se prueba en **producción**, solo con el **complejo de prueba**, "Complejo Padelero Tunuyán" (`b2c3d4e5-0000-0000-0000-000000000001`), entrando como `dueno@turnazo.test`.

El primer cobro es el **30/01/2027**: hoy no se cobra nada.

## Antes de empezar

1. El deploy del merge está en **READY**.
2. **Production** tiene `MP_PLATFORM_ACCESS_TOKEN` con el Access Token de **producción** de la aplicación (cuenta de Igna). El de Preview es de prueba y no sirve acá.
3. En la aplicación de MP, Webhooks: tema **"Planes y suscripciones"** activado, en la misma URL de siempre (`/api/mp/webhook`).
4. **La cuenta que paga tiene que ser otra cuenta de Mercado Pago, no la de Igna.** MP no deja que alguien se suscriba a sí mismo. Sirve la de un familiar o una cuenta personal distinta. Necesitás el **mail** de esa cuenta.

## Paso 0: cómo está ahora

| Dónde | Qué tiene que verse |
|---|---|
| Panel → Complejos → Complejo Padelero Tunuyán → **Suscripción** | Etiqueta **"Prueba gratis"** · "$50.000 por mes" · "Te quedan N días gratis (hasta el 30 de enero de 2027)" · el campo del mail con `dueno@turnazo.test` · "El primer cobro es el 30 de enero de 2027; hasta ese día no pagás nada." · botón **Activar suscripción** · botón **Dar de baja** · en Pagos: "Todavía no hay pagos." |
| /admin (lista) | En el Complejo Padelero Tunuyán: **"Prueba gratis"** · "hasta el 30/1" (sin "débito en MP") |
| /admin → el complejo → **Suscripción** | "Prueba gratis" · Precio "$50.000 por mes" · Cubierto hasta "30 de enero de 2027" · Débito en Mercado Pago "No" |

## Paso 1: suscribirse

1. En "Suscripción", borrá el mail y escribí **el mail de la cuenta de MP que paga**. Tocá **Activar suscripción**.
2. El botón dice "Abriendo Mercado Pago…" y te lleva a **mercadopago.com.ar**, a la pantalla de la suscripción: "Depoturnos · Complejo Padelero Tunuyán", **$50.000 por mes**, empezando el 30/01.
   - Si en vez de eso aparece un error en rojo en nuestra pantalla, sacale captura y pasámela.
3. Entrá con la cuenta que paga, elegí la tarjeta y confirmá.
4. MP te devuelve a nuestra pantalla de Suscripción.
   - Si todavía no llegó el aviso de MP, vas a ver: "Si confirmaste en Mercado Pago, en unos minutos la suscripción aparece activa acá."
5. Esperá 1 o 2 minutos y recargá.

| Dónde | Qué tiene que verse después de recargar |
|---|---|
| Suscripción (panel) | Sigue **"Prueba gratis"**, porque la prueba no termina hasta el 30/01 · "Te quedan N días gratis…" · **"Próximo cobro: $50.000 el 30 de enero de 2027."** · **ya no está** el formulario de Activar · botones **Dar de baja** y **Arrepentimiento** · Pagos: "Todavía no hay pagos." |
| /admin (lista) | "Prueba gratis" · "hasta el 30/1 · **débito en MP**" |
| /admin → el complejo | Débito en Mercado Pago: **"Sí"** |
| Cuenta de MP que paga → Suscripciones | La suscripción de Depoturnos, activa, con el primer cobro el 30/01 |

Si pasan más de 10 minutos y no aparece "Próximo cobro", avisame: reviso los logs de `/api/mp/webhook` y la tabla `webhook_events`.

## Paso 2: dar de baja

1. En Suscripción, tocá **Dar de baja**. Se abre una hoja que dice "No se te cobra más. Tu complejo sigue apareciendo hasta el 30 de enero de 2027…". Tocá **Sí, dar de baja**.
2. Arriba de los botones aparece: **"Listo: diste de baja la suscripción. No se te cobra más."**

| Dónde | Qué tiene que verse |
|---|---|
| Suscripción (panel, después de recargar) | Etiqueta **"Dada de baja"** · "Diste de baja la suscripción: no se te cobra más y tu complejo se muestra hasta el 30 de enero de 2027." · vuelve a aparecer **Activar suscripción** · no están "Dar de baja" ni "Arrepentimiento" |
| /admin (lista) | **"Dada de baja"** · "hasta el 30/1" (sin "débito en MP") |
| /admin → el complejo | Débito en Mercado Pago: **"No (cancelled)"** |
| Cuenta de MP que paga → Suscripciones | La de Depoturnos, **cancelada** |
| La web pública | El complejo **sigue apareciendo** y se puede reservar (lo cubierto llega hasta el 30/01) |

En vez de "Dar de baja" se puede probar **Arrepentimiento**: el mensaje es "Listo: cancelaste la suscripción." Como no hubo cobros, no se devuelve nada. Lo demás se ve igual.

## Paso 3: dejar el complejo de prueba como estaba (lo hace el revisor)

Si queda dado de baja, el 30/01 el complejo de prueba deja de mostrarse y los E2E fallan. El revisor lo vuelve a poner en prueba:

```sql
UPDATE public.venue_subscriptions
   SET status = 'trial', cancelled_at = NULL, cancel_reason = NULL,
       mp_preapproval_id = NULL, mp_preapproval_status = NULL, contracted_at = NULL
 WHERE venue_id = 'b2c3d4e5-0000-0000-0000-000000000001';
```

## Qué reviso yo después

- `webhook_events`: avisos `subscription_preapproval` con estado `processed`, uno al suscribirse y otro al dar de baja.
- `audit_log`: `subscription_checkout`, `subscription_preapproval` y `subscription_cancel`, o `subscription_withdrawal`.
- Que no haya filas en `subscription_payments`, porque no hubo cobros.
- Logs del deploy: ningún error en `[mp/subscription/…]` ni en `[subscription]`.
