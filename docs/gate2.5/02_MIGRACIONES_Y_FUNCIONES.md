# 2. Migraciones, Edge Functions y mantenimiento

## 2.1 Inventario (generado con `npm run staging:inventario`; huellas SHA-256 completas con `-- --json`)
36 migraciones en el repositorio. **Ninguna se asume aplicada remotamente**; el único dato confirmado por la persona responsable es que producción tiene aplicadas las anteriores a fondos multimoneda (hasta `20261118000001`). Lo real se verifica con `supabase/staging/00_precheck_historial.sql` (staging) y, **en lectura**, con el historial de producción cuando se autorice.

| Grupo | Migraciones | Estado en producción | En staging (proyecto nuevo) |
| --- | --- | --- | --- |
| Base | `20261025000001` … `20261118000001` (27) | Confirmadas (hasta `…118000001`) | Se aplican **todas desde cero** |
| Fondos multimoneda (PR #6) | `20261119000001` … `05` (5) | **Sin confirmar**; PR #6 abierto | Se aplican |
| Gate 1 | `20261120000001_endurecimiento_permisos` | Pendiente | Se aplica |
| Gate 2 | `20261120000002_validacion_archivos`, `20261120000003_identidad_onboarding` | Pendiente | Se aplican |
| Gate 2.5 | `20261120000004_limite_validaciones` (tabla de intentos + decisión atómica; depende solo de `auth.users`) | Pendiente | Se aplica con el lote (b) |

## 2.2 Orden exacto, dependencias y conflictos
Orden = orden cronológico del nombre de archivo (la CLI lo impone). Dependencias relevantes:
1. `…026_000006` (Storage: bucket y políticas) → necesaria para `…120000002` (reemplaza `comprobantes_select`/`insert`, elimina `comprobantes_update`).
2. `…118000001` → `…119000001..05` (multimoneda).
3. `…120000001` es independiente (solo permisos); conviene **antes** de `…02` y `…03` y **no** debe aplicarse sobre una base donde `…119` esté a medias.
4. `…120000002` → `…120000003` (`objeto_validado` y `ruta_reservada` los usan las políticas del bucket `avatares`).
5. `…120000002` exige la **Edge Function `validate-upload` desplegada** para poder adjuntar comprobantes nuevos (sin ella: GD010, sin pérdida de datos).

**Conflictos comprobados (por lectura del código):**
- Las sentencias `drop …` de las migraciones de fondos multimoneda son `drop … if exists` sobre disparadores/políticas propios y los `delete from` están **dentro de cuerpos de función** (no borran datos al aplicarse). Revisadas: `…119000001` (líneas 37, 55, 69, 132; funciones 160-161), `…119000002`, `…119000005`.
- `…120000002` y `…120000003` **eliminan y recrean** políticas de `storage.objects` con nombres propios (`comprobantes_*`, `avatares_*`): si el proyecto tuviera políticas manuales con esos nombres, chocarían (el precheck punto 7 las lista).
- `…120000002` toma una **instantánea** de los comprobantes adjuntos a gastos (`legacy_receipts`) al aplicarse: en staging (vacío) no hay filas; en producción, **debe aplicarse con los archivos existentes ya en Storage**.
- `…120000003` marca **todas las cuentas existentes** como onboarding completado: aplicado en staging **antes** de crear usuarios de prueba no afecta; si se aplicara después, hay que crear los usuarios de onboarding con posterioridad.

## 2.3 Prerrequisitos en staging (antes de la primera migración)
1. Proyecto creado y **vacío** (`00_precheck_historial.sql` → sin tablas en `public`, 0 usuarios, 0 objetos).
2. `01_prueba_permisos_triggers.sql` ejecutado: debe responder «OK» a los tres permisos (disparador en `storage.objects`, en `auth.identities`, política en `storage.objects`). **Si alguno falla, parar**: el diseño de M-01/identidades necesita una alternativa antes de aplicar nada (ver 2.7).
3. Extensiones disponibles: `pgcrypto` (ya usada por Auth), `pg_cron` y `pg_net` (para el mantenimiento programado) — verificar en el punto 4 del precheck.
4. CLI de Supabase actualizada y sesión iniciada solo en el proyecto de staging (`supabase link --project-ref <REF-STAGING>`); comprobar con `supabase projects list` que el enlace es el de staging **antes** de cualquier `db push`.
5. Copia de seguridad: en un proyecto vacío no aplica; igualmente anotar la hora y el commit.

## 2.4 Procedimiento de aplicación en staging (cuando se autorice)
1. `git rev-parse HEAD` = commit del Gate 2 (o el que se indique); árbol limpio.
2. `supabase db push --dry-run` (muestra qué se aplicaría; **no** aplica) y comparar la lista con `npm run staging:inventario` → deben coincidir las 36.
3. Aplicar en dos tandas para poder probar entre ellas: (a) `…025` a `…119000005` + `…120000001`; (b) `…120000002` y `…120000003` **después** de desplegar `validate-upload` (2.5).
4. Tras cada tanda: `select version from supabase_migrations.schema_migrations order by 1` = lista esperada; `supabase db lint`; ejecutar las pruebas pgTAP del repositorio contra staging **solo si** se hace en una base desechable (no en el proyecto compartido: las pruebas insertan usuarios fijos; usar transacciones con `ROLLBACK` o ejecutarlas en el proyecto vacío antes de sembrar datos).
5. Verificación RLS: todas las tablas de `public` con RLS (`select count(*) from pg_tables where schemaname='public' and not rowsecurity` = 0) y funciones `SECURITY DEFINER` con `search_path` fijo (mismas consultas que `verify:install`).
6. Registrar huella de cada migración aplicada vs repositorio (SHA-256 del inventario).

## 2.5 Plan de despliegue de las Edge Functions (staging)
| Función | Qué hace | JWT en la puerta | Secretos |
| --- | --- | --- | --- |
| `exchange-rate` | Cotización BCRP (ya existente) | verifica la sesión por sí misma | ninguno propio |
| `validate-upload` | Valida por contenido, registra la identidad del objeto; acción `descartar` | **verificar** (ver riesgo R-12) | usa `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` provistos por la plataforma |
| `purge-uploads` | Mantenimiento de huérfanos (solo clave de servicio) | el llamador envía la clave de servicio | idem |

Pasos: `supabase functions deploy validate-upload --project-ref <REF-STAGING>` (y `purge-uploads`, `exchange-rate`); comprobar `supabase functions list`; prueba de humo: sin sesión → 401; con sesión de prueba y archivo sintético válido → 200; inválido → 422 y objeto eliminado.
**Riesgo conocido (R-12):** los proyectos nuevos pueden emitir las claves nuevas (`sb_publishable_…` / `sb_secret_…`) además de las JWT clásicas. La puerta de las Edge Functions puede verificar JWT clásicos; `purge-uploads` compara el `Authorization` recibido con `SUPABASE_SERVICE_ROLE_KEY`. En staging hay que **comprobar** qué formato recibe la función y qué envía el cron; si la puerta rechaza la clave, desplegar con la opción de no verificar JWT en la puerta (`--no-verify-jwt`) **solo** para `purge-uploads` y mantener su comprobación interna.

## 2.6 Programación de `purge-uploads` (staging, luego producción)
- Mecanismo previsto: **Supabase Cron** (`pg_cron`) llamando con `pg_net` a la función, con la clave de servicio guardada en **Vault** (nunca en texto plano en el SQL). Frecuencia: **cada hora** (`0 * * * *`); parámetros por defecto `horas=24` (borrar subidas nunca validadas) y `dias=7` (liberar reservas huérfanas).
- Esquema de la tarea (a **verificar en staging** contra la documentación vigente antes de usar):
  `select cron.schedule('purge-uploads-horario', '0 * * * *', $$select net.http_post(url := 'https://<REF-STAGING>.supabase.co/functions/v1/purge-uploads', headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'purge_service_key'), 'Content-Type', 'application/json'), body := '{"horas":24,"dias":7}'::jsonb)$$);`
- Alternativa si `pg_cron`/`pg_net` no estuvieran disponibles en el plan: tarea programada externa (GitHub Actions con la clave como *secret* del repositorio de **staging**), o ejecución manual documentada. Decisión a tomar con evidencia del precheck.
- Verificación: ejecución manual de la función → 200 con conteos; esperar un ciclo del cron → fila en `cron.job_run_details` con estado `succeeded`; confirmar que **no** toca archivos validados/históricos/rechazados (prueba `ORF-*` adaptada).
- Observabilidad: alerta si la última ejecución exitosa tiene más de 3 horas.

## 2.7 Si fallan los permisos de disparadores en el proyecto alojado
Escenarios y alternativas (decidir **con la evidencia** de `01_prueba_permisos_triggers.sql`):
1. *Disparador en `storage.objects` no permitido*: la reserva de rutas atómica no se puede garantizar por clave primaria. Alternativas: (a) quitar el permiso `INSERT` directo de los usuarios sobre el bucket y subir **solo** a través de una Edge Function (URL de subida firmada que reserva la ruta en la misma operación); (b) mantener la política `ruta_reservada` (segunda capa, no atómica ante concurrencia) y documentar el riesgo residual. **Bloquea** declarar M-01 validado hasta elegir.
2. *Disparador en `auth.identities` no permitido*: queda solo el gancho `before_user_created`, que no cubre la vinculación automática a una cuenta existente. **Bloquea** habilitar proveedores sociales (ver doc. 3, §3.4).
