# Candidata de rendimiento del panel

Base publicada `a2458ab`. La candidata se prueba con build optimizado y Supabase local 044. No requiere migraciones. No publicar hasta validar con el equipo.

## Checklist comercial

- [ ] Abrir Agenda con un propietario de prueba, alternar Stock, Torneos, Caja, Más y volver dos veces. Comprobar que no se reinicien el documento ni la barra.
- [ ] Repetir en iPhone y Android reales, navegador y aplicación instalada. Probar red lenta, recuperar conexión y volver desde segundo plano. Verificar el indicador inmediato y el esqueleto en esperas largas.
- [ ] Cambiar de complejo. Confirmar identidad, permisos y datos correctos tras cada cambio. Revocar un permiso a un empleado de prueba y comprobar el bloqueo con la sesión abierta.
- [ ] Revisar configuración, canchas y turnos fijos. Agregar un entrenamiento ficticio y comprobar su bloqueo de disponibilidad.
- [ ] Reservar el mismo horario desde dos sesiones de prueba. Solo una debe confirmarse. Cancelar con el enlace privado y verificar que la disponibilidad vuelva.
- [ ] Vender y deshacer un producto. Conciliar Stock, Agenda y Caja con el importe esperado. Revisar opciones de extras, sin operaciones monetarias reales.
- [ ] Abrir inscriptos, mover una dupla y verificar que la confirmación siga visible mientras se actualiza la lista.
- [ ] Antes de ampliar el piloto, medir p75 y p95 de navegación y carga inicial, INP de campo, errores y saturación en un entorno autorizado. No extrapolar datos de laboratorio a producción.

## Capacidad y alertas

Simulación local de PostgreSQL con tabla temporal, UUID de sede, estado, rango horario e índice B-tree por sede y estado. Veinte reservas diarias por sede durante 30 días. Mediana de 11 lecturas que cuentan un día de una sede. Sin RLS, joins, red ni concurrencia, con rollback. El tiempo es del filtro aislado. No certifica capacidad operativa.

| Sedes | Filas | Tiempo de ejecución |
|---:|---:|---:|
| 10 | 6.000 | 0,198 ms |
| 50 | 30.000 | 0,284 ms |
| 100 | 60.000 | 0,339 ms |
| 500 | 300.000 | 0,558 ms |
| 1.000 | 600.000 | 0,299 ms |

- **Prioridad alta antes de crecer.** Medir el límite efectivo de filas de PostgREST en las lecturas públicas de sedes y ocupación. Revisar tamaño de listas de identificadores, etiquetas de caché y cantidad de registros retornados. Un resultado truncado podría hacer aparecer libre un horario ocupado. Mantener el control transaccional.
- **Con historial largo.** Paginar ventas y torneos cuidando que los totales sigan abarcando el período completo. Vigilar el costo de completar turnos recurrentes y clases al entrar en la sección. Evaluar índices con planes de ejecución de datos representativos.
- **Con más empleados.** La revisión de permisos cada 30 segundos equivale a dos solicitudes por minuto y sesión visible, más los eventos de foco. No aumentamos ese intervalo. Medir Auth, CPU, esperas del pool y latencia de red por separado.
- **Costos.** Vigilar CPU activa, memoria aprovisionada, invocaciones y transferencia en Vercel. En Supabase controlar disco, archivos, egreso, MAU y conexiones. Revisar los paneles de uso antes de decidir aumentos de capacidad.

## Evidencia de laboratorio

Comparación de a2458ab y 1b7bd42. Next en modo producción sobre localhost, Supabase Docker con datos ficticios, misma sesión de propietario por recorrido. Navegador nuevo, modo independiente simulado con navigator.standalone. Se midió el evento de carga y la aparición del selector de contenido de cada sección después del clic, con dos vueltas Stock → Torneos → Caja → Más → Agenda. La segunda vuelta reutiliza recursos del navegador, sin guardar datos privados en una caché nueva.

| Mediana | Base | Candidata |
|---|---:|---:|
| Pixel 5 emulado, primera vuelta | 329 ms | 119 ms |
| Pixel 5 emulado, segunda vuelta | 329 ms | 114 ms |
| WebKit iPhone 13 emulado, primera vuelta | 213 ms | 164 ms |
| WebKit iPhone 13 emulado, segunda vuelta | 181 ms | 153 ms |
| Chromium limitado, primera vuelta | 371 ms | 216 ms |
| Chromium limitado, segunda vuelta | 345 ms | 179 ms |

Pixel con tres recorridos y 15 cambios de sección por vuelta. WebKit y Chromium limitado con un recorrido cada uno. Límite simulado de 120 ms, 200 kB/s de descarga, 100 kB/s de subida y CPU 4 veces más lenta en el navegador. El enlace servidor a Supabase fue local.

- Medianas de las tres aperturas de Agenda en Chromium, con navegador nuevo y servidor compartido. Carga 222 → 221 ms, TTFB 130 → 136 ms, LCP 192 → 232 ms y CLS 0 → 0. El LCP empeoró en esta muestra pequeña. El contenido inicial puede cambiar al sustituir el esqueleto por datos. Requiere medición de campo.
- JavaScript transferido según Resource Timing, suma de encodedBodySize para recursos con .js. Inicio 155.885 → 156.467 bytes y recorrido 169.907 → 170.489. Eventos de interacción observados con PerformanceObserver, mediana del máximo por sesión 16 → 16 ms. No se midió INP real.
- Se contaron solicitudes HTTP del servidor al puerto de Supabase local con diagnostics_channel de Node, desde la carga inicial hasta 300 ms después del último cambio. 112 → 75, incluidas 59 → 22 de Auth. Las otras 53 peticiones REST/RPC se mantuvieron. No son conteos de sentencias SQL. Sin precarga de datos privados, se mantienen la validación del proxy y la del servidor.
- En la apertura directa de Canchas las solicitudes pasaron de 31 a 7 en la primera muestra. Turnos fijos 19 → 7, Equipo 17 → 7, Clases 20 → 8 y Configuración 23 → 7. El mayor ahorro provino de los enlaces visibles y de evitar precargas de toda la barra.
- ESLint original, 9 importaciones innecesarias, 10 parámetros de acciones, 2 descartes por desestructuración, 1 variable de catch, 1 directiva obsoleta y 14 advertencias de pruebas. Las 37 fueron de gravedad baja. Se quitaron 3 importaciones sobrantes en los componentes modificados. No se suprimieron reglas.
- TypeScript y build correctos. ESLint sobre src y tests con 34 advertencias y cero errores. Vitest 98 casos correctos. Playwright 46 correctos incluido el inicio de sesión de prueba. El caso de compatibilidad previo a 032 no corresponde al esquema 044.

En navegación por Más y Torneos, una visita por pantalla con la barra original todavía montada, se observaron estos tiempos desde el clic hasta verificar el destino.

| Destino | Pixel 5 emulado | iPhone 13 emulado |
|---|---:|---:|
| Canchas | 122 ms | 157 ms |
| Turnos fijos | 112 ms | 155 ms |
| Equipo | 115 ms | 191 ms |
| Mi complejo | 144 ms | 256 ms |
| Clases | 113 ms | 175 ms |

El Service Worker maneja push y apertura de notificaciones, sin interceptar fetch ni persistir respuestas privadas. La tipografía sigue siendo Outfit servida por Next. No se midió la experiencia con imágenes de clientes reales ni el rendimiento de una PWA instalada físicamente.
