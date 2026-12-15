# Validación de permisos de DepoTurnos

## Separación de entornos

La 041 ya está en la base compartida. La rama requiere la 042 para usar Stock, Caja, Fijos y los avisos de Agenda. No desplegar la rama sobre 041 ni volver a ejecutar la 041 en ese proyecto.

Los scripts históricos de integración y Playwright cargan credenciales locales. Crean usuarios, cambian permisos, crean reservas y eliminan registros de prueba. No ejecutarlos desde un directorio conectado al proyecto compartido. El indicador `is_test` no aísla una base de datos.

## Validación local reproducible

Usar una copia de trabajo sin secretos y sin archivos .env, con Node 22, pnpm, Windows x64 y Chromium de Playwright. El build genera .next con una dirección de loopback. Nunca promover esos artefactos. Los ejecutables auxiliares se instalan fuera del proyecto.

```powershell
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
$tools = Join-Path $env:TEMP 'depoturnos-042'
npm install --prefix $tools --ignore-scripts --no-audit --no-fund '@embedded-postgres/windows-x64@17.12.0-beta.19' 'pg@8.23.1'
$zip = Join-Path $tools 'postgrest16.zip'
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/PostgREST/postgrest/releases/download/v16.8/postgrest-v16.8-windows-x86-64.zip' -OutFile $zip
if ((Get-FileHash $zip).Hash -ne 'e78d098287053bd4cdc81158a96028f45257210a2509e4f47828c22ac648e750') { throw 'SHA-256 incorrecto' }
Expand-Archive -LiteralPath $zip -DestinationPath $tools
$env:NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:59998'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-test'
$env:SUPABASE_SERVICE_ROLE_KEY = 'local-test'
$env:MP_TOKEN_ENCRYPTION_KEY = 'a' * 64
$env:MP_STATE_SECRET = 'a' * 64
pnpm exec tsc --noEmit --incremental false
pnpm exec eslint .
pnpm exec vitest run tests/unit
node tests/isolated/postgres.mjs
```

El último comando crea una base PostgreSQL 17 nueva en un directorio temporal, con contraseña aleatoria y acceso local. El proceso detiene el servidor al finalizar. Los archivos de la instancia temporal permanecen en el equipo. La prueba recrea roles y esquemas mínimos, simula Auth, Storage y cron, y omite la instalación de pg_net y pg_cron. No usa la URL de la base compartida. La prueba de concurrencia verifica con dos conexiones la restricción de solapamiento de reservas. La API local usa PostgREST 16.8 con una identidad ficticia. Chromium prueba el build local a 320 y 375 px. Las pruebas se detienen ante la primera falla.

## Criterios de autorización

- Agenda administra reservas y cobros de turnos. No recibe el token de cancelación. Los avisos de extras se consultan y cierran exclusivamente en el complejo autorizado.
- Stock recibe el identificador, horario y cancha de los turnos confirmados del día en Mendoza. La lista de ventas históricas requiere Caja.
- Caja recibe una proyección de turnos, pagos e inscripciones. Las consultas directas a reservas y equipos requieren Agenda y Torneos respectivamente. Caja y Excel comparten validación.
- Fijos consulta con sesión y RLS. El dueño mantiene la administración de Equipo, la configuración y las suscripciones.
- Las operaciones consultan los permisos de la sesión actual. El panel vuelve a consultar la navegación al recuperar foco, volver del historial o cada 30 segundos en primer plano. La revocación no puede retirar información ya descargada.
- Los tipos se actualizaron desde el esquema compartido hasta 041, conservando la nulabilidad de argumentos históricos. Los contratos nuevos de 042 se declararon localmente. Regenerar y comparar tras la validación de staging.

## Publicación pendiente de autorización

1. Preparar un proyecto Supabase independiente con las mismas extensiones, esquema y roles de producción, datos sintéticos y credenciales de prueba. Verificar que el Preview no use producción.
2. Comparar políticas, privilegios y definiciones de panel_sell y panel_member_names con la versión que espera 042. Guardar sus definiciones y las de las demás funciones afectadas. Verificar un respaldo restaurable.
3. Aplicar 042 una vez en staging dentro de una transacción. Actualizar la caché de PostgREST, regenerar tipos y validar la aplicación. Probar Auth real, alta y edición de Equipo, baja con sesión abierta, archivos, pagos de prueba, avisos y notificaciones. Revisar pruebas omitidas individualmente.
4. Tras la aprobación, programar una ventana con el panel restringido. Aplicar 042 en producción en una transacción, comprobar permisos y promover el código validado. La aplicación anterior pierde lecturas con 042. Evitar tráfico entre ambos pasos.
5. Verificar la versión activa, login, reservas, Caja, Excel y roles con datos de prueba autorizados. Revisar errores, tiempos de respuesta y discrepancias de importes antes de habilitar altas.

## Recuperación

Si falla la migración antes del commit, abortar la transacción. Si ya fue confirmada, restringir el panel y conservar las reservas. Preferir una corrección hacia adelante compatible con 042. Para regresar a la aplicación anterior se necesita una migración compensatoria revisada en staging que restaure las políticas, permisos y funciones capturadas antes del cambio y retire las RPC nuevas cuando no haya consumidores. Mantener los empleados deshabilitados con la versión anterior por sus controles incompletos. No ejecutar nuevamente la 041 ni restaurar una copia completa sobre reservas más recientes. El rollback de Vercel por sí solo deja el esquema incompatible.
