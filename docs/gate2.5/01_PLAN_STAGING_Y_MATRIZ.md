# 1. Plan de staging y matriz de separación

## 1.1 Diagnóstico de partida (hechos del repositorio)
- Hoy existen **dos** entornos: *desarrollo* (Supabase local en Docker, `VITE_APP_ENV=local`) y *producción* (proyecto `etdmfawgyavkfpulenpu` + Netlify). **No existe staging.**
- `src/lib/env.ts` admitía solo `VITE_APP_ENV` = `local` | `production`. **Ya admite `staging`** con las salvaguardas de 1.6.
- Todo lo del Gate 2 se probó **solo en local**. Lo que el entorno local no puede demostrar (y staging sí): permisos de `postgres` en el proyecto alojado para crear disparadores sobre `storage.objects` y `auth.identities`; ejecución real de las Edge Functions en el *runtime* alojado; *cron*; el gancho `before_user_created` en Auth alojado; OAuth real; SMTP real; límites de tasa y captcha.
- La auditoría `scripts/auditar-aislamiento.mjs` **se niega** a ejecutarse contra una URL que no sea local (por diseño). Para staging se prepara una variante protegida por la guardia (1.7), **no** se relaja la regla actual.
- El proyecto de producción tiene datos reales: staging **no puede** copiarlos ni conectarse a él.

## 1.2 Arquitectura propuesta
```
                 ┌────────── desarrollo ───────────┐  ┌──────────── staging ────────────┐  ┌──────────── producción ──────────┐
 Front           │ vite dev (127.0.0.1:5173)       │  │ Netlify: sitio/branch «staging»  │  │ Netlify: sitio principal (main)   │
                 │ VITE_APP_ENV=local              │  │ VITE_APP_ENV=staging             │  │ VITE_APP_ENV=production           │
 Supabase        │ Docker local (supabase start)   │  │ PROYECTO SEPARADO (nuevo)        │  │ etdmfawgyavkfpulenpu              │
 Auth / OAuth    │ sin proveedores                 │  │ Google/Meta apps «staging»       │  │ apps propias, Live, tras Gate 3+  │
 Correo          │ Mailpit local                   │  │ SMTP de pruebas, dominio staging │  │ SMTP definitivo, dominio propio   │
 Datos           │ semilla demo local              │  │ SINTÉTICOS                       │  │ REALES                            │
```
Principios: aislamiento total de credenciales; despliegues a staging desde la rama `develop` (o la que se indique), a producción solo desde `main` y con autorización; **las mismas migraciones y funciones** se prueban en staging antes de tocar producción.

## 1.3 Matriz de separación (qué es distinto en cada entorno)
| Elemento | Desarrollo | Staging | Producción |
| --- | --- | --- | --- |
| Proyecto Supabase | local (Docker) | **nuevo, exclusivo** | `etdmfawgyavkfpulenpu` |
| URL de Supabase | `http://127.0.0.1:54321` | `https://<REF-STAGING>.supabase.co` | `https://etdmfawgyavkfpulenpu.supabase.co` |
| Claves públicas (anon/publishable) | de la CLI local | propias de staging | propias de producción |
| Claves privilegiadas | de la CLI local | **solo** en el entorno de ejecución autorizado; nunca en archivos | solo en panel de Supabase/Netlify |
| `VITE_APP_ENV` | `local` | `staging` (nuevo) | `production` |
| Dominio/URL de la app | `http://127.0.0.1:5173` | `https://staging.<dominio>` (o `*.netlify.app` del sitio de staging) | dominio definitivo |
| Site URL / Redirect URLs de Auth | locales | solo la URL de staging | solo el dominio definitivo |
| Google OAuth (Client ID/Secret) | — | proyecto de Google Cloud **de staging** | proyecto de producción |
| Meta (Facebook) App | — | app Meta **de staging** (modo Desarrollo) | app Meta de producción (modo Live) |
| SMTP / remitente | Mailpit | proveedor en modo prueba + subdominio de staging | proveedor definitivo + dominio propio |
| Registro público (`enable_signup`) | falso | **falso**; se abre solo en ventanas de prueba controladas y se vuelve a cerrar | falso hasta decisión de lanzamiento |
| Proveedores sociales | ninguno | solo los que se autoricen uno a uno | ninguno hasta lanzamiento |
| Datos | demo/seed | sintéticos, regenerables | reales |
| Edge Functions | `supabase start` | desplegadas con la CLI al proyecto de staging | desplegadas tras aprobar staging |
| Cron / mantenimiento | no | `purge-uploads` programado | programado tras aprobar |
| Logs/auditoría | consola | logs de Supabase del proyecto de staging + resultados de pruebas archivados | logs de producción |
| Quién puede acceder | desarrollador | equipo de pruebas | mínimo necesario |

## 1.4 Variables de entorno (ver plantilla `docs/gate2.5/env.staging.example`)
- Front (Netlify, contexto *staging*): `VITE_APP_ENV=staging`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (pública), `VITE_OAUTH_PROVIDERS` (vacío hasta autorizar).
- **Nunca** en el front ni en el repo: service/secret key, secretos de Google/Meta, credenciales SMTP, claves de Turnstile/hCaptcha privadas.
- Secretos de proveedores: se pegan **solo** en el panel de Supabase de staging (Auth → Providers / SMTP / Attack Protection).
- Verificación automática: `verificar-entorno.mjs` (sin red) y la lista de comprobación del documento 4.

## 1.5 Datos financieros sintéticos y usuarios ficticios
- Usuarios: `staging+a@<dominio-de-pruebas>` y `staging+b@…`, dominio **de pruebas controlado** (nunca correos reales de terceros). Cuentas OAuth de prueba: cuentas de Google/Facebook **creadas para pruebas** (las de Meta, como «Test Users» de la propia app).
- Datos: un generador determinista (`scripts/staging/sembrar-datos-sinteticos.mjs`, **por escribir tras autorización**) que use las RPC reales de la app con una cuenta de servicio de staging, con la guardia obligatoria y datos con prefijo `SINT-`. Reutiliza la lógica de `supabase/fixtures/e2e.sql`, pero **sin dejar las funciones `dev_*` instaladas** en staging.
- Comprobantes: archivos sintéticos (PDF/imagen mínimos válidos y casos inválidos: HTML disfrazado, truncado, tipo falsificado, PDF con JavaScript).
- Antes de empezar: comprobar que el proyecto está **vacío** (`00_precheck_historial.sql`).

## 1.6 Cambios de código
**Hechos (autorizados, sin conexión a recursos remotos):**
1. `src/lib/env.ts`: admite `VITE_APP_ENV=staging` (solo HTTPS `https://<ref>.supabase.co`, nunca local, `VITE_EXPECTED_SUPABASE_REF` obligatoria y coincidente, rechaza la referencia de producción, rechaza claves `sb_secret_`/JWT `service_role` en la clave pública en **todos** los entornos). `local` y `production` conservan su comportamiento. Pruebas: `src/lib/env.test.ts` (19).
2. `scripts/verificar-seguridad.mjs`: compila también un build `staging` y comprueba que no incrusta URL local ni claves, y que usa solo su URL.
3. `scripts/staging/verificar-entorno.mjs`: exige `VITE_EXPECTED_SUPABASE_REF` coincidente y clave pública no privilegiada.
**Pendientes (necesitan autorización, ver doc. 5 §5.3 acción 13):** CAPTCHA en el cliente, límite de validaciones por usuario, variante protegida de `auditar-aislamiento.mjs` (1.7), generador de datos sintéticos.
**Sin cambios necesarios:** `netlify.toml` (la CSP `connect-src https://*.supabase.co` ya cubre staging; las variables `VITE_*` se definen por contexto en el panel de Netlify, nunca en el archivo).

## 1.7 Auditoría y registro en staging
- **Auditoría entre dos usuarios** repetida en staging con una variante que: lee la URL y las claves de variables de entorno del proceso (no de archivos), pasa por `exigirStaging` + `exigirConfirmacion`, crea solo usuarios ficticios con sufijo único y los **elimina al terminar**, y escribe resultados en `qa/staging/*.json` (no versionado) con fecha, referencia del proyecto (no secretos) y versión del commit.
- **Logs:** habilitar y conservar durante la fase de pruebas los logs de Auth, API, Edge Functions y Postgres del proyecto de staging; revisar que no contienen tokens ni datos personales; exportar el resumen de la corrida como evidencia.
- **Trazabilidad:** cada ejecución en staging se registra (quién, cuándo, qué commit, qué resultado) en un anexo fechado de `GATE2_INFORME.md`.
