# 7. Revisión de migraciones pendientes (efectos, dependencias, recuperación)

Complementa el doc. 2. Revisión por **lectura del SQL** de las 8 migraciones pendientes; nada se ejecutó en un proyecto remoto.

## 7.1 Clasificación de la evidencia
| Nivel | Significado | Qué cubre hoy |
| --- | --- | --- |
| **A. Verificado en Supabase remoto** | Se consultó el historial real del proyecto | **Nada.** Ni producción ni staging se han consultado. |
| **B. Confirmado manualmente por la persona responsable** | Lo afirmó ella; no hay lectura propia | Producción tiene aplicadas las migraciones hasta `20261118000001` (27) |
| **C. Verificado solo en local** | Docker + pgTAP + `verify:install` + `verify:upgrade` | Las 36 migraciones desde cero y la actualización con datos representativos |
| **D. Sin confirmar** | Ni B ni A | `…119000001`–`05` (PR #6 abierto), `…120000001`–`03` |

Lo no confirmado se trata como **no aplicado** hasta leer `supabase_migrations.schema_migrations` (staging: `00_precheck_historial.sql`; producción: solo lectura y con tu autorización, acción 14).
Evidencia indirecta (no es verificación): la migración base `20261025000001` creó un disparador sobre `auth.users` y `…026_000006` políticas sobre `storage.objects`; si B es cierta, esos permisos funcionaron en producción. **No** prueba nada sobre disparadores en `storage.objects` ni en `auth.identities`.

## 7.2 Efectos por migración
| Migración | Qué ejecuta al aplicarse | Efecto sobre datos existentes | Riesgo / bloqueos | ¿Idempotente? |
| --- | --- | --- | --- | --- |
| `…119000001` fondos multimoneda | `ADD COLUMN` (con defecto) en `funds`, `fund_templates`, `expense_fund_allocations`; `UPDATE allocations SET fund_amount = amount`; `SET NOT NULL`; nuevo CHECK `fund_amount > 0 and (PEN ⇒ fund_amount = amount)`; tabla `expense_uncovered`; reemplaza `allocation_defaults` y el motor de imputación | Reescribe `fund_amount` de **todas** las imputaciones (identidad: no cambia importes). Los `delete from` están en el cuerpo del motor (se ejecutan al recalcular, no al migrar) | `ACCESS EXCLUSIVE` breve en `expense_fund_allocations`. El CHECK nuevo **no puede fallar**: `amount > 0` ya es restricción desde `…026_000004`. Conserva períodos históricos (no recalcula) | Sí (`if not exists`, `drop … if exists`) salvo el `ADD CONSTRAINT` (se hace `drop` previo) |
| `…119000002` RPC | `create or replace` de RPC de fondos y plantillas | Ninguno (funciones) | Cambia firmas: el **front debe ser el del PR #6** | Sí |
| `…119000003` consumo | `ADD COLUMN currency` en `period_fund_snapshots`; reemplaza `close_period` | Instantáneas históricas quedan en `PEN` (correcto) | Bajo | Sí |
| `…119000004` Dashboard | Reemplaza funciones de lectura | Ninguno | Front debe coincidir | Sí |
| `…119000005` eliminar fondo | Reemplaza función (su `delete` está dentro de la función) | Ninguno | Bajo | Sí |
| `…120000001` permisos | `REVOKE` a `anon`; `REVOKE TRUNCATE/REFERENCES/TRIGGER` a `authenticated`; revoca `EXECUTE` de funciones *trigger* a los roles de la API; cambia privilegios por defecto | Ninguno en datos | **Cualquier cliente que dependiera de `anon` sobre `public` dejaría de funcionar** (la auditoría local no halló ninguno). Es la más fácil de revertir si se guarda `\dp` antes | Sí (los `REVOKE` son repetibles) |
| `…120000002` validación de archivos | Crea 4 tablas; **instantánea** `legacy_receipts` leyendo `storage.objects`; reservas; **disparador en `storage.objects`**; **reemplaza** políticas `comprobantes_select/insert` y elimina `comprobantes_update`; disparador en `expenses` (GD010) | Comprobantes adjuntos a un gasto quedan *históricos accesibles*; objetos **sin gasto** quedan ilegibles (no se borran) | `DROP POLICY` **sin** `if exists`: falla (y revierte todo el archivo) si las políticas base no existen con esos nombres. `CREATE TRIGGER` sobre `storage.objects` **puede ser rechazado** por permisos (R-01). Sin la Edge Function, adjuntar un comprobante nuevo da GD010 (sin pérdida de datos) | **No** (`create table/function/trigger` sin `if not exists`): no reaplicar a mano; la CLI aplica cada archivo como unidad |
| `…120000003` identidad | `ADD COLUMN` en `profiles` (sin `if not exists`); `UPDATE profiles` → onboarding completado; reemplaza `handle_new_user`; bucket `avatares` (`on conflict do update`); políticas; tablas de consentimiento; gancho; **disparador en `auth.identities`** | Todas las cuentas **existentes** quedan «completadas» y `tour=skipped` (nadie ve el onboarding). Si se aplica **después** de crear usuarios de prueba, también los marca | Disparador en `auth.identities` **puede ser rechazado** (R-02) → todo el archivo revierte | **No** |
| `…120000004` límite de validaciones (Gate 2.5) | Crea `validation_attempts` (RLS, sin privilegios para el cliente) y dos funciones `SECURITY DEFINER` solo para `service_role` | Ninguno (tabla nueva, vacía) | Bajo. Depende solo de `auth.users`. La Edge Function **nueva** exige esta función: desplegar la función y migrar en el mismo lote; sin la migración, `validate-upload` responde 503 (fail-closed) | No (`create table/function`) |

## 7.3 Funciones y disparadores que cambian de comportamiento (lo que no se ve en `DROP/DELETE`)
- `handle_new_user` (alta): ahora idempotente y fija `password_set`; sigue colgando de `auth.users` (disparador de la base).
- `exigir_comprobante_validado` (GD010) y `exigir_avatar_validado`: **rechazan** escrituras de `receipt_path`/`avatar_path` sin validación. Se omiten para `session_user in ('postgres','supabase_admin')`: cargas administrativas no pasan por ellos.
- `reservar_ruta_subida` (`AFTER INSERT` en `storage.objects`): una fila de reserva por subida; un fallo aquí **deshace la subida** (fail-closed).
- `exigir_identidad_verificada` (`BEFORE INSERT` en `auth.identities`): rechaza identidades sociales sin `email_verified = true`; **un fallo aquí bloquea el alta o vinculación social**, no el correo/contraseña.
- `hook_before_user_created`: solo actúa si se **configura** en Auth (panel). Sin configurarlo no hace nada; el disparador de identidades es la segunda capa.
- `close_period` y el motor de imputación: lógica financiera reemplazada; los períodos cerrados no se recalculan.

## 7.4 Orden de aplicación y ventanas
1. (Staging, proyecto vacío) todas desde cero, en dos tandas (doc. 2.4).
2. **(Producción, futuro)** orden **estricto**: copia de seguridad → desplegar `validate-upload`, `purge-uploads` → aplicar migraciones en orden cronológico → desplegar el front → verificación. Entre la migración `…02` y el front nuevo, **subir un comprobante nuevo falla con GD010** (el front viejo no valida): ventana corta y sin pérdida de datos; el front nuevo sin migración falla al llamar RPC inexistentes. Por eso se hacen juntos, fuera de horas de uso.
3. Las `…119` solo se aplican junto con el front del PR #6; **no** aplicar `…120` sobre una base con `…119` a medias.

## 7.5 Compatibilidad con datos existentes (comprobaciones previas en **solo lectura**)
Para ejecutar, en su momento, en producción (requiere tu autorización; no se hizo):
```sql
select version from supabase_migrations.schema_migrations order by 1;                       -- qué hay realmente aplicado
select count(*) from public.expense_fund_allocations where amount <= 0;                     -- debe ser 0
select count(*) from public.expenses where receipt_path is not null;                         -- comprobantes a congelar como históricos
select count(*) from storage.objects where bucket_id = 'comprobantes';                       -- objetos totales (diferencia = huérfanos que quedarán ilegibles, sin borrarse)
select polname from pg_policy where polrelid = 'storage.objects'::regclass order by 1;       -- ¿existen comprobantes_select/insert/update/delete con esos nombres?
select count(*) from public.profiles;                                                        -- cuentas que quedarán con onboarding «completado»
```

## 7.6 Estrategia de recuperación
Las migraciones **no traen reversión**. Estrategia:
1. **Antes** de cualquier aplicación en un proyecto con datos: copia de seguridad verificada (disponibilidad de copias diarias/PITR según el plan **[VERIFICAR]**) **y** exportación de definiciones que se van a reemplazar: `pg_policies` de `storage.objects`, `\dp` de `public`, `pg_get_functiondef` de `handle_new_user`, `close_period` y las RPC de fondos.
2. Cada archivo se aplica como una unidad: **si falla, no deja cambios parciales** **[VERIFICAR en staging con un fallo provocado y controlado]**; se corrige y se reaplica.
3. Si algo falla **después** de aplicar: preferir una migración correctiva hacia adelante. Reversiones manuales posibles: `…120000001` (volver a conceder según el `\dp` guardado), `…120000002/03` (eliminar disparadores y recrear las políticas guardadas; las tablas nuevas pueden quedar). Las `…119` no se revierten tras crear datos multimoneda.
4. **Staging**: el plan es desechable; si se contamina, se recrea el proyecto. **Producción**: nunca `db reset`.
5. Prueba de ensayo en staging: provocar el fallo del disparador de `auth.identities` (p. ej. quitar el permiso en una prueba) y comprobar que `…120000003` revierte por completo.

## 7.7 Decisión pendiente (si el precheck falla)
Si `01_prueba_permisos_triggers.sql` niega un disparador, **no** se aplican las migraciones tal cual: la propuesta es dividir el disparador de plataforma en una migración propia (`…0002b` / `…0003b`) para que su rechazo no arrastre el resto, y elegir la alternativa del doc. 2.7. No se hace sin tu autorización (cambia migraciones aún no aplicadas, nunca las ya publicadas).
