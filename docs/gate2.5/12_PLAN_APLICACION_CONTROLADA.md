# 12. Plan de aplicación controlada de las 36 migraciones en staging

> **Estado: SOLO PLAN. No se ha ejecutado ninguna migración, no se ha desplegado ninguna función, no se ha habilitado OAuth ni el registro, y no se ha tocado producción.** Cada lote y cada despliegue exigen tu autorización **expresa y separada** (§0). Los comandos son para ti, en tu terminal; ningún secreto pasa por el chat.
> Fecha de redacción: 2026-11-20 · Base: commit `b331d4a` (rama `develop`) · Destino: `deejota-staging` (organización «Deejota Staging», plan Free).
> Lo que depende de la versión de Supabase o de tu cuenta se marca **[VERIFICAR]**.

## 0. Puntos de autorización (uno por uno; entre dos puntos siempre hay informe y espera)
| Punto | Qué autoriza | Qué cambia en staging | Condición previa |
| --- | --- | --- | --- |
| **P0** | Verificaciones **sin cambios**: listar el historial, `--dry-run` del lote A1, comparar SHA-256, SQL de línea base | Nada | Ref confirmado, opciones de Auth confirmadas, consulta de limpieza = 0/0/0 |
| **P1** | Lote **A1** (migraciones 1–8) | Núcleo, catálogo, fondos, gastos, motor, Storage | P0 sin hallazgos |
| **P2** | Lote **A2** (9–27) | Dashboard, plantillas, eventos, multimoneda base | A1 verificado |
| **P3** | Lote **B** (28–32) | Fondos multimoneda (PR #6) | A2 verificado |
| **P4** | Lote **C** (33) | Endurecimiento de permisos (Gate 1) | B verificado |
| **P5** | **Despliegue** de las 3 Edge Functions + pruebas de humo | Funciones alojadas (sin efecto en datos) | C verificado |
| **P6** | Lote **D** (34) | Validación de archivos, disparador en `storage.objects` | P5 verificado |
| **P7** | Lote **E** (35) | Identidad/onboarding, disparador en `auth.identities` | D verificado |
| **P8** | Lote **F** (36) | Límite de validaciones | E verificado |
| **P9** | Habilitar `pg_cron`/`pg_net` y programar `purge-uploads` | Extensiones + 1 tarea + 1 secreto en Vault | F verificado |
| **P10** | Crear usuarios y datos **sintéticos** (sin abrir el registro) | Usuarios `sint-*@example.test` | F verificado |
| **P11** | Pruebas: límite de validaciones, auditoría de aislamiento, disparadores | Crea y elimina usuarios temporales | P10 |
| **P12** | Limpieza final y rotación de claves | Elimina sintéticos | P11 |
Autorización = un mensaje tuyo que diga «Autorizo P#» tras leer el informe del paso anterior. **Una autorización no se extiende al siguiente punto.**

## 0b. Estado de P0 (2026-11-20)
**Hecho en local, sin tocar staging ni producción:**
- `supabase/staging/02_huella_esquema.sql` creado (solo lectura: un único `SELECT` sobre catálogos; sin credenciales ni referencias a entornos; orden fijado, reproducible).
- **Método de lotes validado con la CLI instalada (2.122.0)** sobre una base **desechable local** (`gd_lote_tmp`; no la de desarrollo): evidencia en §7.5.
- `scripts/staging/p0-solo-lectura.mjs`: ejecuta **por ti** los pasos de lectura de P0 contra staging (guardia, estado de la base, Auth visto desde fuera con la clave pública, inventario con SHA-256, dry-run de A1) y escribe un informe sin secretos en `qa/staging/`. No usa clave privilegiada ni tokens de administración (mínimo privilegio; las migraciones solo necesitan la cadena de conexión del proyecto). Cada consulta pasa por un filtro de solo lectura. Ensayado en local y probado en `npm run staging:controles`.
**Pendiente (solo tú puedes hacerlo; P0 está condicionado a ello):** confirmar el *ref*, la consulta de limpieza (0, 0, 0) y la configuración de Auth (campos en `ANEXO_RESULTADOS_STAGING.md`) y ejecutar el script contra staging con tus variables de proceso (§7.1). Hasta entonces **no hay informe de P0 sobre staging**.

## 0c. Revisión de seguridad del script de P0 (hecha antes de ejecutarlo)
| Aspecto | Hallazgo y corrección |
| --- | --- |
| ¿Solo lectura el SQL? | **Doble barrera:** (1) filtro `exigirSoloLectura` (una sola sentencia SELECT/WITH, sin verbos de escritura/DDL/permisos/transacciones; 24 pruebas); (2) **el servidor impone solo lectura**: cada sesión empieza con `set default_transaction_read_only = on`. Probado en local: `create table` e `insert` **fallan en el servidor** y no queda ningún objeto |
| ¿Puede modificar historial, Auth, Storage o la base? | **Historial:** solo se consulta; el `dry-run` y `migration list` no crean la tabla ni objetos (probado). **Auth:** únicamente un GET a `/auth/v1/settings` con la clave pública. **Storage:** ninguna llamada. **Base:** barrera doble anterior |
| Procesos secundarios | Solo la CLI y `psql`. La CLI pasa por una **lista blanca** (`exigirCliSoloLectura`): únicamente `migration list` y `db push --dry-run`, siempre con `--db-url` y `--workdir`; rechaza `--linked`, `--project-ref`, `--include-*`, `repair`, `up`, `down`, `reset`, `fetch` y cualquier otro comando |
| Dry-run limitado a A1 | El directorio temporal contiene **solo** las 8 migraciones de A1; el script exige que la salida liste **exactamente** esas 8, en orden |
| Tokens y claves | **No** se pide ni se usa la clave privilegiada ni ningún token de administración; el entorno del proceso hijo se limpia (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY`, `STAGING_SERVICE_KEY`). Solo hace falta la cadena de conexión del proyecto de staging |
| Credenciales en pantalla/archivos | **Defecto encontrado y corregido:** la versión anterior pasaba la cadena de conexión como argumento de `psql` y un fallo habría impreso la línea de comandos (con la contraseña) en el mensaje de error. Ahora la conexión se descompone en variables `PG*` del proceso hijo, los errores se **sanean** y se cortan sin traza, y el informe pasa por `exigirSinSecretos` (se niega a escribirse si contiene la cadena, la contraseña o la clave pública). Probado: un fallo de conexión con contraseña conocida no la filtra |
| Producción | La guardia rechaza la referencia de producción siempre; el script avisa del enlace del repo (A3), comprueba que ninguna variable de entorno contenga la referencia de producción (A4) y que el directorio temporal no herede ningún enlace (E0) |
**Residual (R-22):** durante el dry-run, la cadena de conexión es un argumento de la CLI, visible para otros procesos del equipo mientras corre; no se imprime ni se guarda.

## 0d. Confirmaciones que solo se ven en el panel de staging (guía; ningún secreto)
1. **Referencia:** *Settings → General → Reference ID*; debe tener 20 caracteres y ser **distinta de `etdmfawgyavkfpulenpu`**. Anótala en `STAGING_REF`; el script la contrasta con la URL.
2. **Limpieza `0, 0, 0`:** SQL Editor (solo lectura):
```sql
select (select count(*) from pg_trigger where tgname like '!_!_prueba%' escape '!') as disparadores,
       (select count(*) from pg_proc where proname like '!_!_prueba%' escape '!') as funciones,
       (select count(*) from pg_policies where policyname like '!_!_prueba%' escape '!') as politicas;
```
   (El script P0 repite esta consulta como B3.)
3. **Auth (panel):** *Authentication → Sign In / Providers*: «Allow new users to sign up» apagado; «Allow manual linking» activado; «Allow anonymous sign-ins» apagado; «Confirm email» activado. *Email* → **Password requirements** con una opción **elegida** (minúsculas + mayúsculas + números), **mínimo 10**, **«Enable magic links and email OTP» apagado**, «Prevent use of leaked passwords» apagado (solo Pro). *Auth Hooks*: vacío. Proveedores: solo Email *Enabled*. **Pásame una captura** del panel de Email ya guardado (muestra el desplegable de requisitos y los interruptores).
4. **Desde fuera (lo comprueba P0 sin tu intervención):** `disable_signup`, proveedores habilitados y confirmación de correo.
5. **Región y organización:** región en *Settings → General* (debe ser East US, igual que producción); organización en la barra superior (Deejota Staging, Free).

## 0e. Primera ejecución de P0 en staging (2026-11-26) y defecto corregido
Todo en verde salvo **E2**: «dry-run A1: 0 migraciones listadas». Causa, **reproducida en local**: la CLI elige el formato según quién la ejecuta (JSON si detecta un agente; **texto** en una terminal normal) y el script solo leía JSON. La validación local de §7.5 se hizo bajo detección de agente y no lo mostró (error mío). Corrección: se pide siempre `--output-format json` y una salida no interpretable **falla** con su motivo (nunca se cuenta como 0). En §7.3/§7.4 la salida legible en terminal es la lista «Would push these migrations». **E2 queda pendiente de repetir.**

## 1. Inventario exacto de las 36 migraciones
Orden = orden cronológico del nombre (la CLI lo impone). SHA-256 = bytes del archivo en el repositorio en el commit `b331d4a` (se vuelven a comparar antes de cada lote, §7). «No idempotente» = sentencias que fallarían si se reaplicaran a mano; no afecta al primer aplicado. «Plataforma» = objetos de `auth`/`storage` que tocan (condiciona permisos).
**Dependencias:** cada migración depende de la cadena anterior (se aplican en orden). Dependencias **reales** destacadas: #34 depende de #8 (bucket y políticas `comprobantes_*`) y de #6 (`expenses`); #35 depende de #34 (`objeto_validado`, `ruta_reservada`); #28–#32 dependen de #27; #36 solo depende de `auth.users`; las funciones `validate-upload`/`purge-uploads` dependen de #34 y #36. **Efectos** detallados de las migraciones nuevas: `07_REVISION_MIGRACIONES.md` §7.2.

| # | Lote | Versión | Nombre | Área | Objetos creados | No idempotente | Plataforma | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | A1 | `20261025000001` | base_hogar_perfil | Núcleo / Auth | 12 | 3 tabla, 2 funcion, 1 disparador, 5 politica, 1 indice | auth.users | `290ec58e34a67d0d4e7775f6b39987e0c119e5442fef56b4818a853034d74046` |
| 2 | A1 | `20261025000002` | perfil_validaciones | Núcleo | 2 | 1 funcion, 1 disparador | — | `c7bd1fb75e6d55ac31a3deb69914c12446f9112dce7dfcec94d3026e738c442c` |
| 3 | A1 | `20261026000001` | identidad | Núcleo | 4 | 2 funcion, 1 disparador, 3 columna, 1 politica | — | `adb305b07c9c9328db2f4ec06725b897b195a5ae13131825716ff02421c50ad8` |
| 4 | A1 | `20261026000002` | catalogo | Catálogo | 11 | 4 tabla, 5 funcion, 2 disparador, 4 politica, 6 indice | — | `3a30ccc3ad5e9e9e9a3183a8cbc9e8aa0edf0489d6bbd9d64b66dc289efa5b6c` |
| 5 | A1 | `20261026000003` | periodos_fondos | Fondos | 11 | 6 tabla, 3 disparador, 1 politica, 4 indice | — | `8f5732f30d7a6b8db1b92dc7840ed5bcd7df0f4008c692596f777d33156217a0` |
| 6 | A1 | `20261026000004` | gastos | Gastos | 12 | 7 tabla, 2 funcion, 5 disparador, 6 politica, 14 indice | auth.users | `d9eac21613315fd3398a27dc279be3c84410ab870795d70e5c759ac45f657752` |
| 7 | A1 | `20261026000005` | motor_asignacion | Fondos (motor) | 12 | 21 funcion | — | `82cd8f9f96f82af164d19807ab1a76cd0d545409b8fde998ef1724b5ac8351af` |
| 8 | A1 | `20261026000006` | storage_y_alta | Storage | 6 | 1 funcion, 4 politica | storage.buckets, storage.objects | `937e681e58ce3daac8dd1755f9b08af1e0f548dd62f85ecb20967f519f13d6fa` |
| 9 | A2 | `20261027000001` | agregaciones_y_limpieza | Dashboard | 8 | 1 tabla, 5 funcion, 1 politica, 1 indice | — | `475f9fffed5d169ab76e887b08ad8b82c622d35a7989f2a69a32d1d05cde62d5` |
| 10 | A2 | `20261028000001` | dashboard_panel | Dashboard | 1 | 1 funcion | — | `c9936e8a1193c72ebd6eab9b290794a611807749b9f34decf3ad898188dde858` |
| 11 | A2 | `20261029000001` | catalogo_color_hex | Catálogo | 0 | 4 columna | — | `b5e20c9fffeb640de66f0cfd7e1cf96375f42eb5e20dd9a705524f64b4779e0c` |
| 12 | A2 | `20261029000002` | alta_sin_datos_iniciales | Onboarding/Auth (alta) | 1 | sí (idempotente) | — | `a68a16dc110b55a792977711c44f212cc315c89734634aff2d125e9de8f4bd59` |
| 13 | A2 | `20261029000003` | eliminar_fondo | Fondos | 1 | 1 funcion | — | `597f991f16c486aa51b5728115e9f8fef7ca0057edd6566935e4fb19590ea415` |
| 14 | A2 | `20261030000001` | iconos_ampliados | Catálogo | 1 | sí (idempotente) | — | `58011c6d79dcc83ae8f3613956d99d2944c7778254af378b22e75b7f03e23290` |
| 15 | A2 | `20261031000001` | vista_previa_fondos | Fondos | 2 | 2 funcion | — | `371ef02ebd14046a8899b3eb49cda44717bbfffa1e6844063067013c306944e7` |
| 16 | A2 | `20261031000002` | colores_subcategorias_y_fondos | Catálogo | 1 | 2 columna | — | `fa958c431c218933c6552784f9ea21c4a847bc858ab8684363cadc0962c45a6d` |
| 17 | A2 | `20261031000003` | dashboard_analisis | Dashboard | 1 | 1 funcion | — | `5f16241029be35ade870e855682bebce36b7020b438b858cf53f04e6015a2de0` |
| 18 | A2 | `20261031000004` | filtros_agrupados | Dashboard | 1 | 1 funcion | — | `44fb7d49922e3df56cbb3fa4a57c28c49f3dcde6ba09f1e9e5728e75a967c28c` |
| 19 | A2 | `20261101000001` | fondos_por_periodo | Fondos | 12 | 8 tabla, 1 disparador, 3 columna, 1 politica, 4 indice | — | `ec1278d5a886b48e877f683e42d514233cf725fcc1908fcefe1663b552447130` |
| 20 | A2 | `20261101000002` | dashboard_fondos_por_periodo | Dashboard | 1 | sí (idempotente) | — | `1054f78966c58dbefd8cd4a516c13349034df2f3546099e670c1617b2df7b420` |
| 21 | A2 | `20261101000003` | planificacion_continuidad | Planificación | 2 | sí (idempotente) | — | `c3cc54312848c6fc58850824ed6d402617e25d1369799aa75296c9d2ab626da0` |
| 22 | A2 | `20261102000001` | plantillas | Plantillas | 12 | 3 tabla, 2 funcion, 2 disparador, 2 columna, 5 politica, 4 indice | — | `f5a195be448e77e657bfea6622819b81d19b2322b346a6bd13da7380f26779ec` |
| 23 | A2 | `20261102000002` | plantillas_gestor | Plantillas | 2 | 1 funcion, 1 columna | — | `293e5ca5f115fcb6ed721c6b91864c86c01473f27f561fe5b186f5e9d080e11f` |
| 24 | A2 | `20261103000001` | catalogo_crear_atomico | Catálogo | 2 | 2 funcion | — | `4f4c0b4d9773c74d0fd1a5e9f1480fa96aa9ef5b79286123b1fb76e10dcb1004` |
| 25 | A2 | `20261116000001` | sugerencias_descripciones | Descripciones | 9 | 1 tabla, 5 funcion, 2 disparador, 1 politica | — | `4562ebc14447c344cb07cb56d29c52ca34ababcf51d8ffdda587f10a8d00eef4` |
| 26 | A2 | `20261116000002` | eventos | Eventos | 12 | 3 tabla, 7 funcion, 6 disparador, 4 columna, 3 politica, 5 indice | auth.users | `cda6cdcd8d7211cde0d7d62e5ef62484e2f9fff21487e7ae442f5854f9a99e22` |
| 27 | A2 | `20261118000001` | multimoneda | Multimoneda | 12 | sí (idempotente) | — | `5d949c423f59863ab1896f983d1f3603bede14be7c1abc4cc943f6910e6339ea` |
| 28 | B | `20261119000001` | fondos_multimoneda | Fondos multimoneda | 12 | sí (idempotente) | — | `2e8366111cce5e1b53d216b5293f0e32c4e6749f1b43323e24e9f79f87b6197d` |
| 29 | B | `20261119000002` | fondos_multimoneda_rpc | Fondos multimoneda | 4 | sí (idempotente) | — | `ccdbc3c0a751e909b36b55faf2f95fc5bed9fadcf43156f311c6aab6aa3ba5eb` |
| 30 | B | `20261119000003` | fondos_multimoneda_consumo | Fondos multimoneda | 4 | sí (idempotente) | — | `359307f63bcebf75796ec134f6c46e0fa47ae1d88ca576cd29d146c503e164e8` |
| 31 | B | `20261119000004` | dashboard_fondos_multimoneda | Fondos multimoneda | 3 | sí (idempotente) | — | `9355bf5f9f5fdb768c1bfd10ceb49e150bba8832dbb7a898d0d8afb063c01303` |
| 32 | B | `20261119000005` | eliminar_fondo_moneda | Fondos multimoneda | 1 | sí (idempotente) | — | `4071628ce3bce3bd0ded14745678f33046ba29667f1587eb097f4507d8c7054e` |
| 33 | C | `20261120000001` | endurecimiento_permisos | Seguridad | 0 | sí (idempotente) | — | `06d1dbb83e73e63070fb0cb77ecc3175a0155b3302c2b3e3764251cf1f7558ab` |
| 34 | D | `20261120000002` | validacion_archivos | Storage / Seguridad (M-01) | 12 | 4 tabla, 7 funcion, 2 disparador, 5 politica, 5 indice | auth.users, storage.objects | `cbd4f47712c5f3b275eae774f424b3791669ec91c7db1f5b2dad0b88278cc9f5` |
| 35 | E | `20261120000003` | identidad_onboarding | Auth / Onboarding | 12 | 2 tabla, 10 funcion, 3 disparador, 6 columna, 5 politica, 1 indice | storage.buckets, storage.objects, auth.users, auth.identities, supabase_auth_admin | `e83ee348e629d7982208cd02542a155e4fec7e6783cad477e7469ab459371794` |
| 36 | F | `20261120000004` | limite_validaciones | Rate limiting | 4 | 1 tabla, 2 funcion, 1 indice | auth.users | `a954deea692f5de73dc27de2533d6f2753f66b4282e72cbc2e4aa4d01ed37427` |

## 2. Lotes (orden cronológico intacto; cada lote es acumulativo y termina en un punto verificable)
| Lote | Migraciones | Por qué ahí | Riesgo principal |
| --- | --- | --- | --- |
| **A1** | 1–8 (`20261025000001` … `20261026000006`) | Núcleo: hogar, perfil, identidad, catálogo, períodos/fondos, gastos, motor de imputación y **Storage** (bucket `comprobantes`, políticas). Es lo primero que toca la plataforma: disparador en `auth.users` (#1) e `insert` en `storage.buckets` (#8) | Permisos de plataforma (#1, #8) |
| **A2** | 9–27 (`…27000001` … `20261118000001`) | Dashboard, plantillas, eventos y multimoneda base. Sin plataforma | Bajo (SQL de aplicación) |
| **B** | 28–32 (`20261119000001` … `…05`) | **Fondos multimoneda (PR #6)**. Altera tablas financieras (vacías en staging) | Bajo en staging; en producción es el que exige copia de seguridad |
| **C** | 33 (`20261120000001`) | **Seguridad (Gate 1)**: recorta privilegios y fija los privilegios por defecto **antes** de que nazcan las tablas de D–F | Que algo dependa de `anon` (la auditoría local no halló nada) |
| *(P5)* | — | **Despliegue de funciones** entre C y D (reproduce el orden de producción: funciones → migraciones → front) | R-12 (claves nuevas) |
| **D** | 34 (`20261120000002`) | **Storage / M-01**: tablas de validación, reservas, **disparador en `storage.objects`**, políticas nuevas | Permiso del disparador y `DROP POLICY` sin `if exists` |
| **E** | 35 (`20261120000003`) | **Auth/onboarding**: columnas de perfil, bucket `avatares`, consentimientos, gancho y **disparador en `auth.identities`** | Permiso del disparador; `ADD COLUMN` sin `if not exists` |
| **F** | 36 (`20261120000004`) | **Rate limiting** (límite de validaciones) | Bajo |
Los lotes **no** se pueden reordenar (E necesita D; D necesita A1; B necesita A2). No se mezclan lotes en un mismo `push`.

## 3. Identificación por área
| Área | Migraciones |
| --- | --- |
| Fondos multimoneda | 27 (multimoneda base), **28–32** (motor, RPC, consumo, Dashboard, eliminación) |
| Seguridad | **33** (privilegios) y, en el sentido de M-01, **34** |
| Storage | 8 (bucket `comprobantes`), **34** (validación, reservas, disparador, políticas), 35 (bucket `avatares`) |
| Auth | 1 (`on_auth_user_created`), 12 (alta sin datos iniciales), **35** (gancho + disparador de identidades) |
| Onboarding | 12, **35** (estado, tour, foto, consentimientos) |
| Rate limiting | **36** (`validation_attempts`, decisión atómica, purga) |
| Resto (catálogo, dashboard, plantillas, eventos, descripciones, planificación) | 2–7, 9–11, 13–26 |

## 4. Operaciones no idempotentes y posibles fallos por permisos
- **25 de 36** migraciones tienen alguna sentencia no idempotente (columna «No idempotente» del §1). Consecuencia: **no se reaplican a mano**; la CLI registra cada versión en `supabase_migrations.schema_migrations` al terminarla.
- **Atomicidad:** cada archivo se envía como una unidad; si falla, **no debería dejar cambios parciales** **[VERIFICAR en staging: el lote A1 incluye un ensayo de fallo controlado, §9]**. Si esto resultara falso en algún caso, se trata como parada obligatoria (§18).
- **Permisos de plataforma, con su evidencia:**
| Migración | Operación de plataforma | Evidencia actual | Si falla |
| --- | --- | --- | --- |
| #1 | `create trigger on_auth_user_created … on auth.users` | Prueba `01` **no** lo cubrió; solo la evidencia indirecta de producción (declarada por ti) | Detener en A1: nada se aplica (es la primera). Plan alterno: alta por función propia, decidir contigo |
| #8 | `insert into storage.buckets` y políticas en `storage.objects` | Políticas en `storage.objects`: **OK en `01`**. `insert` en `buckets`: no probado | Se detiene A1 |
| #34 | `create trigger … on storage.objects` | **OK en `01`** | Detener D (revierte el archivo). Alternativa del doc. 2.7 |
| #34 | `drop policy comprobantes_select/update/insert` (sin `if exists`) | Dependen de #8 aplicada tal cual | Falla y revierte; indica que #8 no dejó esas políticas |
| #35 | `create trigger … on auth.identities`; `grant execute … to supabase_auth_admin` | **OK en `01`** (el disparador); el `grant` no se probó | Detener E (revierte); proveedores sociales siguen bloqueados |
| #35 | Gancho `before_user_created` | Se **configura en el panel** después de aplicar; no es SQL | — |
- **Notas de entorno:** el Postgres alojado es 17.12 (local 17.11). Los esquemas `auth`/`storage` pueden diferir en detalles de versión: por eso se compara la **huella de esquema** (§8) con la referencia local.

## 5. Validación previa de que el proyecto es exclusivamente staging
Se ejecuta **antes de cada lote** (P0 la hace por primera vez). En tu PowerShell, con las variables ya definidas (§7):
```powershell
$prod = 'etdmfawgyavkfpulenpu'
if (-not $env:STAGING_REF -or -not $env:STAGING_DB_URL)            { throw 'FALTAN VARIABLES' }
if ($env:STAGING_REF -eq $prod -or $env:STAGING_DB_URL -match $prod) { throw 'DESTINO = PRODUCCIÓN: DETENER' }
if ($env:STAGING_DB_URL -notmatch $env:STAGING_REF)                 { throw 'LA CADENA NO ES DEL REF DE STAGING' }
if (Test-Path supabase/.temp/project-ref) { Write-Warning "El repo está ENLAZADO a $((Get-Content supabase/.temp/project-ref)): ningún comando sin destino explícito; nunca --linked" }
'Destino validado: solo staging'
```
Y, **dentro de la base** (consulta de solo lectura que debe coincidir con lo esperado en ese punto del plan; una conexión por error a producción lo delataría porque allí hay usuarios y datos):
```sql
select current_database() as base,
       (select count(*) from auth.users)            as usuarios,          -- esperado 0 hasta P10
       (select count(*) from information_schema.tables where table_schema = 'public') as tablas_public,
       (select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations) as historial; -- falla si aún no existe: normal antes de A1
```
Además: el `ref` de la URL del panel de staging ≠ `etdmfawgyavkfpulenpu`; `npm run staging:inventario` y `node scripts/staging/verificar-entorno.mjs <archivo>` sin ✘.

## 6. Comprobación del historial existente
- Hoy: **sin historial** (`00`: «existe historial de migraciones = false»; 0 tablas, 0 usuarios, 0 objetos).
- Antes de cada lote: `npx supabase migration list --db-url "$env:STAGING_DB_URL"` debe mostrar **exactamente** las versiones de los lotes ya autorizados en la columna *Remote*, y las del lote a aplicar solo en *Local*. Cualquier otra cosa → **parar** (§18).
- Nunca se usa `--include-all` (podría reaplicar versiones intermedias).

## 7. Comandos exactos (herramientas oficiales de Supabase CLI)
La CLI **no** permite aplicar «hasta una versión», y `db push` aplica **todo** lo pendiente. Para aplicar lote a lote sin tocar el repositorio se arma un **directorio de trabajo temporal fuera del repo** con las migraciones **acumuladas hasta el tope del lote**; las ya registradas en el historial se omiten y solo se aplica el lote. La CLI admite `--workdir`, `--db-url`, `--dry-run` y `--skip-vault` (comprobado con `--help` en la versión instalada, 2.122.0).

**7.1 Preparación de la sesión (una vez; secretos solo en variables de proceso de TU terminal, nunca en el chat ni en archivos)**
```powershell
# 1) Evitar que el historial de PowerShell guarde la cadena con la contraseña
Set-PSReadLineOption -HistorySaveStyle SaveNothing
# 2) Variables (pegar tus valores reales; NO pasarlos por el chat)
$env:STAGING_REF    = '<REF-STAGING>'
$env:STAGING_DB_URL = '<cadena de conexión de staging, con la contraseña codificada en porcentaje>'
$env:CONFIRMO_STAGING = 'si-es-staging'
```
Cadena de conexión **[VERIFICAR en Settings → Database → Connection string]**: los proyectos Free pueden tener la conexión directa solo por IPv6; si tu red no la soporta, usa el **pooler en modo sesión (puerto 5432)** con usuario `postgres.<REF-STAGING>`. **No** uses el modo transacción (6543) para migraciones. La contraseña debe ir codificada en porcentaje (`@` → `%40`, etc.).

**7.2 Armar el directorio del lote** (tope = última versión del lote: A1 `20261026000006`, A2 `20261118000001`, B `20261119000005`, C `20261120000001`, D `20261120000002`, E `20261120000003`, F `20261120000004`)
```powershell
$tope = '20261026000006'            # ← cambia según el lote
$d = Join-Path $env:TEMP 'deejota-lote'
Remove-Item -Recurse -Force $d -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$d\supabase\migrations" | Out-Null
Copy-Item supabase\config.toml "$d\supabase\"
Get-ChildItem supabase\migrations\*.sql | Where-Object { $_.Name.Substring(0,14) -le $tope } | Copy-Item -Destination "$d\supabase\migrations"
(Get-ChildItem "$d\supabase\migrations").Count        # = nº de la última migración del lote (A1 8, A2 27, B 32, C 33, D 34, E 35, F 36)
Get-FileHash -Algorithm SHA256 "$d\supabase\migrations\*.sql" | ForEach-Object { "$($_.Hash.ToLower())  $(Split-Path $_.Path -Leaf)" }
```
Comparar cada línea con la columna SHA-256 de §1 (si el archivo de tu disco difiere por saltos de línea, la comparación válida es la de `git hash-object`; **cualquier diferencia no explicada → parar**).

**7.3 Comprobaciones previas (P0 y antes de cada lote)**
```powershell
<bloque de validación de §5>
npx supabase migration list --db-url "$env:STAGING_DB_URL" --workdir $d
npx supabase db push --db-url "$env:STAGING_DB_URL" --workdir $d --skip-vault --dry-run
```
El `--dry-run` **no aplica nada** y debe listar **solo** las migraciones del lote.

**7.4 Aplicación (solo tras «Autorizo P#»)**
```powershell
npx supabase db push --db-url "$env:STAGING_DB_URL" --workdir $d --skip-vault
npx supabase migration list --db-url "$env:STAGING_DB_URL" --workdir $d      # Local y Remote iguales hasta el tope
```
No se usan: `--linked`, `--project-ref` con la referencia de producción, `--include-all`, `--include-seed`, `--include-roles`, `db reset`.

**7.5 Evidencia del método (ejecutada en local el 2026-11-20 con `supabase` 2.122.0, sobre una base desechable con los esquemas de plataforma, sin historial, `--db-url`, `--workdir` temporal y `--skip-vault`)**
| Comprobación pedida | Resultado |
| --- | --- |
| La CLI reconoce solo las migraciones del lote autorizado | En los 7 lotes, el `--dry-run` listó **exactamente** las del lote (A1 8 · A2 19 · B 5 · C 1 · D 1 · E 1 · F 1) y ninguna de lotes futuros, porque el directorio solo contiene hasta el tope del lote |
| `--dry-run` muestra exactamente los archivos esperados | Sí, en los 7 lotes: coincidencia exacta de nombres y orden. Formato: una línea JSON (`{"upToDate":false,"dryRun":true,"migrations":[…]}`) más el texto «Would push these migrations»; el script la lee como JSON |
| Historial consistente entre lotes | Tras cada lote, `supabase_migrations.schema_migrations` = exactamente las versiones hasta el tope (8, 27, 32, 33, 34, 35, 36) |
| No hace falta reparar el historial | **Ninguna** reparación en toda la secuencia; `migration list` correcto tras cada lote |
| Efectos secundarios del dry-run y de `migration list` | **Ninguno**: no crean la tabla de historial ni objetos de aplicación en una base sin historial |
| SHA-256 de los archivos copiados | Idénticos a los del repositorio en los 7 lotes |
| Resultado final | Huella de esquema **idéntica** a la referencia (41 tablas, 463 columnas, 92 funciones, 60 políticas, 61 disparadores, 0/0/0, 2 buckets) |
| Directorio **no** acumulativo (faltan migraciones ya aplicadas) | La CLI **se niega**: `DbPushMissingLocalError: Remote migration versions not found in local migrations directory` (y sugiere reparar el historial: **no se hace nunca**). Por eso los directorios son **siempre acumulativos hasta el tope** |
| Todo ya aplicado | `{"upToDate":true,…,"migrations":[]}` («Local database is up to date») |
| Atomicidad por archivo | Una migración con una sentencia válida (crear tabla) y otra inválida (`1/0`) → código 1, la tabla **no** existe y la versión **no** se registró; las tablas existentes quedaron intactas |
**Dos hechos que cambian el plan, observados en esa prueba:** (1) un **lote no es atómico**: al aplicar varias migraciones, las anteriores a la que falla **quedan aplicadas y registradas**; la CLI se detiene en la que falla. Por eso se aplican lotes pequeños y la recuperación se razona **por archivo**, no «por lote». (2) `db push` y `migration list` con `--db-url` **no necesitan inicio de sesión ni token de administración**: basta la cadena de conexión del proyecto de staging (conexión limitada a un proyecto). El token global solo es necesario para desplegar funciones (P5).
**Límites de esta evidencia:** es en **Postgres local** (17.11); la CLI es la misma, pero el servidor alojado (17.12), el pooler y los permisos de plataforma pueden comportarse distinto. Se repite en vivo: P0 (dry-run de A1 sobre la base real vacía) y cada lote (dry-run antes, historial después). **Ensayo opcional en staging** de la atomicidad (§9.2) con tu autorización.
**Alternativa si en staging algo difiriera:** aplicar archivo por archivo con un directorio que contenga solo hasta cada versión (la misma técnica, un archivo por paso), a costa de más pasos; o usar `supabase migration up --db-url` (mismas propiedades, sin selección de lote). No se usa ninguna reparación de historial.

## 8. Prechecks y postchecks de cada lote
**Todas son consultas de solo lectura** para el SQL Editor de staging. **Q1** historial; **Q2** huella de esquema (se compara con la referencia local); **Q3** específica del lote.
**Q1** `select version from supabase_migrations.schema_migrations order by 1;` → exactamente las versiones hasta el tope del lote.
**Q2 (huella de esquema)** — listado completo en `supabase/staging/02_huella_esquema.sql` (**por crear con tu autorización**; el texto está en el anexo A de este documento). Referencia **local** (esquema completo tras las 36). **Comprobado:** son **idénticas** en la base de desarrollo y en una **instalación desde cero** de las 36 migraciones en una base desechable (2026-11-20), así que la referencia no arrastra deriva de la base local:
| Huella | Cuántos | MD5 |
| --- | --- | --- |
| tablas `public` | 41 | `539bfa077dd325b6b61c946d5c89fef5` |
| columnas `public` | 463 | `7ca0f8009a5e012b1a20609232e4bf93` |
| funciones `public` | 92 | `5a0896ee627f507633b460a46dc275e1` |
| políticas `public`+`storage` | 60 | `cbefe31d043c481531393d3e82202e24` |
| disparadores (public, `storage.objects`, `auth.users`, `auth.identities`) | 61 | `cd8fb32f7d87aeca5c39d23758f73840` |
| tablas `public` sin RLS / `SECURITY DEFINER` sin `search_path` / privilegios de `anon` | 0 / 0 / 0 | — |
| buckets | 2 | `dbdd144ee32fe9857b32bc16f1ce12f7` |
Las huellas **solo son comparables tras el lote F**. En lotes intermedios se comprueban: Q1, **0 tablas sin RLS**, **0 `SECURITY DEFINER` sin `search_path`** y los objetos de Q3. Si tras F alguna huella difiere: se listan los nombres de ambos lados y se explica la diferencia (p. ej. disparadores o políticas de plataforma que solo existan en el servicio alojado); **una diferencia no explicada obliga a parar** (§18).

**Q3 por lote**
| Lote | Prechecks (antes) | Postchecks (después) |
| --- | --- | --- |
| A1 | §5; historial vacío; 0 tablas; 0 usuarios | Q1 = 8 versiones; existen `households`, `profiles`, `expenses`, `expense_fund_allocations`; trigger `on_auth_user_created` en `auth.users`; bucket `comprobantes` privado de 5 MiB; 4 políticas `comprobantes_*`; 0 tablas sin RLS |
| A2 | Q1 = 8 | Q1 = 27; 0 sin RLS; 0 `SECURITY DEFINER` sin `search_path` |
| B | Q1 = 27 | Q1 = 32; `funds.currency`, `expense_uncovered` existen; `expense_fund_allocations.fund_amount` NOT NULL |
| C | Q1 = 32 | Q1 = 33; **0 privilegios de `anon`** sobre tablas de `public`; 0 funciones *trigger* ejecutables por `authenticated` |
| D | Q1 = 33; funciones desplegadas (P5) | Q1 = 34; trigger `storage_objects_reserva_ruta` en `storage.objects` **habilitado**; políticas `comprobantes_select/insert` nuevas y **sin** `comprobantes_update`; tablas `validated_uploads`, `upload_rejections`, `legacy_receipts`, `path_reservations` (con RLS); `legacy_receipts` vacía (staging vacío) |
| E | Q1 = 34 | Q1 = 35; trigger `identities_correo_verificado` en `auth.identities` habilitado; función `hook_before_user_created` existe (gancho **aún sin configurar** en el panel); bucket `avatares`; `legal_documents` **vacía** y `user_consents` vacía |
| F | Q1 = 35 | Q1 = 36; `validation_attempts` con RLS y **sin** privilegios para `anon`/`authenticated`; funciones solo para `service_role`; **Q2 completa contra la referencia local** |

**8b. Ficha por lote** (precheck → operaciones previstas → postcheck → detención → recuperación → dependencia con el siguiente). Todos los prechecks incluyen §5, la consulta de §5 (usuarios = 0), `migration list` y `--dry-run` exacto del lote. **Una secuencia de lotes no es una transacción reversible**: cada *archivo* es atómico; cada lote no.
| Lote | Operaciones previstas | Postcheck | Detener si… | Recuperación | Dependencia con el siguiente |
| --- | --- | --- | --- | --- | --- |
| **A1** (1–8) | 8 migraciones: tablas de hogar, perfil, identidad, catálogo, períodos, fondos, gastos, motor; **disparador en `auth.users`**; **bucket `comprobantes`** y 4 políticas | Q1 = 8; 0 sin RLS; trigger `on_auth_user_created`; bucket privado 5 MiB | #1 o #8 rechazadas por permisos; dry-run ≠ 8 archivos; historial previo no vacío | Si falla la #k, **#1…#k−1 quedan aplicadas**. Staging vacío → corregir y continuar o **recrear el proyecto** | A2 necesita todas las tablas y funciones de A1 |
| **A2** (9–27) | 19 migraciones de aplicación (dashboard, plantillas, eventos, multimoneda base): tablas, funciones, vistas; sin plataforma | Q1 = 27; 0 sin RLS; 0 `SECURITY DEFINER` sin `search_path` | Cualquier error SQL; postcheck distinto | Igual (por archivo) | B necesita #27 (multimoneda) y #19 (fondos por período) |
| **B** (28–32) | `ALTER TABLE` con columnas nuevas y relleno (`UPDATE`, 0 filas en staging), `SET NOT NULL`, nuevo `CHECK`, tabla `expense_uncovered`, RPC y Dashboard de fondos multimoneda | Q1 = 32; columnas `currency`/`fund_amount`; `expense_uncovered` con RLS | Error en cualquier `ALTER`; postcheck distinto | Por archivo; **en producción este lote exige copia de seguridad previa** (doc. 7 §7.6) | C debe ir **después** de B para cubrir las tablas multimoneda |
| **C** (33) | `REVOKE` a `anon`, recorte a `authenticated`, `REVOKE EXECUTE` de funciones *trigger*, privilegios por defecto | Q1 = 33; **0 privilegios de `anon`**; 0 funciones *trigger* ejecutables por la API | Algún objeto queda accesible para `anon`; error de permisos | **Reversible**: guardar antes `role_table_grants` y `pg_default_acl` (precheck) y volver a conceder lo guardado | D–F nacen con privilegios por defecto ya restringidos (conceden explícitamente lo que necesitan); **P5 (funciones) va antes de D** |
| **D** (34) | 4 tablas (`validated_uploads`, `upload_rejections`, `legacy_receipts`, `path_reservations`), instantánea de históricos (0 filas), **disparador en `storage.objects`**, **reemplaza** políticas `comprobantes_*`, disparador en `expenses` | Q1 = 34; trigger habilitado; políticas nuevas y sin `comprobantes_update`; 4 tablas con RLS | `DROP POLICY` falla (A1 no dejó esas políticas); permiso del disparador rechazado | Archivo atómico. Manual: eliminar disparadores/funciones y **recrear las políticas guardadas** (precheck: `pg_policies` de `storage.objects`) | E necesita `objeto_validado` y `ruta_reservada` de D |
| **E** (35) | 6 columnas en `profiles`, `UPDATE profiles` (0 filas), **reemplaza `handle_new_user`** (guardar `pg_get_functiondef` antes), bucket `avatares`, políticas, consentimientos, función del gancho, **disparador en `auth.identities`** | Q1 = 35; trigger habilitado; función del gancho existe; `legal_documents` y `user_consents` **vacías** | Permiso del disparador o del `grant` rechazado; `ADD COLUMN` choca | Archivo atómico; manual: restaurar `handle_new_user` guardada y eliminar lo nuevo | El **gancho en el panel de Auth** se configura **después** (acción manual con tu autorización, no SQL); F no depende de E pero se mantiene el orden |
| **F** (36) | Tabla `validation_attempts` (RLS, sin privilegios de cliente) y 2 funciones solo para `service_role` | Q1 = 36; privilegios mínimos; **Q2 completa** = referencia | Cualquier huella distinta sin explicación | Archivo atómico; manual: `drop function/table` de la propia migración | Habilita el límite real de `validate-upload`; P9 (cron) y P10–P11 requieren F |
| *(P5)* funciones | Despliegue de 3 funciones (sin SQL) | `functions list`; 401/403/405 de humo | Se necesita pegar un secreto fuera del panel; la puerta rechaza el JWT | Redesplegar o eliminar la función (solo staging) | D–F; el cron (P9) necesita la clave de servicio en Vault |

## 9. Plan de recuperación ante fallos
**Principio:** cada archivo es atómico; **un lote y la secuencia completa no lo son** (comprobado: al fallar una migración, las anteriores del mismo `push` permanecen aplicadas). Nada de lo que sigue asume una transacción única reversible.
1. **Fallo dentro de un archivo:** la CLI se detiene en ese archivo. Se **verifica** que no quedó nada de ese archivo (Q1 sin su versión; sus objetos no existen). Se me pasa el mensaje de error completo, **sin tocar nada más**. La causa se corrige con una **migración nueva o un cambio en el archivo aún no aplicado**, que se commitea **con tu autorización** (nunca se edita una migración ya aplicada).
2. **Ensayo de fallo controlado (opcional, en A1, con tu autorización):** antes de A1, aplicar en el directorio temporal una migración de prueba `…9999_prueba.sql` con una sentencia válida (crear una tabla `__prueba`) seguida de una inválida. Debe fallar entera: comprobar que la tabla `__prueba` **no existe** y que la versión **no** quedó en el historial. Confirma la atomicidad **[VERIFICAR]**. Solo se hace con tu autorización y en un proyecto aún vacío.
3. **Fallo por permisos de plataforma (#1, #8, #34, #35):** se detiene el lote; no hay cambios parciales de ese archivo; se decide contigo la alternativa (doc. 2.7: dividir el disparador de plataforma en migración propia o subida mediada por función).
4. **Lote aplicado pero postcheck incorrecto:** no se continúa. Staging es **desechable**: la vía normal es **eliminar el proyecto y recrearlo** (Free; sin datos que perder) y repetir desde P1; reversiones manuales solo si se acuerdan una a una.
5. **Producción nunca se recupera con estos medios:** el plan de producción (copia de seguridad, exportación de definiciones previas, ventana) está en el doc. 7 §7.6 y es un plan aparte con sus propias autorizaciones.
6. **Evidencia:** cada lote deja en `ANEXO_RESULTADOS_STAGING.md` el listado de Q1/Q2/Q3, la salida de la CLI (sin secretos), la hora y el commit.

## 10. Verificación de que ninguna operación apunta a producción
Capas independientes (todas deben cumplirse):
1. **Variables:** `STAGING_REF` ≠ `etdmfawgyavkfpulenpu` y la cadena de conexión contiene `STAGING_REF` y no contiene la referencia de producción (bloque de §5).
2. **Enlace del repositorio (CORREGIDO tras P0):** `supabase/.temp/project-ref` **existe y apunta al proyecto de PRODUCCIÓN** (enlazado el 2026-11-18; una versión anterior de este plan decía, por error mío de lectura, que estaba vacío). Es normal para desplegar producción, pero significa que **cualquier comando de la CLI lanzado desde la raíz del repositorio sin destino explícito, o con `--linked`, actuaría sobre producción**. Por eso: (a) todos los comandos de este plan llevan destino explícito (`--db-url` o `--project-ref`) **y** `--workdir` a un directorio temporal **sin** `.temp` (verificado en local: la CLI no hereda el enlace del repositorio); (b) **nunca** `--linked`; (c) no se ejecuta ningún comando de la CLI sin `--workdir` temporal; (d) **no se desenlaza** el repositorio sin tu decisión (afecta a tus despliegues de producción); si prefieres desenlazar, es un cambio local en `supabase/.temp` (no versionado) que haces tú con `supabase unlink`.
3. **Cadena explícita** en cada comando (`--db-url`); sin variables heredadas de `.env.local` (la CLI no las lee para `--db-url`).
4. **Dentro de la base:** la consulta de §5 (usuarios = 0, tablas esperadas): producción (con datos reales) no pasaría.
5. **Credenciales:** token de acceso de la CLI creado **solo** para esta sesión y revocado al terminar (§11); las claves de producción no se usan en ninguna variable.
6. **Scripts propios:** `exigirStaging` + `CONFIRMO_STAGING` + lista blanca (rechazan siempre la referencia de producción).
7. **Revisión posterior:** los *logs* de Auth/API de **producción** no muestran actividad de esta sesión (lo compruebas tú al terminar).

## 11. Configuración necesaria antes de desplegar Edge Functions (P5)
- **Sesión de la CLI:** `supabase login` crea un **token personal que da acceso a TODAS tus organizaciones, producción incluida**. Mitigación: crea un token **nuevo y exclusivo** (cuenta → *Access Tokens*), úsalo solo en esta sesión mediante `$env:SUPABASE_ACCESS_TOKEN` (no `supabase login` persistente), **pasa siempre `--project-ref <REF-STAGING>`**, valida el ref con el bloque de §5 y **revoca el token** al terminar (P12).
- **Docker:** el despliegue local usa Docker; con `--use-api` se empaqueta en el servidor (no requiere Docker). **[VERIFICAR que tu versión admite `--use-api` sin cambios de comportamiento]**.
- **Secretos de las funciones:** `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta la plataforma; **no se definen secretos propios**. Comprobar con `npx supabase secrets list --project-ref <REF-STAGING>` (muestra nombres y huellas, no valores).
- **Configuración de JWT:** `config.toml` no define `verify_jwt` por función → **verificación activada por defecto**. **R-12:** el proyecto usa claves nuevas (`sb_publishable_…`/`sb_secret_…`); las claves antiguas se retiran a principios de 2027. Hay que **medir**, no suponer: (a) ¿la puerta acepta la sesión del usuario (JWT de Auth) en `validate-upload`? (b) ¿qué contiene `SUPABASE_SERVICE_ROLE_KEY` dentro de la función y coincide con la clave que usará el cron para `purge-uploads`? Si la puerta rechaza, `validate-upload` se redespliega con `--no-verify-jwt` (la función **ya valida el JWT contra `/auth/v1/user`**); `purge-uploads` ya compara la clave internamente. **Plazo duro:** antes de que se retiren las claves antiguas habrá que adaptar el código a las claves nuevas (tarea de código aparte, con autorización).
- **`exchange-rate`:** depende de `exchange_rate_quotes` (lote A2/B) y de salida a Internet hacia el BCRP desde el servicio alojado **[VERIFICAR]**.
- **Sin cambios en el panel de Auth** hasta el lote E (el gancho se configura después).

## 12. Orden de despliegue de las funciones (las 3 reales del repositorio: `exchange-rate`, `validate-upload`, `purge-uploads`; `_shared` se empaqueta con cada una)
Se despliega **entre el lote C y el D** (reproduce el orden de producción: funciones → migraciones → front). Comandos (con las variables de §7.1 y el token de §11). **Como el repositorio está enlazado a producción (§10.2), el despliegue se hace desde un directorio temporal** con solo las funciones y `--project-ref` explícito, **nunca desde la raíz del repo**:
```powershell
<bloque de validación de §5>
$dF = Join-Path $env:TEMP 'deejota-funciones'
Remove-Item -Recurse -Force $dF -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$dF\supabase" | Out-Null
Copy-Item supabase\config.toml "$dF\supabase\"; Copy-Item -Recurse supabase\functions "$dF\supabase\functions"
npx supabase functions deploy exchange-rate  --project-ref $env:STAGING_REF --workdir $dF --use-api
npx supabase functions deploy validate-upload --project-ref $env:STAGING_REF --workdir $dF --use-api
npx supabase functions deploy purge-uploads   --project-ref $env:STAGING_REF --workdir $dF --use-api
npx supabase functions list --project-ref $env:STAGING_REF --workdir $dF
```
Pruebas de humo (sin datos): `exchange-rate` y `validate-upload` sin sesión → **401**; `validate-upload` con GET → **405**; `purge-uploads` sin la clave de servicio → **403** y con GET → **405**. **Aún no existe** `registrar_intento_validacion` (lote F): `validate-upload` **con sesión válida** respondería **503** (fail-closed): se comprobará cuando haya un usuario (P10/P11), no antes. **[VERIFICAR en P5]** que `--workdir` localiza `supabase/functions` en el directorio temporal con esta versión de la CLI (si no, se despliega desde ahí con `cd` al directorio temporal). Orden por riesgo: `exchange-rate` (ya existe en producción) → `validate-upload` → `purge-uploads`.

## 13. Validación del límite de 60 intentos por hora (tras F y P10; P11)
`node scripts/probar-limite-validaciones.mjs --destino=staging` (13 comprobaciones; exige las variables `STAGING_API_URL`, `STAGING_ANON_KEY`, `STAGING_SERVICE_KEY`, `STAGING_DB_URL`, `STAGING_REF`, `CONFIRMO_STAGING`). Criterios de tu lista, con su prueba:
| Requisito | Prueba |
| --- | --- |
| Exactitud bajo concurrencia | L01, L07 (exactamente 60) |
| Respuestas 429 y 503 | L01 (429), L11 (503 con permiso revocado) |
| `Retry-After` correcto | L01 exige ≥ 1; **adicional manual:** comparar con `3600 − (now() − min(created_at))` de la consulta de §13.1 (tolerancia ±5 s) |
| Nada procesado por encima del límite | L01, L01b (estrés: ≤ 60 procesadas) |
| Privilegios mínimos de `validation_attempts` | L08 + consulta de §13.1 |
| Imposible modificar desde el cliente | L08 (sin acceso para sesión de usuario ni `anon`) |
| Comportamiento ante fallos de PostgreSQL | L11 (503, sin procesar, se recupera al restaurar el permiso). En alojado, L11 requiere poder revocar a `service_role`: si no se puede, se documenta y se prueba otra forma de fallo |
| Sin bloqueos prolongados | **adicional:** medir la duración de L07 y consultar `pg_locks`/`pg_stat_activity` durante y después (§13.1): ningún bloqueo asesor retenido tras terminar |
| Limpieza segura de antiguos | L12 y ejecución real de `purge-uploads` (P9) sobre filas de >24 h |
**13.1 Consultas de solo lectura:**
```sql
select grantee, privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='validation_attempts' order by 1,2; -- ni anon ni authenticated
select has_function_privilege('authenticated','public.registrar_intento_validacion(uuid,text,int,int)','execute') as auth_ejecuta,
       has_function_privilege('anon','public.registrar_intento_validacion(uuid,text,int,int)','execute') as anon_ejecuta,
       has_function_privilege('service_role','public.registrar_intento_validacion(uuid,text,int,int)','execute') as servicio_ejecuta; -- false,false,true
select user_id, kind, count(*), min(created_at), max(created_at) from public.validation_attempts group by 1,2;
select count(*) as bloqueos_asesor from pg_locks where locktype = 'advisory';                                                              -- 0 al terminar
select pid, state, wait_event_type, wait_event, now()-query_start as duracion, left(query,60) from pg_stat_activity where state <> 'idle' and pid <> pg_backend_pid();
```

## 14. Verificación remota de los disparadores de `storage.objects` y `auth.identities` (tras D y E)
1. **Existencia y estado:** `select tgname, tgenabled, tgrelid::regclass, tgfoid::regproc from pg_trigger where tgname in ('storage_objects_reserva_ruta','identities_correo_verificado') and not tgisinternal;` → ambos `O` (habilitados).
2. **Funcionamiento de `storage.objects`** (con usuarios de P10, a través de la API real): subir a una ruta nueva → fila en `path_reservations` (`reason='upload'`); **segunda subida a la misma ruta → rechazada (23505/denegada)**; borrar y volver a subir → rechazada; la auditoría (P11) ejecuta los casos M-S01…M-S12 (doc. 4 §4.2).
3. **Funcionamiento de `auth.identities`** (prueba en una transacción **con ROLLBACK**, no deja nada): insertar una identidad de proveedor distinto de `email` con `identity_data` sin `email_verified:true` debe fallar con `22023`; con `email` debe pasar. (Texto exacto de la consulta al ejecutarlo con tu autorización; no abre registro ni habilita proveedores.)
4. **Evidencia:** resultados al anexo; M-01 se marca **validado remotamente solo si** M-S01…M-S12, el disparador y la purga programada (P9) pasan **todos**.

## 15. Usuarios y datos sintéticos sin habilitar el registro (P10)
Se crean por la **API de administración** de Auth con la clave de servicio de staging (no sujeta al interruptor de registro), desde tu terminal con variables de proceso: `npm run staging:sembrar -- --ejecutar --destino=staging`. Pasa por la guardia (`exigirStaging`, lista blanca, `CONFIRMO_STAGING`, cadena de BD del mismo proyecto), crea `sint-a@example.test` y `sint-b@example.test` (dominio reservado que **nunca recibe correo**), 12 gastos cada uno con prefijo `SINT-` e importes artificiales, y se niega si ya hay sintéticos. **No** habilita el registro, **no** usa datos reales, **no** habilita proveedores. Contraseñas generadas al azar en `qa/staging/` (no versionado; nunca en pantalla). Se hace **después de F** (para que el alta cree hogar y perfil con todas las salvaguardas) y se verifica 0 rechazos del gancho/disparador de identidades con usuarios de correo.

## 16. Pruebas de RLS y aislamiento entre usuarios (P11)
`node scripts/auditar-aislamiento.mjs --destino=staging`: **335 comprobaciones mínimas** (la misma batería local: dos usuarios, ataques de B contra A por PostgREST, RPC y Storage, huellas md5 por tabla antes/después, M-01) y resultado en `qa/staging/aislamiento-*.json` con la referencia del proyecto y el commit. Más: Q2 completa (0 sin RLS, 0 `SECURITY DEFINER` sin `search_path`, 0 privilegios de `anon`). **Criterio:** 100 % de las comprobaciones superadas; cualquier fallo o «hallazgo conocido» nuevo se trata como parada. **No** se instala pgTAP en staging (no hace falta): las 713 pruebas pgTAP se ejecutaron en local.

## 17. Limpieza de los datos sintéticos (P12)
1. `npm run staging:sembrar -- --limpiar --destino=staging` (elimina **solo** `sint-*@example.test`; la cascada borra sus hogares y datos) y comprobar `select count(*) from auth.users` = 0.
2. Los scripts de auditoría y de límite eliminan sus usuarios temporales al terminar (verificar «usuarios ficticios restantes = 0»).
3. Storage: sin objetos (`select count(*) from storage.objects` = 0); si quedara alguno, borrado por la API de Storage con la clave de servicio (el SQL directo está protegido).
4. `validation_attempts` y `path_reservations` quedan vacías por cascada o se verifican.
5. Eliminar `qa/staging/*.json` locales (contienen contraseñas sintéticas).
6. **Rotar/revocar:** contraseña de la base de datos, clave secreta, token de la CLI; revocar el acceso temporal; volver a comprobar `enable_signup = false` y 0 proveedores.
7. Decidir contigo: conservar staging migrado (pausado) o eliminarlo.

## 18. Riesgos y criterios que obligan a DETENER la ejecución
**Detener de inmediato (sin intentar «arreglar» en caliente) si ocurre cualquiera:**
1. Cualquier indicio de que el destino puede ser producción: ref/URL/cadena con `etdmfawgyavkfpulenpu`, usuarios > 0 antes de P10, tablas inesperadas, un comando de la CLI sin `--workdir` temporal ni destino explícito (el repo está enlazado a producción).
2. El historial remoto no coincide con lo esperado en el punto del plan (versiones de más, de menos o distintas).
3. `--dry-run` lista migraciones que no son exactamente las del lote.
4. Un SHA-256 distinto del inventario sin explicación.
5. Un archivo falla y deja cambios parciales (falsa atomicidad).
6. Un postcheck falla: tablas sin RLS, `SECURITY DEFINER` sin `search_path`, privilegios de `anon`, disparador ausente o deshabilitado, políticas distintas de las esperadas.
7. Un permiso de plataforma es rechazado (#1, #8, #34, #35).
8. Q2 final con diferencias no explicadas frente a la referencia local.
9. Se requiere copiar o pegar un secreto en el chat, un archivo versionado o una captura (rotar y parar).
10. Cargo o petición de pago, o proyecto pausado/limitado por el plan Free.
11. Cualquier auditoría de aislamiento o prueba del límite con fallos, o una respuesta 200 que no corresponda.
12. Se detecta que el registro público o un proveedor social quedó habilitado.
**Riesgos residuales (no bloquean el plan, se documentan):** R-12 (claves nuevas vs. verificación JWT; plazo 2027); diferencias de versión Auth/Storage entre local y alojado; límites del plan Free (pausa por inactividad, almacenamiento, correo); `pg_cron`/`pg_net` aún por habilitar (P9); IPv6/pooler para la conexión; M-01 sigue **NO validado remotamente** hasta cumplir §14.4.

## Anexo A · Consulta de huella de esquema (se guardará como `supabase/staging/02_huella_esquema.sql` con tu autorización)
```sql
select * from (
  select 1 as n, 'tablas public' as huella, count(*)::text as cuantos, md5(coalesce(string_agg(table_name, ',' order by table_name), '')) as md5
    from information_schema.tables where table_schema = 'public'
  union all select 2, 'columnas public', count(*)::text, md5(coalesce(string_agg(table_name || '.' || column_name || ':' || data_type || ':' || is_nullable, ',' order by table_name, column_name), ''))
    from information_schema.columns where table_schema = 'public'
  union all select 3, 'funciones public', count(*)::text, md5(coalesce(string_agg(p.oid::regprocedure::text, ',' order by p.oid::regprocedure::text), ''))
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all select 4, 'políticas public+storage', count(*)::text, md5(coalesce(string_agg(schemaname || '.' || tablename || '.' || policyname || ':' || cmd, ',' order by schemaname, tablename, policyname), ''))
    from pg_policies where schemaname in ('public', 'storage')
  union all select 5, 'disparadores (public, storage.objects, auth.users, auth.identities)', count(*)::text, md5(coalesce(string_agg(event_object_schema || '.' || event_object_table || '.' || trigger_name, ',' order by event_object_schema, event_object_table, trigger_name), ''))
    from (select distinct event_object_schema, event_object_table, trigger_name from information_schema.triggers where event_object_schema = 'public' or (event_object_schema, event_object_table) in (('storage', 'objects'), ('auth', 'users'), ('auth', 'identities'))) t
  union all select 6, 'tablas public sin RLS', count(*)::text, ''
    from pg_tables where schemaname = 'public' and not rowsecurity
  union all select 7, 'SECURITY DEFINER sin search_path fijo (public)', count(*)::text, ''
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  union all select 8, 'privilegios de anon sobre tablas public', count(*)::text, ''
    from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'
  union all select 9, 'buckets', count(*)::text, md5(coalesce(string_agg(id || ':' || public::text || ':' || coalesce(file_size_limit::text, '') , ',' order by id), ''))
    from storage.buckets
) t order by n;
```
