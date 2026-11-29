# 10. Alcance de la acción 13 y auditoría de secretos

## 10.1 Qué comprende la acción 13 (texto literal de `05_…` §5.3)
> «Autorizar el desarrollo de código previo: `VITE_APP_ENV=staging`, captcha en el cliente, límite de validaciones, variante protegida de la auditoría, generador de datos sintéticos.»

Son **cinco** componentes. Estado tras esta fase (todo local; nada remoto):

| # | Componente | Estado | Criterio aplicado («sin servicios externos, sin operaciones destructivas, sin cambios de producción») |
| --- | --- | --- | --- |
| 1 | `VITE_APP_ENV=staging` | **Hecho** (commit `a07c3eb`) | Solo código y pruebas |
| 2 | Límite de validaciones por usuario | **Hecho y rediseñado tras revisión** (ver §10.1b) | La primera versión (conteo sin bloqueo sobre tablas existentes) **no resistía concurrencia**; se sustituyó por una decisión atómica en la base de datos (`20261120000004_limite_validaciones.sql`). 60 `validar` y 120 `descartar` por hora y persona; 429 con `Retry-After`; mensaje en el cliente |
| 3 | Variante protegida de la auditoría | **Hecho** | `node scripts/auditar-aislamiento.mjs --destino=staging`. La regla local **no se relajó**: el destino por defecto sigue siendo solo Supabase local. Staging exige las variables del proceso `STAGING_API_URL`, `STAGING_ANON_KEY`, `STAGING_SERVICE_KEY`, `STAGING_DB_URL`, `STAGING_REF`, la lista blanca, la negativa permanente a la referencia de producción, que la cadena de BD pertenezca al mismo proyecto y `CONFIRMO_STAGING=si-es-staging`. La limpieza usa la API de Storage (en un proyecto alojado `storage.objects` está protegido contra DELETE por SQL). Resultado en `qa/staging/` con la referencia del proyecto y el commit, sin secretos. **Regresión local: 333/333 comprobaciones superadas, 0 fallos** tras el cambio |
| 4 | Generador de datos sintéticos | **Hecho** | `npm run staging:sembrar`. **Por defecto es un simulacro** que no se conecta. Plan determinista con prefijo `SINT-`, correos `sint-*@example.test` (dominio reservado que nunca recibe correo), importes artificiales, límites de cantidad. `--ejecutar` pasa por la misma guardia; `--limpiar` borra **solo** `sint-*@<dominio>`; se niega a sembrar si ya hay sintéticos. Las contraseñas aleatorias van a `qa/staging/` (no versionado), nunca a pantalla. Ensayado contra Supabase **local**: 2 usuarios, 24 gastos creados y eliminados; **datos reales intactos (134 gastos activos, S/ 10 879,52; 135 en total)** |
| 5 | CAPTCHA en el cliente | **NO implementado (a propósito)** | Requiere un servicio externo (Turnstile/hCaptcha), claves del proveedor, una ampliación de la CSP y su activación en Auth. Está fuera de lo que autorizaste implementar ahora. Orden seguro cuando toque (R-08): 1) elegir proveedor (autorización); 2) código del cliente + CSP + pruebas con las claves de **prueba** del proveedor; 3) activar en Auth de staging; 4) probar C-06 |

### 10.1b Revisión del límite de validaciones (siete requisitos)
| Requisito | Cómo se cumple | Prueba |
| --- | --- | --- |
| Aplicado por el servidor | La decisión la toma `registrar_intento_validacion` en Postgres; la Edge Function solo la consulta | L01–L03 |
| Identidad autenticada confiable | El `id` sale de `GET /auth/v1/user` con el JWT del llamador (Auth lo verifica); nada del cuerpo ni de cabeceras participa. La función de BD solo la ejecuta `service_role` | L02, L03, L05, L08, pgTAP |
| No evadible desde el cliente | Cambiar bucket, ruta, cuerpo, campos `user_id/p_user`, cabeceras `X-Forwarded-For/X-User-Id`, o abrir una sesión nueva **no** cambia el cupo; B no puede llamar la función ni leer/borrar intentos | L02, L03, L08 |
| Resiste concurrencia | Un bloqueo asesor por usuario y tipo (`pg_advisory_xact_lock`) serializa «contar + registrar». 250 llamadas con 40 simultáneas a la función → exactamente 60; 150 solicitudes con 20 simultáneas → exactamente 60 procesadas y 90 limitadas. Prueba de estrés con 150 **todas a la vez**: nunca más de 60 procesadas (el servidor local responde algunos 500/503 bajo esa carga: **fallan cerrado**, nunca abren) | L01, L01b, L07 |
| Persistencia adecuada | Tabla `validation_attempts` (sobrevive a reinicios y escala en varias instancias de la función); ventana deslizante; purga >24 h desde `purge-uploads` | L01 (60 filas), L10, L12 |
| No se evita cambiando identificadores | La clave es el `id` de Auth, no la ruta ni el hogar. **Límite residual:** quien pueda crear **cuentas nuevas** multiplica su cupo; hoy el registro está cerrado. Cuando se abra: CAPTCHA, límites de tasa de Auth y confirmación de correo (doc. 3) | — |
| Se comporta ante errores | Fail-closed: si la base no responde, devuelve datos inesperados o el permiso falta → **503** sin procesar nada; una denegación ilegible sigue siendo denegación (429). Los intentos fallidos (404/409/422) **también consumen cupo** (se registra antes del trabajo). Parámetros abusivos (`p_max` enorme, ventana de 1 s) se rechazan en la propia función | L05, L09, L11, `limites.test.ts` |

Pruebas: `npm run test:limite` (**13 comprobaciones adversariales**, local por defecto y también con `--destino=staging`), pgTAP `limite_validaciones.test.sql` (**18**), `src/lib/limites.test.ts` (5). Además: `verify:install`, `verify:upgrade` (ahora 4 migraciones nuevas sobre datos representativos), pgTAP completo (**22 archivos, 713+ pruebas**) y la auditoría de aislamiento (**335/335**) siguen en verde con la migración nueva. Aviso de diseño: una prueba con `LATERAL` ejecutaba la función una sola vez (artefacto de la consulta, no un fallo); las pruebas de ráfaga llaman una a una.

Pruebas de lo implementado: `npm run staging:controles` (**14**: resolución fail-closed del destino, plan sintético y auditoría del historial), `src/lib/limites.test.ts` (5), `src/lib/env.test.ts` (19), `npm run test:escaner` (17).

## 10.2 Controles de entorno fail-closed (resumen de dónde está cada capa)
| Capa | Qué impide |
| --- | --- |
| `src/lib/env.ts` | Arrancar la app en `staging` contra producción, local, HTTP, un dominio ajeno o sin referencia esperada coincidente; claves privilegiadas en la clave pública |
| `verify:security` | Builds de producción/staging con URL local o claves; secretos en código/migraciones/scripts/configuración |
| `scripts/staging/lib/guardia.mjs` | Cualquier script remoto sin lista blanca, sin confirmación o contra la referencia de producción (siempre bloqueada) |
| `scripts/lib/destino-auditoria.mjs` | Que la auditoría o la siembra mezclen claves de desarrollo con staging; cadena de BD de otro proyecto |
| `verificar-entorno.mjs` | Un archivo de entorno que reutiliza claves, publica secretos o activa proveedores sin autorizar |
| Organización separada + destino explícito (doc. 8 §8.5) | Que un `link`/`push` de la CLI llegue por error a producción |

## 10.3 Auditoría de secretos: qué hay y qué falta
**Hecho (local, solo lectura):** `npm run audit:historial` revisa los **83 commits de todas las ramas** (66 250 líneas añadidas): **0 archivos sensibles** añadidos alguna vez (`.env*`, `*.pem`, `*.key`, cuentas de servicio) y **0 coincidencias** de patrones de secretos. Se verificó que **sí detecta** un JWT plantado y borrado en un commit posterior (prueba automatizada) y que **no imprime** el valor. Límite: son las mismas reglas por patrón del escáner; no tiene entropía ni verificadores por proveedor.

**Recomendado (no instalado ni ejecutado; cuando quieras):**
1. **gitleaks** o **trufflehog** sobre el historial completo, una vez, y como paso previo a cada *push* (`pre-commit`/CI). Verifica el origen y la versión del binario en su repositorio oficial **[VERIFICAR]**; ejecútalo localmente (no subas el repositorio a servicios de terceros).
2. **GitHub secret scanning y push protection** del repositorio (según el plan del repositorio) **[VERIFICAR]**: bloquea claves reconocibles al hacer *push*.
3. Revisar **fuera de Git**: el historial de la terminal y de PowerShell, los registros de despliegue de Netlify, las capturas y `qa/` (no versionado, pero en disco: contiene contraseñas sintéticas de pruebas).
4. **Rotación como respuesta**: si alguna vez se pegó una clave en un chat, archivo o captura, se **rota** primero (reescribir el historial no basta, pudo copiarse); luego se limpia con `git filter-repo`/BFG.
5. Nunca compartir claves por el chat con el asistente; usar variables del proceso.

## 10.4 Lo que sigue sin hacerse (a la espera de ti)
Crear la organización y el proyecto (guía en `08_…`), ejecutar los dos SQL de precheck, y revisar sus resultados **antes** de autorizar migraciones, funciones, proveedores OAuth o CAPTCHA. Google y Facebook siguen **deshabilitados**; Facebook sigue **bloqueado** hasta contar con una verificación de identidad demostrablemente segura; el registro público sigue cerrado.
