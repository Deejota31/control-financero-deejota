# Plan de despliegue — migraciones pendientes (Gates 1 y 2 + fondos multimoneda)

Fecha: 2026-11-20 · **Nada de esto se ha ejecutado en remoto.** Cada paso requiere autorización explícita. Producción: proyecto Supabase `etdmfawgyavkfpulenpu` (datos reales: no se resetea ni se siembra).

## 1. Inventario y orden
| # | Migración | Contenido | Depende de | Riesgo |
| --- | --- | --- | --- | --- |
| 1 | `20261119000001_fondos_multimoneda` | Moneda en fondos, tabla de imputación ampliada | `20261118000001` (ya aplicada) | Medio: altera tablas financieras; PR #6 |
| 2 | `20261119000002_fondos_multimoneda_rpc` | RPC de fondos | 1 | Medio |
| 3 | `20261119000003_fondos_multimoneda_consumo` | Motor de imputación | 1–2 | Medio |
| 4 | `20261119000004_dashboard_fondos_multimoneda` | Dashboard valorizado | 1–3 | Bajo |
| 5 | `20261119000005_eliminar_fondo_moneda` | Eliminación de fondo | 1–4 | Bajo |
| 6 | `20261120000001_endurecimiento_permisos` | Revoca privilegios sobrantes (`anon`, TRUNCATE, triggers) | ninguna | Bajo (solo permisos) |
| 7 | `20261120000002_validacion_archivos` | Tabla `validated_uploads`, disparador en `expenses`, política de lectura de Storage | 6 recomendada; **función `validate-upload` desplegada** | Medio (cambia cómo se leen los comprobantes) |
| 8 | `20261120000003_identidad_onboarding` | Columnas de onboarding, bucket `avatares`, consentimientos, gancho y disparador de identidades | 7 | Medio (marca cuentas existentes como «onboarding completado») |

Las filas 1–5 deben aplicarse **antes** que 6–8 solo por orden cronológico del repositorio; no hay dependencias de esquema entre los dos bloques (6–8 no tocan tablas financieras salvo el disparador de `expenses.receipt_path`). 6 no recorta nada que 1–5 necesiten (los privilegios de `anon` nunca se usaron).

## 2. Antes de empezar (verificaciones previas)
1. **Backup**: en Supabase → Database → Backups, tomar un respaldo manual (o `pg_dump` del proyecto) y **anotar la hora**. Descargar además el listado de objetos de Storage (`comprobantes`).
2. Línea base de datos reales (solo lectura): `select count(*), sum(amount) from expenses` (esperado 135 gastos / S/ 10 949,52 salvo cambios posteriores) y `select count(*), sum(amount) from expense_allocations` (136 / S/ 10 879,52).
3. Confirmar qué migraciones están realmente aplicadas: `select version from supabase_migrations.schema_migrations order by 1` y comparar con la tabla de arriba.
4. Confirmar que el repositorio en `main`/`develop` que se despliega es el mismo que se probó (`git rev-parse HEAD`).
5. Confirmar que no hay usuarios activos escribiendo (hogar único hoy).
6. Comprobar en el proyecto remoto que se puede crear un disparador sobre `auth.identities` (si no, ver §5).

## 3. Orden de ejecución
1. Aplicar 1–5 (fondos multimoneda) → ejecutar las comprobaciones de §4-A.
2. Aplicar 6 → §4-B.
3. **Desplegar la Edge Function `validate-upload`** (`supabase functions deploy validate-upload --project-ref etdmfawgyavkfpulenpu`) → probar con una sesión propia que responde 401 sin sesión y 422 con un archivo falso.
4. Aplicar 7 → §4-C (probar que un comprobante histórico sigue abriendo).
5. Aplicar 8 → §4-D.
6. Desplegar el front (Netlify) **después** de las migraciones (el front nuevo exige las columnas y funciones nuevas); el front antiguo seguiría funcionando con las migraciones 6 y 8, pero **no** con la 7 (subiría comprobantes sin validar → «GD010»): por eso 7 y el front nuevo se publican juntos.
7. Configuración externa de Auth (CONFIGURACION_EXTERNA_AUTH.md §6): gancho, vinculación manual, contraseña.

## 4. Pruebas posteriores (solo lectura salvo indicación)
- **A (fondos):** mismos totales de gastos e imputaciones que la línea base; `select count(*) from funds` sin cambios; el Dashboard del mes abre.
- **B (permisos):** `select has_table_privilege('anon','public.expenses','select')` = false; la app inicia sesión y lista gastos.
- **C (archivos):** abrir un gasto histórico con comprobante (URL firmada funciona); subir un comprobante nuevo (válido) y uno falso (rechazado); un usuario sin validar no descarga.
- **D (identidad):** `select count(*) from profiles where onboarding_status <> 'completed'` = 0 para las cuentas existentes; `select count(*) from households` igual que antes; iniciar sesión con el usuario real **no** muestra el onboarding ni el tour.
- Repetir `npm run audit:aislamiento` es **solo local**: nunca contra producción (el script se niega a ejecutarse contra una URL que no sea local).

## 5. Compatibilidad y puntos delicados
- **Datos históricos:** ninguna migración reescribe importes, gastos ni imputaciones. La 7 no exige validación a los comprobantes **ya adjuntos** a un gasto (siguen accesibles). La 8 marca las cuentas existentes como onboarding completado y tour omitido.
- **Con las migraciones de fondos multimoneda:** independientes en esquema. Si la 6 se aplicara antes que 1–5, las tablas nuevas de 1–5 nacen sin privilegios de `anon` (comportamiento deseado) y sus funciones no se ven afectadas.
- **Disparador sobre `auth.identities`** (migración 8): si el proyecto remoto no permite crearlo, la migración falla en esa sentencia; en ese caso se retira ese bloque y se documenta que la vinculación automática por correo queda sin la salvaguarda adicional (**bloquea la apertura del registro público**).
- **Migración 7 sin la función desplegada:** los comprobantes nuevos no se pueden adjuntar (GD010) hasta desplegarla; no hay pérdida de datos.

## 6. Recuperación
- **Antes de la migración 7/8:** son aditivas. Reversión de 8: eliminar el disparador `identities_correo_verificado`, la función `hook_before_user_created`, las tablas `user_consents` y `legal_documents`, el bucket `avatares` (vacío) y las columnas añadidas a `profiles`; restaurar `handle_new_user` a la versión de `20261029000002`. Reversión de 7: `drop trigger expenses_comprobante_validado`, restaurar la política `comprobantes_select` original (solo miembro del hogar) y eliminar `validated_uploads`.
- **Pérdida o corrupción de datos:** restaurar el respaldo tomado en §2 (Point-in-Time si el plan lo permite) y volver a la versión anterior del front en Netlify (rollback de despliegue).
- **No existe reversión automática de las migraciones 1–5** más allá del respaldo: tratarlas con el mismo cuidado que cuando se aplicaron las anteriores.

## 7. Qué NO forma parte de este despliegue
Apertura del registro (`enable_signup`), habilitación de Google/Facebook (`VITE_OAUTH_PROVIDERS`), publicación de documentos legales, SMTP propio y confirmación de correo. Cada uno tiene su propio bloqueo y autorización.
