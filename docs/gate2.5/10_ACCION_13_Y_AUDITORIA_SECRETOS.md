# 10. Alcance de la acción 13 y auditoría de secretos

## 10.1 Qué comprende la acción 13 (texto literal de `05_…` §5.3)
> «Autorizar el desarrollo de código previo: `VITE_APP_ENV=staging`, captcha en el cliente, límite de validaciones, variante protegida de la auditoría, generador de datos sintéticos.»

Son **cinco** componentes. Estado tras esta fase (todo local; nada remoto):

| # | Componente | Estado | Criterio aplicado («sin servicios externos, sin operaciones destructivas, sin cambios de producción») |
| --- | --- | --- | --- |
| 1 | `VITE_APP_ENV=staging` | **Hecho** (commit `a07c3eb`) | Solo código y pruebas |
| 2 | Límite de validaciones por usuario | **Hecho** | `supabase/functions/_shared/limites.ts` + `validate-upload` (429 con `Retry-After`) + mensaje en el cliente. **Sin migración ni tablas nuevas**: cuenta los registros que la función ya deja en `validated_uploads` y `upload_rejections` (60 por hora y persona, ventana deslizante); `descartar` no cuenta; **fail-closed** si no puede contar. Verificado en vivo en local: sin registros → 404 (flujo normal); con 60 → **429, `Retry-After: 3600`**; `descartar` sigue respondiendo 200. Pruebas: `src/lib/limites.test.ts` (5) |
| 3 | Variante protegida de la auditoría | **Hecho** | `node scripts/auditar-aislamiento.mjs --destino=staging`. La regla local **no se relajó**: el destino por defecto sigue siendo solo Supabase local. Staging exige las variables del proceso `STAGING_API_URL`, `STAGING_ANON_KEY`, `STAGING_SERVICE_KEY`, `STAGING_DB_URL`, `STAGING_REF`, la lista blanca, la negativa permanente a la referencia de producción, que la cadena de BD pertenezca al mismo proyecto y `CONFIRMO_STAGING=si-es-staging`. La limpieza usa la API de Storage (en un proyecto alojado `storage.objects` está protegido contra DELETE por SQL). Resultado en `qa/staging/` con la referencia del proyecto y el commit, sin secretos. **Regresión local: 333/333 comprobaciones superadas, 0 fallos** tras el cambio |
| 4 | Generador de datos sintéticos | **Hecho** | `npm run staging:sembrar`. **Por defecto es un simulacro** que no se conecta. Plan determinista con prefijo `SINT-`, correos `sint-*@example.test` (dominio reservado que nunca recibe correo), importes artificiales, límites de cantidad. `--ejecutar` pasa por la misma guardia; `--limpiar` borra **solo** `sint-*@<dominio>`; se niega a sembrar si ya hay sintéticos. Las contraseñas aleatorias van a `qa/staging/` (no versionado), nunca a pantalla. Ensayado contra Supabase **local**: 2 usuarios, 24 gastos creados y eliminados; **datos reales intactos (134 gastos activos, S/ 10 879,52; 135 en total)** |
| 5 | CAPTCHA en el cliente | **NO implementado (a propósito)** | Requiere un servicio externo (Turnstile/hCaptcha), claves del proveedor, una ampliación de la CSP y su activación en Auth. Está fuera de lo que autorizaste implementar ahora. Orden seguro cuando toque (R-08): 1) elegir proveedor (autorización); 2) código del cliente + CSP + pruebas con las claves de **prueba** del proveedor; 3) activar en Auth de staging; 4) probar C-06 |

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
