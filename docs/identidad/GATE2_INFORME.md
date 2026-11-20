# Gate 2 — Identidad, onboarding y cierre de M-01 · Informe final

Fecha: 2026-11-20 · Entorno: **solo local** (Docker/Supabase local, usuarios ficticios). No se aplicó nada en producción, no se abrió el registro (`enable_signup = false`), no se habilitó ningún proveedor OAuth, no se publicó ningún texto legal y no se modificaron datos reales (135 gastos / 134 activos por S/ 10 879,52 antes y después). **Commit local del Gate 2 preparado; ni push ni merge.**

## 1. Resultado de las 529 pruebas E2E
**Corrida completa 1 (línea base, 529 pruebas, 1,0 h):** 514 pasaron · 6 fallaron · 9 omitidas (sin credenciales/entorno).

| # | Prueba | Clasificación | Causa | Acción |
| --- | --- | --- | --- | --- |
| 1 | `recuperacion` (restablecer contraseña) | **Regresión (media)**, corregida | Una respuesta tardía de «actualizar usuario» llegaba después de cerrar sesión y reactivaba la sesión en la interfaz. La carrera ya existía; el cambio de contraseña del Gate 2 la volvió visible | `AuthProvider` ignora `USER_UPDATED`/`TOKEN_REFRESHED` cuando ya no hay sesión; la prueba espera la respuesta del servidor. 8 repeticiones estables |
| 2 | `configuracion` (5 secciones) | Cambio esperado del Gate 2 | Se añadió la pestaña «Privacidad» (6) | Prueba actualizada |
| 3 | `marca` (sin botones sociales) | Prueba contradictoria con el diseño | El servidor E2E habilita Google/Facebook | Prueba retirada (cubierta por pruebas unitarias de `AccesoSocial`) |
| 4 | `marca` (cursor `not-allowed`) | Cambio esperado | Los botones ahora funcionan | Prueba ajustada |
| 5 | `barra-inferior` (contraste oscuro 4,03) | **Intermitente, preexistente** | Pasa al repetirla; el código no tocó la barra inferior | Sin cambios; se vigila |
| 6 | `descripciones` (navegación durante `evaluate`) | **Intermitente, preexistente** | Pasa al repetirla | Sin cambios; se vigila |

**Corrida completa 2 (todas las correcciones y las pruebas nuevas; 554 pruebas, 1,1 h): 545 aprobadas · 0 fallidas · 9 omitidas.** Ninguna regresión nueva; los dos fallos intermitentes de la corrida 1 (`barra-inferior`, `descripciones`) no volvieron a aparecer, pero **no se descartan como resueltos**: solo se constató que pasan al repetirlas, sin causa raíz demostrada, y siguen vigilándose.

**Omitidas (9), justificadas:** 8 son los generadores opcionales de capturas `capturas-acciones` y `capturas-v3`, que solo se activan con la variable `CAPTURAS_DIR` (no son pruebas de comportamiento) y 1 es la prueba condicional de `detalle-fondo` («fondo sin gastos») que se omite si los datos de prueba no contienen un fondo sin consumo. Se verificó ejecutando esos tres archivos por separado: 6 aprobadas / 9 omitidas. Ninguna prueba del Gate 2 está omitida.

**Pruebas afectadas por correcciones posteriores a la corrida 2** (ubicación del tour para objetivos altos, espera en las capturas, prueba nueva de alcance): `identidad` + `alcance-configuracion` + `capturas-gate2` = **49/49 aprobadas**; PWA (CSP incluida) 16/16.

Criterio de cierre: no hay regresiones críticas ni altas abiertas.

## 2. Pruebas unitarias
630 pruebas en 56 archivos: OK (también tras las últimas correcciones) (nuevas: validación de bytes del servidor, MD5, rutas internas, política de acceso, consentimientos, OAuth, comprobantes pendientes).

## 3. pgTAP
21 archivos, **695 pruebas: OK**, y la reinstalación desde cero de las 35 migraciones (`verify:install`) **OK** (incluye el disparador sobre `storage.objects` y el de `auth.identities`). Archivos nuevos: `seguridad_esquema` (6), `validacion_archivos` (23), `identidad_onboarding` (28).

## 4. Auditoría de aislamiento entre dos usuarios
`npm run audit:aislamiento`: **333/333 comprobaciones, 0 fallos, 0 hallazgos conocidos.** Cubre las 31+ tablas, RPC, Storage, fotos, onboarding, consentimientos, reservas, históricos, cuarentena, concurrencia e integridad (ver §6). Huella de datos de A idéntica antes/después de los ataques.

## 4b. Actualización desde el esquema anterior (nuevo: `npm run verify:upgrade`)
Base desechable con el esquema previo (32 migraciones, hasta fondos multimoneda) y datos representativos: 2 hogares, 116 gastos, 130 imputaciones, 30 fondos, 2 eventos con concepto y compromiso y 2 comprobantes históricos adjuntos. Tras aplicar las 3 migraciones nuevas: **las 16 tablas de datos conservan filas y huella idéntica**, sin hogares extra, las cuentas existentes con onboarding completado y tour omitido, cada histórico identificado por su objeto (`legacy_receipts`, ruta reservada «legacy», sigue disponible), ningún objeto de Storage eliminado, una cuenta nueva sí empieza en «pendiente» con un solo hogar, y las 695 pruebas pgTAP pasan también sobre el esquema actualizado. Datos reales locales tras todo el proceso: 135 gastos (134 activos, S/ 10 879,52), sin cambios.

## 5. Build, typecheck y lint
`tsc --noEmit` OK · `oxlint` OK · `vite build` OK · `verify:security` OK (contraseña ≥10 con complejidad, gancho `before_user_created` activo, vinculación manual solo con sesión, ningún proveedor OAuth activo, CSP/HSTS, el build no incrusta URLs locales ni claves).

## 6. Estado definitivo de M-01
**CERRADO LOCALMENTE; NO VALIDADO EN PRODUCCIÓN.** Requisitos pendientes, en un entorno Supabase de pruebas autorizado: (1) comprobar que se pueden crear los disparadores sobre `storage.objects` y `auth.identities`; (2) desplegar `validate-upload` y `purge-uploads`; (3) programar `purge-uploads`; (4) repetir `audit:aislamiento` adaptado a ese entorno. Detalle en §14. Evidencia (todas en la auditoría de §4 salvo indicación):

| Garantía pedida | Mecanismo | Prueba |
| --- | --- | --- |
| Archivo pendiente/rechazado no se descarga ni firma | Política de lectura exige `objeto_validado` | `M01-sin-validar-*`, `BYP4-pendiente` |
| No se asocia a un gasto sin validar | Disparador en `expenses` (GD010) | `M01-sin-validar-gasto`, E2E 500 |
| Los bytes descargables son los aprobados | Registro con id, versión, eTag y tamaño de Storage + SHA-256 calculado en la Edge Function; la función verifica además que el eTag sea el MD5 de los bytes leídos | `INTEG-sha256`, `INTEG-objeto`, `INTEG-etag-md5`, `INTEG-descarga` |
| No se reemplazan bytes validados | **Sin ninguna política de UPDATE** (ni upsert ni mover) | `BYP1-upsert`, `BYP1-mover`, pgTAP |
| Copiar no hereda la validación | Objeto nuevo = id nuevo | `BYP1-copiar` |
| Borrar y volver a subir no reutiliza la validación ni una URL firmada anterior | Reserva de ruta con **clave primaria** (disparador en la base) + política de subida | `BYP2-*`, `RES1-*`, `INTEG-firma-previa` |
| Subidas concurrentes a la misma ruta | Clave primaria `(bucket, ruta)` | `RES1-concurrentes` (6 simultáneas → 1) |
| Rutas validadas, históricas y rechazadas siguen reservadas | `reason` = validated / legacy / rejected | `RES1-validada/rechazada/historica`, `BYP3-suplantar` |
| Clientes no alteran validaciones ni reservas | Sin privilegios ni políticas de escritura | `BYP1-registro-cliente`, `RES1-cliente-*`, `CUAR-no-se-sale` |
| Fallos de la función son fail-closed | Sin registro no hay acceso; cualquier error/timeout/cambio durante la lectura no aprueba nada | E2E (500 y conexión caída), `BYP4-*` |
| Idempotencia y concurrencia de la validación | `ON CONFLICT DO NOTHING` | `BYP4-idempotente/simultanea*` |
| Archivo reemplazado/eliminado durante la validación | Identidad comparada antes y después de leer (409) | `BYP4-carrera` (8 carreras, invariante: nada descargable distinto de lo aprobado), `BYP4-inexistente` |
| Históricos identificados por objeto real, sin eliminarlos | `legacy_receipts` (instantánea por objeto adjunto a un gasto) | `BYP3-identificado/acceso-*` |
| Cuarentena sin descarga/URL firmada nueva; sin salir modificando metadatos; recuperación sin tocar importes | `review_status = rejected`; solo la clave de servicio escribe | `CUAR-*` |
| Huérfanos sin riesgo ni crecimiento ilimitado | `purge-uploads` (solo clave de servicio): borra subidas nunca validadas tras 24 h y libera sus reservas tras 7 días; no toca validadas/históricas/rechazadas | `ORF-*` |

**Cómo se manejan los objetos huérfanos y las reservas fallidas:** una subida nunca validada queda inaccesible desde el primer segundo (no se puede descargar ni adjuntar). El cliente puede descartarla (acción `descartar` de la Edge Function, que nunca elimina archivos validados ni históricos); si no lo hace, `purge-uploads` la elimina tras 24 h y libera su reserva a los 7 días. Las reservas de archivos validados, históricos y rechazados no se liberan; su número está acotado por la actividad real y los rechazos pueden limitarse con límite de tasa (pendiente de configurar, ver §12).

**Limitaciones reconocidas (no se ocultan):**
1. El eTag de Storage no es criptográfico; se usa como vínculo adicional. La garantía principal es que **no existe ruta de escritura** sobre un objeto ya registrado (sin UPDATE, sin reutilización de rutas) y el SHA-256 se registra para auditoría.
2. Las protecciones por disparador sobre `storage.objects` y la ausencia de políticas de UPDATE **deben verificarse en el proyecto remoto** (§14). Si el disparador no pudiera crearse allí, queda la política de subida (segunda capa), que no es atómica ante concurrencia.
3. Un PDF «válido» sigue pudiendo contener datos engañosos; la validación garantiza tipo y estructura, no veracidad.

## 7. Riesgos OAuth (documento completo: `OAUTH_DIAGNOSTICO_Y_POLITICA.md`)
**Probado local:** retorno con acceso cancelado/error/correo no verificado/registro cerrado, PKCE sin tokens en la URL, vinculación rechazada por el servidor sin proveedor, política de último método y reautenticación (unitarias), rechazo de identidades sin correo verificado (gancho y disparador, pgTAP), alta idempotente (sin hogares duplicados, también con dos identidades).
**NO probado (requiere credenciales oficiales; se mantiene como BLOQUEO del registro público):** comportamiento real de Supabase al coincidir el correo con Google/Facebook; si Facebook entrega `email_verified`; compatibilidad del gancho y del disparador sobre `auth.identities` con Supabase remoto; vinculación real y cuenta con ambos proveedores; conservación del perfil/hogar existente al vincular. Un disparador probado en local **no** garantiza el mismo comportamiento con Google y Meta reales.

## 8. Cobertura del onboarding
Cuenta nueva → `/bienvenida` (no se puede saltar) → declaración de mayoría de edad obligatoria → alias y foto → tema, zona horaria y formato → nombre del hogar → planificación (reutiliza el asistente existente, sin crear fondos ni gastos) → tour del Dashboard (se muestra una vez; repetible desde Configuración). Probado: interrupción y reanudación en el paso guardado, sesión expirada a mitad, guardado idempotente, un solo hogar/membresía/perfil, preferencias persistidas, foto rechazada si es falsa, foto protegida (privada, validada, solo la ve su dueño), tour no repetido, planificar abre el asistente, cuentas existentes marcadas como completadas (no pierden datos ni ven onboarding). Datos financieros intactos tras las pruebas.

## 9. Pruebas responsive y visuales
**Revisadas las 120 capturas** (16 hojas de contacto con todas las imágenes, más capturas individuales cuando hizo falta). `e2e/capturas-gate2.spec.ts`: 24 combinaciones (iPhone 390×844, Android 412×915, tablet 820×1180, escritorio 1440×900 × claro/oscuro) sobre login, retorno OAuth, onboarding completo con foto (5 pasos), tour (5 pasos), Configuración (perfil, cuenta, privacidad). Comprueba sin scroll horizontal, ningún control fuera de pantalla, botón principal alcanzable con poca altura (teclado abierto) y tarjeta del tour dentro del viewport; **120 capturas** en `qa/capturas-gate2/`, revisadas a ojo (muestra: perfil iPhone claro, tour iPhone oscuro, cuenta escritorio, perfil tablet oscuro, retorno Android). axe en el onboarding (WCAG 2.x A/AA + buenas prácticas) sin violaciones. **Anomalías encontradas y su tratamiento:**
1. *(prueba, no producto)* Las capturas del onboarding mostraban el paso anterior con «Continuar» cargando, y los botones sociales en oscuro salían apagados: la prueba fotografiaba sin esperar el cambio de paso ni la transición de tema. **Corregido** (espera al encabezado del paso y a la transición) y recapturado.
2. *(producto, menor)* Tour, paso «Recorre la app» en escritorio: la tarjeta tapaba los enlaces de la barra lateral. **Corregido**: con objetivos muy altos la tarjeta va a su lado; verificado en captura.
3. *(producto, menor)* Tour, primer paso en un Dashboard vacío: no había nada que resaltar y el texto hablaba de indicadores inexistentes. **Corregido**: resalta el aviso de catálogo vacío y el texto dice «aquí verás… en cuanto registres tus primeros datos».
4. *(captura, no producto)* En capturas de página completa el botón flotante «Registrar gasto» y la barra inferior aparecen sobre el final de Configuración. Se **comprobó con una prueba** (`alcance-configuracion`: 390, 412 y 820 px × perfil/cuenta/privacidad) que, al hacer scroll hasta el final, el último elemento queda por encima de la barra y del botón flotante.
5. *(preexistente, sin cambios)* El botón flotante se superpone a contenido en capturas de escritorio; la barra lateral no se estira en capturas de página completa.
Sin scroll horizontal, sin controles fuera de pantalla y sin superposiciones permanentes en ninguna de las 120 capturas finales. Cobertura: login y retorno OAuth, onboarding de 5 pasos con foto, perfil con foto, privacidad/consentimientos, cuenta/métodos de acceso, tour de 5 pasos, en iPhone, Android, tablet y escritorio, claro y oscuro. No se modificó el diseño aprobado ni la lógica financiera.

**Limitaciones:** simulación de teclado por altura reducida, no teclado real; sin dispositivos físicos ni Safari/iOS real. Los modales y formularios generales de la app no cambiaron en este Gate (cubiertos por las corridas completas, incluidas las suites responsive y de diálogos existentes).

## 10. Privacidad y consentimiento
Estructura lista (`legal_documents`, `user_consents` append-only, `record_consent`, panel «Privacidad»). **No hay textos legales publicados, ni consentimientos registrados automáticamente**: el único consentimiento que se registra es la declaración de mayoría de edad, por una acción explícita del usuario (casilla). Las aceptaciones de documentos solo se piden cuando exista un documento **publicado**. No se guardan IP ni agente de usuario. La legislación peruana sigue **sin verificar** (`TAREA_VERIFICACION_LEGAL.md`).

## 11. Migraciones pendientes de aplicar en producción (nada ejecutado en remoto)
`20261119000001`–`05` (fondos multimoneda, PR #6, sin confirmar su aplicación) → `20261120000001_endurecimiento_permisos` → `20261120000002_validacion_archivos` (con el despliegue previo de `validate-upload`) → `20261120000003_identidad_onboarding`. Orden, dependencias, respaldos, verificaciones, pruebas posteriores y recuperación: `PLAN_DESPLIEGUE_GATE1_GATE2.md`.

## 12. Configuración externa pendiente
Supabase remoto (contraseña ≥10 con complejidad; gancho *before user created*; vinculación manual; confirmación de correo y SMTP propio al abrir registro; captcha; límites de tasa para validaciones/subidas); desplegar `validate-upload` y `purge-uploads`; **programar `purge-uploads`** (Supabase Cron o llamada manual con la clave de servicio); `VITE_OAUTH_PROVIDERS` en Netlify solo tras probar cada proveedor; credenciales Google Cloud/Meta (`CONFIGURACION_EXTERNA_AUTH.md`); verificación de cabeceras CSP/HSTS en Netlify.

## 13. Cambios listos para commit (local)
Migraciones `…02` y `…03`; funciones `validate-upload`, `purge-uploads`, `_shared/archivos.ts`, `_shared/md5.ts`; front: `features/{onboarding,privacidad,tour}`, `auth/{CallbackPage,MetodosAcceso,oauth,politicaAcceso,AccesoSocial,AuthProvider,LoginPage,RouteGuards}`, `perfil/ConfiguracionPage`, `gastos/{GastoForm,comprobantes}`, `app/{App,AppLayout,BarraLateral}`, `lib/{supabase,errors,validarSubida,zodConfig…}`; pruebas pgTAP, unitarias, E2E (`identidad`, `capturas-gate2`, `comprobantes`, ajustes) y scripts de auditoría (`auditar-aislamiento` + `lib/m01-*.mjs`); documentación en `docs/identidad/`. Tipos de BD regenerados. Las capturas de `qa/` no se versionan.

## 14. Bloqueos para producción y para abrir el registro
1. **Aplicar y verificar en el proyecto remoto** las migraciones y las dos Edge Functions (§11–12), en particular la creación de los disparadores sobre `storage.objects` y `auth.identities`.
2. **OAuth real** sin probar (§7): bloqueo del registro público.
3. Confirmación de correo, SMTP propio, captcha y límites de tasa.
4. Textos legales y verificación de la normativa peruana; datos del responsable (D2).
5. `purge-uploads` programado.
6. Prueba en un proyecto de pruebas de Supabase con credenciales reales antes de cualquier apertura.

## 15. Recomendación para el Gate 3
Aprobar el Gate 2 en local y **no desplegar todavía**. Siguiente paso recomendado: un entorno de pruebas de Supabase (proyecto aparte) donde aplicar el plan de despliegue completo, validar M-01 y OAuth con credenciales reales y cerrar los bloqueos 1–3 y 6; después, Gate 3 = ciclo de vida de la cuenta y solicitudes de datos (eliminación, exportación ampliada, ARCO) y los documentos legales ya verificados.
