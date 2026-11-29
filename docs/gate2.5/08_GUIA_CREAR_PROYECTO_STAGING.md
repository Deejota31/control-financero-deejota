# 8. Guía exacta: crear el proyecto Supabase de staging (panel oficial)

> **No se ha creado nada.** Esta guía la ejecutas tú, en el panel, cuando autorices la acción 1 (doc. 5, §5.3). Ningún paso requiere pegarme una clave en el chat. **[VERIFICAR]** = confirmar en el panel o en la documentación oficial vigente (nombres de menú y planes cambian).

## 8.1 Decisiones previas (confírmalas antes de crear)
| Decisión | Recomendación | Por qué |
| --- | --- | --- |
| **Organización** | Una organización **distinta** de la de producción (p. ej. «Deejota Staging») | Los *access tokens* personales de la CLI dan acceso a **todos** los proyectos de la organización: con una organización aparte, un `link`/`push` equivocado no puede llegar a producción. Si por costo debe ser la misma, aplicar sí o sí §8.5 |
| **Nombre del proyecto** | `deejota-staging` | Inequívoco; nunca «prod», «main» ni «test» genérico |
| **Región** | La **misma región que producción** (cópiala de Settings → General de producción). Si no la conoces o no puedes ver, **South America (São Paulo)**, la más cercana a Perú **[VERIFICAR disponibilidad]** | Latencia y comportamiento comparables; anotar la región (afecta el inventario de proveedores y la transferencia internacional del doc. 5, §5.4) |
| **Plan** | Empezar en **Free** si el panel lo permite para una organización nueva; subir a **Pro solo si** una prueba lo exige (p. ej. protección de contraseñas filtradas, copias, límites de correo) | Costo mínimo. Límites a confirmar: **[VERIFICAR]** proyectos gratuitos por organización, pausa por inactividad, `pg_cron`/`pg_net`, SMTP propio, almacenamiento y ejecuciones de funciones |
| **Contraseña de la base de datos** | Generada por el gestor de contraseñas, **única**, ≥ 24 caracteres, nunca reutilizada | Es el único secreto que se crea en este paso |
| **Acceso del equipo** | Solo tu cuenta como *Owner*; invitar a otros con rol mínimo (*Developer*/*Read-only*) | Mínimo privilegio |

## 8.2 Pasos de creación
1. Entra a `supabase.com/dashboard` con tu cuenta. Crea la organización (si decidiste una aparte) y activa el segundo factor de autenticación en tu cuenta **[VERIFICAR en Account → Security]**.
2. *New project* → organización de staging → **Name** `deejota-staging` → **Database Password** (pegar la del gestor; no guardarla en archivos) → **Region** (§8.1) → plan → *Create*.
3. Espera el aprovisionamiento. Anota **solo**: *Project ref* (20 caracteres en la URL), URL `https://<REF-STAGING>.supabase.co` y región.
4. *Project Settings → API*: anota la clave **publishable/anon** (pública). **No copies** la `service_role`/`secret` a ningún archivo; si existe en pantalla, déjala oculta. Anota si el panel ofrece claves clásicas (JWT) o `sb_publishable_…`/`sb_secret_…` (afecta R-12).
5. Verifica que **no** es producción: compara el *ref* con `etdmfawgyavkfpulenpu` (deben ser distintos) y que el nombre del proyecto en la cabecera es `deejota-staging`.

## 8.3 Configuración inicial (antes de aplicar nada)
1. *Authentication → URL Configuration*: **Site URL** = URL de staging del front; **Redirect URLs** = solo `https://<URL-STAGING>/**` (sin comodines a otros dominios, sin `localhost`).
2. *Authentication → Sign In / Providers → User Signups*: **desactivar** «Allow new users to sign up»; *Confirm email* **activado**; *Manual linking* **activado**; **todos los proveedores sociales apagados**.
3. *Authentication → Password*: longitud mínima **10**, requiere minúsculas, mayúsculas y números; protección contra contraseñas filtradas si el plan la ofrece **[VERIFICAR]**.
4. *Authentication → Rate Limits / Attack Protection*: valores del doc. 3 §3.7; **no** activar CAPTCHA hasta que el cliente lo soporte (R-08).
5. *Authentication → Hooks → Before user created*: déjalo **sin configurar** hasta aplicar la migración `…120000003` (el gancho `public.hook_before_user_created` aún no existe).
6. *Database → Extensions*: habilitar `pg_cron` y `pg_net` si aparecen **[VERIFICAR]**; confirmar Vault.
7. *Storage*: **no** crear buckets a mano (los crean las migraciones; un bucket manual choca con ellas).
8. *SQL Editor*: ejecutar `supabase/staging/00_precheck_historial.sql` y después `01_prueba_permisos_triggers.sql` (termina en `ROLLBACK`). Guarda los resultados (sin secretos) para que los revisemos antes de cualquier migración.
9. *Project Settings → Logs / Reports*: confirmar que Auth, API y Edge Functions son visibles.

## 8.4 Variables de entorno (resumen; plantilla en `env.staging.example`)
| Dónde | Variable | Valor | ¿Secreto? |
| --- | --- | --- | --- |
| Netlify (contexto staging) | `VITE_APP_ENV` | `staging` | No |
| | `VITE_SUPABASE_URL` | `https://<REF-STAGING>.supabase.co` | No |
| | `VITE_SUPABASE_ANON_KEY` | clave publishable/anon de **staging** | No (pública) |
| | `VITE_EXPECTED_SUPABASE_REF` | `<REF-STAGING>` | No |
| | `VITE_OAUTH_PROVIDERS` | vacío | No |
| Tu terminal, solo durante una sesión autorizada | `STAGING_DB_URL` | cadena de conexión de staging (contiene la contraseña de BD) | **Sí** |
| | `SUPABASE_ACCESS_TOKEN` | token personal de la CLI | **Sí** |
| | `STAGING_SERVICE_KEY` | clave privilegiada de staging (para las auditorías) | **Sí** |
| | `CONFIRMO_STAGING` | `si-es-staging` | No |
| Panel de Supabase (Auth) | secretos de Google/Meta/SMTP | se escriben **en el panel** | **Sí** |

Regla: los secretos viven en el gestor de contraseñas y en variables **de proceso** de la sesión; nunca en `.env*` versionados, capturas, chat ni historial (`HISTCONTROL=ignorespace` o PowerShell sin transcripción).

## 8.5 Separación de producción y restricciones de acceso
1. **El repositorio YA está enlazado al proyecto de producción** (`supabase/.temp/project-ref`, desde el 2026-11-18; hallazgo de P0). **No enlaces staging** (`supabase link`) y no lances comandos de la CLI desde la raíz del repo sin destino explícito: ver doc. 12 §10. (Antes, esta guía decía: no uses `supabase link` en esta carpeta (guarda el destino en `supabase/.temp/`, ignorado por Git pero compartido por todos los comandos). Usa destino explícito cada vez: `supabase db push --db-url "$STAGING_DB_URL"` y `supabase functions deploy <f> --project-ref <REF-STAGING>`.
2. Antes de cada comando con efectos remotos: `node scripts/staging/verificar-entorno.mjs <archivo>` y, en los scripts propios, `exigirStaging` + `CONFIRMO_STAGING` (rechazan la referencia de producción siempre).
3. La app de staging se niega a arrancar si su URL no coincide con `VITE_EXPECTED_SUPABASE_REF` o si apunta a producción (`src/lib/env.ts`, pruebas incluidas).
4. Claves, dominios, aplicaciones de Google/Meta, SMTP y *redirect URLs* **propios** (doc. 1, matriz). Nada se copia de producción.
5. Restricciones de red **[VERIFICAR]**: *Network Restrictions* de la base de datos (lista de IP permitidas) si el plan lo ofrece; *Auth → Rate limits* conservadores.
6. Datos: solo sintéticos; usuarios con correos del dominio de pruebas; **ningún** dato real, ninguna exportación de producción.
7. Al terminar: rotar contraseña de BD y claves usadas, borrar usuarios sintéticos, pausar o eliminar el proyecto.

## 8.5b Hechos consultados en la documentación oficial de Supabase (2026-11-20; confirma en pantalla antes de crear)
Fuentes: [Pricing](https://supabase.com/pricing), [pausa de proyectos gratuitos](https://supabase.com/kb/faqs/platform/free-project-pausing), [facturación](https://supabase.com/docs/guides/platform/billing-on-supabase).
- **Límite de proyectos gratuitos: 2 activos, contados entre TODAS las organizaciones donde seas *Owner* o *Admin*** (los pausados no cuentan). Una organización aparte **no evita** el límite: si ya tienes producción y otro proyecto gratuito activo, staging gratuito no se podrá crear (habría que pausar uno o pasar a un plan de pago).
- **Pausa:** los proyectos Free se pausan tras ~1 semana de poca actividad; Pro/Team/Enterprise no. Un staging gratuito puede estar pausado cuando lo necesites (se reactiva desde el panel).
- Free incluye (según la página de precios): **SMTP propio**, 500 MB de base de datos por proyecto, 5 GB de salida, 50 000 usuarios activos mensuales; **sin *branching***.
- **No verificado en esa consulta:** disponibilidad de `pg_cron`/`pg_net`/Vault en Free, copias de seguridad en Free, protección de contraseñas filtradas, costo de una organización adicional de pago y de cómputo extra. Quedan **[VERIFICAR en el panel]**; si el plan gratuito no ofrece `pg_cron`, `purge-uploads` se programa con la alternativa del doc. 2.6.
- **Costos de crear la organización:** crear una organización en sí no debería cobrar nada (se factura por plan y por uso de cada organización), pero **confirma en el asistente de creación el plan que propone** y **no aceptes ningún plan de pago** sin decidirlo: cada organización de pago tiene su propia cuota de plan.

## 8.6 Costos que debes confirmar antes de crear (en las páginas oficiales de precios)
- [ ] Precio y límites del **plan Free** vs **Pro** en tu organización (proyectos incluidos, pausa por inactividad, ancho de banda, almacenamiento, correos de Auth, ejecuciones de Edge Functions).
- [ ] Si crear un segundo proyecto en la **organización actual** de producción implica cargo adicional (cómputo por proyecto) o subir de plan.
- [ ] Disponibilidad de `pg_cron`, `pg_net` y Vault en tu plan, y de **SMTP propio**.
- [ ] Cobros por **copias de seguridad/PITR** y por el cómputo de la instancia (si se elige tamaño mayor al mínimo).
- [ ] Dominio/subdominio de staging (doc. 5, §5.2) y proveedor SMTP (doc. 9).
- [ ] Si Google Cloud te pide método de pago para crear el proyecto de OAuth.
Detén la creación si el panel muestra un cargo que no esperabas y avísame.

## 8.7 Cómo obtener y verificar cada dato (para pasármelos, sin secretos)
| Dato | Dónde / cómo | Cómo verificarlo | Pásame |
| --- | --- | --- | --- |
| **Referencia (ref)** | URL del panel `…/project/<ref>` o *Settings → General → Reference ID* | 20 caracteres minúsculas/números; **≠ `etdmfawgyavkfpulenpu`**; coincide con el subdominio de *Settings → API → Project URL* | El ref |
| **Región** | *Settings → General* (o *Infrastructure*) | Anótala y compárala con la de producción | Región de staging y de producción |
| **Plan** | *Organization → Billing* de «Deejota Staging» | Debe decir Free y **sin método de pago/cargos**; si pide tarjeta, detente | «Free» o el plan que muestre |
| **Formato de claves** | *Settings → API Keys* | Solo mira el **prefijo**: `sb_publishable_…`/`sb_secret_…` (nuevas) o dos claves JWT que empiezan por `eyJ` (clásicas). **No copies los valores al chat** | «nuevas» o «clásicas» |
| **Extensiones** | Resultado de `00_precheck_historial.sql` (filas «extensión …») y *Database → Extensions* | `pg_cron`, `pg_net`, `supabase_vault` con «disponible» | Las filas de extensión |
| **Estado inicial de Auth** | *Authentication → Sign In / Providers*, *URL Configuration*, *Password*, *Hooks*, *Rate Limits* | Registro **desactivado**, *Confirm email* **activado**, *Manual linking* **activado**, **0 proveedores** habilitados, sin hook, política de contraseña ≥ 10 con complejidad | Una lista «campo → valor» (captura sin claves, o texto) |
| **Precheck de historial** | Pegar `00_precheck_historial.sql` completo en el SQL Editor | El AVISO debe decir «vacío (esperado en staging)». Es **una sola consulta** y no falla aunque falte el historial | Todas las filas del resultado |
| **Compatibilidad de disparadores** | Pegar `01_prueba_permisos_triggers.sql` completo en el SQL Editor **después** del anterior | El editor mostrará un **ERROR** que empieza por «RESULTADO DE LA PRUEBA (no es un fallo…)» con tres líneas `OK`/`NO PERMITIDO`. Si en cambio dice «ABORTADO: la base no está vacía», **detente**: no es el proyecto correcto | El texto del mensaje |
| **Aislamiento de producción** | Doc. 8 §8.2 paso 5 y §8.5 | ref distinto; organización distinta; ninguna variable de producción usada | «Confirmado» |

Los dos SQL fueron revisados: no contienen referencias a producción, `00` es de **solo lectura** (un único `SELECT`) y `01` conserva `BEGIN … ROLLBACK`, se niega a ejecutarse en una base que no esté vacía y entrega su informe mediante una excepción final que también deshace todo. Verificados en local: `00` corre sin errores, `01` aborta en la base local (no vacía) y, con la guardia retirada solo para el ensayo, devuelve `OK` ×3 y **no deja ningún objeto** (0 disparadores, 0 funciones, 0 políticas de prueba). Aviso: en el Postgres local `postgres` **no** es miembro de los propietarios de esas tablas y aun así puede crear los disparadores; el servicio alojado puede ser distinto, y por eso se prueba en staging.

## 8.8 Después de crearlo
Pásame (por el chat, sin secretos): el *ref*, la región, el plan elegido, el formato de claves y los resultados de los dos SQL. No aplico migraciones, no despliego funciones y no configuro nada hasta tus autorizaciones 8 y 9.
