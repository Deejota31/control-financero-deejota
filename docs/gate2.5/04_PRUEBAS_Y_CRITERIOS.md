# 4. Plan de pruebas y criterios de aceptación (staging)

Todas las pruebas se ejecutan **solo en staging**, con usuarios ficticios y datos sintéticos, protegidas por la guardia (`exigirStaging` + `CONFIRMO_STAGING`). Cada resultado se archiva (JSON + capturas) y se anexa a `GATE2_INFORME.md`. **Nada se marca «validado remotamente» sin la evidencia indicada.**

## 4.1 Preparación y estado del proyecto
| ID | Prueba | Evidencia | Aceptación |
| --- | --- | --- | --- |
| P-01 | `verificar-entorno.mjs` sobre `.env.staging` | salida ✔ | 0 reglas incumplidas |
| P-02 | `00_precheck_historial.sql` | resultado de las consultas | proyecto vacío; extensiones disponibles o alternativa elegida |
| P-03 | `01_prueba_permisos_triggers.sql` | tres avisos «OK» | los tres permisos concedidos (si no: se elige alternativa 2.7 antes de seguir) |
| P-04 | Historial de migraciones tras aplicar | lista de versiones + huellas | coincide con el inventario (36) |
| P-05 | RLS y `search_path` (consultas de `verify:install`) | conteos | 0 tablas sin RLS, 0 `SECURITY DEFINER` sin `search_path` |
| P-06 | Plataforma: ¿`anon` sin privilegios en `public`? | consulta de privilegios | 0 |

## 4.2 M-01 en staging (repetir la auditoría entre dos usuarios)
Variante protegida de `scripts/auditar-aislamiento.mjs` (+ `scripts/lib/m01-*.mjs`) sobre staging: **333 comprobaciones como mínimo**, más las específicas del entorno alojado:
| ID | Prueba | Aceptación |
| --- | --- | --- |
| M-S01 | Disparador de `storage.objects` activo: 6 subidas simultáneas a la misma ruta | exactamente 1 prospera; 1 fila de reserva |
| M-S02 | Borrar y resubir (validado, pendiente, rechazado, histórico) | siempre rechazado; ruta reservada |
| M-S03 | Sobrescritura (`POST`+`x-upsert`, `PUT`), mover, copiar | rechazados / sin herencia de validación |
| M-S04 | Edge Function `validate-upload` alojada: válido, inválido (6 casos), cambio durante la validación, error 500 simulado, *timeout* | 200 / 422 / 409; objeto eliminado o inaccesible; **fail-closed** |
| M-S05 | SHA-256, eTag y tamaño registrados = bytes descargados (calculados en el entorno de pruebas) | idénticos |
| M-S06 | Concurrencia: 6 validaciones simultáneas (válido e inválido); 8 carreras de reemplazo | invariante: nada descargable distinto de lo aprobado |
| M-S07 | Históricos: instantánea con comprobantes pre-existentes (cargados **antes** de la migración `…02` en una prueba de actualización en staging), cuarentena, recuperación sin tocar importes | históricos accesibles; inválidos en cuarentena; importes idénticos |
| M-S08 | Aislamiento de hogares: B no ve, firma, valida, descarta, mueve ni copia lo de A | 100 % denegado |
| M-S09 | `purge-uploads` manual con clave de servicio y sin ella; **ejecución programada real** (≥ 2 ciclos) | 403 sin clave; ciclo `succeeded`; no toca validados/históricos/rechazados |
| M-S10 | Límite de validaciones por usuario: `node scripts/probar-limite-validaciones.mjs --destino=staging` (13 comprobaciones: ráfagas concurrentes, evasión, fail-closed, ventana) | 13/13; exactamente 60 procesadas por hora y persona; 429 al exceder |
| M-S11 | URL firmada emitida antes de un intento de sustitución | nunca sirve bytes distintos |
| M-S12 | Logs: sin tokens ni datos personales en los registros de la función | revisión manual + búsqueda |
**Criterio de cierre de M-01 remoto:** M-S01…M-S12 aprobadas **y** P-03 concedido **y** purga programada verificada. Si P-03 falla: M-01 permanece «cerrado localmente, no validado remotamente».

## 4.3 Identidad y OAuth reales (matriz)
Cuentas de prueba: usuario *U1* (correo/contraseña, con hogar y datos sintéticos), *U2* (solo Google), cuenta Google *G1* con correo igual al de U1 (verificado), cuenta Google *G2* sin relación, cuenta Facebook *F1* con correo verificado, *F2* con correo no verificado, *F3* sin correo (si la plataforma lo permite), usuario nuevo sin cuenta.
| ID | Escenario | Resultado esperado | Evidencia |
| --- | --- | --- | --- |
| O-01 | Google nuevo (G2) con registro abierto en ventana de prueba | cuenta creada con **un** hogar y un perfil, `password_set=false`, onboarding pendiente, **sin consentimientos registrados** | filas en BD + captura |
| O-02 | Google con correo de U1 (G1) **sin** haber vinculado antes | se documenta qué hace Supabase; el perfil/hogar de U1 se conservan; sin hogar duplicado; **si hay vinculación automática, queda registrada como hallazgo** | filas + decisión |
| O-03 | U1 inicia sesión y vincula G1 con `linkIdentity` | OK con confirmación de contraseña si la sesión es antigua | captura |
| O-04 | U1 vincula Google ya vinculado a otro usuario | error `identity_already_exists` con mensaje claro | captura |
| O-05 | Desvincular el único método | bloqueado en interfaz y servidor | captura |
| O-06 | Desvincular uno de dos | OK; la otra identidad sigue funcionando | prueba de sesión |
| O-07 | Cancelar OAuth en el proveedor | mensaje «Cancelaste…»; sin sesión; sin filas nuevas | BD |
| O-08 | Error del proveedor / red | mensaje genérico, sin texto del proveedor | captura |
| O-09 | Facebook F1 (correo verificado) | según resultado: se documenta si llega `email_verified` | claims (sin tokens) |
| O-10 | Facebook F2/F3 (no verificado / sin correo) | **rechazado** por gancho/disparador, mensaje claro, sin filas | BD + captura |
| O-11 | Cuenta con Google **y** Facebook | un usuario, dos identidades; desvincular una conserva la otra | BD |
| O-12 | Intento de toma de cuenta: crear cuenta de correo sin confirmar con el correo de G1; luego entrar G1 | **no** debe otorgar acceso a la cuenta sin confirmar ni mezclar datos | BD + trazas |
| O-13 | Recuperación de contraseña de una cuenta solo social | no revela si existe; flujo coherente | captura |
| O-14 | OAuth no registra **ningún** consentimiento automáticamente | `user_consents` vacío salvo acción explícita del usuario | BD |
| O-15 | Disparador de `auth.identities` sobre vinculación real de G1 y F1/F2 | se comporta como en local (rechazo solo si no verificado) | BD |
**Criterio:** O-01…O-15 ejecutadas y documentadas. Si F1 no demuestra `email_verified` fiable: Facebook = **bloqueo** (alternativas del doc. 3, §3.4).

## 4.4 Correo y antiabuso
| ID | Prueba | Aceptación |
| --- | --- | --- |
| C-01 | Cabeceras SPF/DKIM/DMARC de los correos de Auth | los tres en *pass* |
| C-02 | Confirmación, recuperación, cambio de correo, aviso de cambio de contraseña | llegan, enlaces válidos y caducan; plantillas sin fugas de información |
| C-03 | Enlace reutilizado / caducado | rechazado con mensaje claro |
| C-04 | Enumeración: correo existente vs. inexistente (recuperación, registro, inicio de sesión) | mismo cuerpo, mismo código, tiempos no distinguibles (diferencia de medianas < umbral acordado, p. ej. 100 ms sobre ≥ 30 muestras) |
| C-05 | Límites de tasa: ráfaga de recuperaciones/inicios de sesión | bloqueo con mensaje claro; sin degradar a otros usuarios |
| C-06 | CAPTCHA (cuando esté implementado) | solicitudes sin token rechazadas; con token válido, aceptadas; claves de prueba separadas |
| C-07 | Contraseña débil | rechazada con la política (≥10, complejidad) en cliente y servidor |
| C-08 | Registro abierto solo en ventana: antes y después | `enable_signup` vuelve a falso; verificado |

## 4.5 Integración de la aplicación en staging
Front desplegado en el sitio de staging contra el proyecto de staging: login, onboarding, foto, tour, subida y descarga de comprobantes, exportación, planificación; PWA/CSP en el dominio de staging (cabeceras `curl -I`, sin violaciones en consola); `npm run test:e2e` adaptado (solo las pruebas que no dependan de Mailpit ni de fixtures locales) y `verify:security` para el build de staging.

## 4.6 Criterios de aceptación globales del Gate 2.5
1. P-01…P-06 y 4.2 (M-S01…M-S12) aprobadas con evidencia archivada → **M-01 validado remotamente**.
2. 4.3 completa; **Google** validado; **Facebook** validado o formalmente bloqueado con alternativa elegida.
3. 4.4 aprobada para los flujos que se activen; SMTP con SPF/DKIM/DMARC en *pass*.
4. Cero datos personales reales en staging; cero secretos en el repositorio; cero conexiones de staging a producción (revisión de logs y de configuración).
5. Registro público y proveedores **apagados** al cerrar la fase (verificado) y anexo de resultados en `GATE2_INFORME.md`.
6. Lista de hallazgos clasificada por severidad; ninguno crítico/alto abierto.
