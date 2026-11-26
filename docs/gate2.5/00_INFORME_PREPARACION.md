# Gate 2.5 · Informe de la preparación

Fecha: 2026-11-20 · Rama `develop` · Base: commit del Gate 2 `0f4d423` (intacto) · **Sin push, merge ni despliegue.**
Alcance autorizado: preparar y avanzar el soporte de código local de `staging`. **No** se creó ningún recurso remoto, no se aplicó ninguna migración remota, no se desplegó ninguna función, no se habilitó ningún proveedor ni se contrató ningún servicio.

## 1. Qué se preparó
| Área | Entregable |
| --- | --- |
| Plan y separación | `01_…` (arquitectura, matriz dev/staging/prod, datos sintéticos, auditoría) |
| Migraciones y funciones | `02_…` (orden, despliegue, `purge-uploads`) y `07_…` (revisión de efectos, funciones/disparadores, datos existentes, recuperación, clasificación de evidencia) |
| Auth/OAuth/correo | `03_…`, `09_…` (evaluación SMTP: Resend para staging; Postmark candidato a producción; todo **[VERIFICAR]**) |
| Pruebas y criterios | `04_…` (P-01…P-06, M-S01…M-S12, O-01…O-15, C-01…C-08) |
| Riesgos, costos, autorizaciones, privacidad | `05_…` |
| Guías manuales | `06_…` (Google, Meta, DNS, Netlify) y `08_…` (crear el proyecto Supabase: nombre, región, plan, configuración, variables, separación, costos a confirmar) |
| Código | Soporte `staging` en `src/lib/env.ts`; reglas del escáner de secretos y su prueba; guardia y verificador de entorno; inventario de migraciones; SQL de precheck y de permisos de disparadores |

## 2. Qué se verificó (local, sin red) — resultados exactos
| Comprobación | Resultado |
| --- | --- |
| `npm run lint` | sin hallazgos |
| `tsc --noEmit` | sin errores |
| `vitest run` (completo) | **56 archivos, 644 pruebas, 0 fallos** (incluye 19 de `env`, 14 nuevas de staging y claves) |
| `npm run test:escaner` | **17 pruebas superadas** |
| `npm run staging:guardia` | 10 comprobaciones superadas |
| `npm run staging:inventario` | 36 migraciones; 9 pendientes en producción (**por declaración tuya**, no verificado) |
| `npm run verify:security` | **correcto** (incluye builds de producción **y staging**) |
| `npm run build` | correcto |
| `verificar-entorno.mjs` con archivos de ejemplo | acepta uno válido; rechaza la referencia de producción y una referencia esperada que no coincide |
No se ejecutaron E2E ni pgTAP en esta fase: no se tocó SQL ni la interfaz; el único cambio en `src/` es `env.ts` (probado por unidad). Las suites E2E/pgTAP del Gate 2 siguen siendo las del informe aprobado.

### Escáner de secretos (commit independiente)
Causa del fallo original: el patrón marcaba la palabra `service_role` aunque fuera un `GRANT`. Ahora detecta el **valor**, no el nombre, y **no excluye ningún archivo** (antes se saltaba cuatro scripts y una prueba E2E por nombre). Pruebas: permite referencias legítimas al rol; detecta JWT/`sb_secret` incrustados, valores asignados a `service_role`/`*_KEY`, credenciales en cabeceras, secretos de proveedor, cadenas de conexión con contraseña, variables `VITE_*` con nombre de secreto y lectura de claves privilegiadas desde `src/`; verifica que migraciones, funciones, scripts y el propio escáner están en el alcance. Límite honesto: es un escáner de patrones; no detecta un secreto sin forma reconocible (p. ej. una contraseña corta en una variable cualquiera). Complementa, no sustituye, la regla de no pegar secretos en archivos.

## 3. Qué falta configurar manualmente (tú, con tu autorización)
Ver doc. 5 §5.3 (14 acciones) y las guías 06 y 08: proyecto Supabase de staging, sitio Netlify, dominio, Google Cloud, Meta, SMTP, DNS, y la ejecución de los dos SQL de precheck. Después, con autorización, yo aplico migraciones y despliego funciones **solo en staging**.

## 4. Qué requiere autorización (nada se hace hasta entonces)
Las 14 acciones del doc. 5; además, **código pendiente** (acción 13): CAPTCHA en el cliente, límite de validaciones por usuario, variante protegida de la auditoría, generador de datos sintéticos; y la lectura del historial de **producción** (acción 14).

## 5. Qué bloquea el registro público (Gate 2.5 **no** lo desbloquea por sí solo)
1. M-01 **sin validar remotamente** (disparador en `storage.objects`, funciones alojadas, programación de `purge-uploads`).
2. OAuth real sin probar; Facebook sin evidencia de correo verificado (recomendación: seguir deshabilitado).
3. Disparador en `auth.identities` sin confirmar permiso en alojado.
4. Correo: SMTP propio, SPF/DKIM/DMARC, plantillas, entregabilidad.
5. CAPTCHA, límites de tasa y anti-enumeración sin implementar/medir.
6. Textos legales y datos del responsable del tratamiento sin verificar con fuentes oficiales peruanas; **ninguna obligación legal verificada**.
7. Migraciones `…119`–`…120000003` sin confirmar en producción (y plan de despliegue en ventana controlada).

## 6. Costos que pueden existir (a confirmar en páginas oficiales)
Proyecto Supabase de staging (Free o Pro, y posible cargo por segundo proyecto en la organización de producción); dominio/subdominio; SMTP; Google Cloud (puede pedir método de pago); Netlify (minutos de build); tiempo de equipo. Detalle y checklist: doc. 5 §5.2 y doc. 8 §8.6. Ninguno se ha incurrido.

## 6b. Adenda (tras la aprobación de `a5817b6` y `a07c3eb`)
Acción 13 implementada localmente salvo CAPTCHA (doc. 10); auditoría del historial de Git sin hallazgos (83 commits); decisión de organización separada y hechos de planes consultados (doc. 8 §8.5b, incluido que el límite de 2 proyectos gratuitos cuenta entre organizaciones). Verificaciones: auditoría local **333/333**, límite 429 en vivo, siembra sintética ensayada en local con datos reales intactos (134 gastos activos, S/ 10 879,52).

## 6c. Adenda (tras la aprobación de `bf5f56a`)
Revisión del límite de validaciones: la primera versión no resistía concurrencia y se **rediseñó** como decisión atómica en la base (migración `…120000004`, 36 migraciones en total); 13 pruebas adversariales + 18 pgTAP + 5 unitarias. Prechecks reescritos (una consulta de solo lectura; el de permisos con guardia de base vacía, ROLLBACK e informe por excepción) y ensayados en local. Comparación de CAPTCHA y estrategia de usuarios de prueba en el doc. 11. Guía para obtener/verificar los datos de staging en el doc. 8 §8.7. Nada remoto.

## 6d. Adenda (prechecks favorables)
`00` y `01` ejecutados por la persona responsable en `deejota-staging`: proyecto vacío; `pg_cron` y `pg_net` disponibles; los tres permisos de plataforma concedidos (R-01 y R-02 levantados en cuanto a permisos; M-01 sigue sin validar en remoto). Resultados en `ANEXO_RESULTADOS_STAGING.md`. Plan de aplicación controlada de las 36 migraciones: `12_PLAN_APLICACION_CONTROLADA.md` (solo plan; nada ejecutado).

## 7. Estado de M-01 y Gate 3
M-01: **cerrado localmente, NO validado remotamente.** Gate 3: **en espera.**
