# Gate 2.5 — Validación de integraciones externas y staging (PREPARACIÓN)

Fecha: 2026-11-20 · Estado: **solo preparación**. No se creó ningún recurso remoto, no se aplicó ninguna migración remota, no se desplegó ninguna Edge Function, no se contrató ni activó ningún proveedor, y el commit del Gate 2 (`0f4d423`, rama `develop`) sigue **sin push ni merge**. El informe aprobado `docs/identidad/GATE2_INFORME.md` no se modifica; los resultados de staging se **anexarán** a él.

## Documentos
| # | Documento | Contenido (entregables) |
| --- | --- | --- |
| 1 | `01_PLAN_STAGING_Y_MATRIZ.md` | Diagnóstico, arquitectura de staging, matriz desarrollo/staging/producción, datos sintéticos, auditoría y logs (1, 2) |
| 2 | `02_MIGRACIONES_Y_FUNCIONES.md` | Orden de migraciones, dependencias, prerrequisitos, conflictos, despliegue de Edge Functions y programación de `purge-uploads` (3, 7, 8) |
| 3 | `03_AUTH_OAUTH_SMTP_ANTIABUSO.md` | Configuración de Auth, OAuth (Google/Facebook), SMTP/DNS, captcha, límites y anti-enumeración (4, 5, 6) |
| 4 | `04_PRUEBAS_Y_CRITERIOS.md` | Pruebas de seguridad e integración, validación de M-01 y de OAuth reales, criterios de aceptación (9, 10, 11) |
| 5 | `05_RIESGOS_COSTOS_AUTORIZACIONES.md` | Riesgos, costos potenciales, acciones manuales a autorizar, privacidad/legislación (12, 13, 14) |
| 6 | `06_GUIA_MANUAL_PASO_A_PASO.md` | Guía paso a paso para Supabase, Google Cloud, Meta Developers, DNS y correo |
| 7 | `07_REVISION_MIGRACIONES.md` | Revisión de efectos, dependencias, funciones/disparadores, compatibilidad con datos y recuperación; clasificación de evidencia (confirmado manualmente vs verificado en remoto) |
| 8 | `08_GUIA_CREAR_PROYECTO_STAGING.md` | Guía exacta para crear el proyecto Supabase de staging (nombre, región, plan, configuración, variables, separación, costos a confirmar) |
| 9 | `09_EVALUACION_SMTP.md` | Evaluación de proveedores SMTP (sin contratar) |
| 13 | `13_INFORME_P0.md` | **Informe de cierre de P0**: sin hallazgos bloqueantes; riesgos abiertos y recomendación para P1 |
| 12 | `12_PLAN_APLICACION_CONTROLADA.md` (§0b estado de P0, §7.5 evidencia del método de lotes, §8b ficha por lote) | **Plan de aplicación controlada de las 36 migraciones en staging** (lotes, puntos de autorización P0–P12, comandos, pre/postchecks, recuperación, funciones, límite, disparadores, sintéticos, limpieza, criterios de parada) |
| 11 | `11_CAPTCHA_Y_USUARIOS_DE_PRUEBA.md` | Comparación de CAPTCHA (Turnstile/hCaptcha) con Supabase y la CSP; estrategia de usuarios ficticios y compatibilidad de gancho/disparador con las pruebas administrativas |
| 10 | `10_ACCION_13_Y_AUDITORIA_SECRETOS.md` | Alcance de la acción 13 y su estado, capas fail-closed, auditoría de secretos (historial Git, herramientas especializadas) |
| 0 | `00_INFORME_PREPARACION.md` | **Informe de la preparación**: qué se preparó, qué se verificó, qué falta, qué requiere autorización, qué bloquea el registro público, costos |

## Herramientas preparadas (locales y seguras; ninguna se conecta a nada)
- `npm run staging:inventario` — inventario de las 36 migraciones con huellas SHA-256, grupos, objetos que tocan y avisos (`scripts/staging/inventario-migraciones.mjs`).
- `node scripts/staging/verificar-entorno.mjs <.env.staging>` — verifica, **sin red**, que el entorno de staging no apunta a producción, no reutiliza claves de desarrollo, no publica secretos en variables `VITE_*` y que los proveedores sociales siguen apagados.
- `npm run staging:guardia` — pruebas de la guardia (`scripts/staging/lib/guardia.mjs`): niega por defecto, bloquea siempre la referencia de producción, exige lista blanca de staging y confirmación explícita.
- `supabase/staging/00_precheck_historial.sql` (solo lectura) y `01_prueba_permisos_triggers.sql` (con `ROLLBACK`): para ejecutar a mano en el SQL Editor de **staging** y conocer el historial real y si se pueden crear los disparadores de M-01.
- `docs/gate2.5/env.staging.example`: plantilla de variables (sin valores).
- `src/lib/env.ts`: soporte del entorno `staging` (HTTPS, proyecto propio, referencia declarada, nunca la de producción, sin claves privilegiadas) con pruebas; no conecta a nada.
- `npm run staging:controles` (destino fail-closed, plan sintético, auditoría del historial), `npm run staging:sembrar` (simulacro por defecto), `npm run audit:historial`, `--destino=staging` en `auditar-aislamiento.mjs`, límite de validaciones en `validate-upload`: ver doc. 10.
- `npm run test:escaner` y `npm run verify:security`: escáner de secretos (commit independiente) y comprobaciones de separación, ahora también con un build de staging.

## Reglas que gobiernan todo el Gate 2.5
1. Staging es un proyecto Supabase **distinto**, con credenciales, URL de app, claves, correo y proveedores OAuth **propios**. Nada se reutiliza de producción.
2. Cero datos personales reales: solo usuarios ficticios y datos financieros sintéticos.
3. Ningún secreto en el repositorio ni en variables `VITE_*`.
4. Nada se ejecuta en remoto sin la autorización expresa listada en el documento 5.
5. M-01 y OAuth **no se marcan como validados remotamente** sin la evidencia definida en el documento 4.
6. El Gate 3 no empieza hasta aprobar el Gate 2.5 o autorización expresa de continuar en paralelo.
