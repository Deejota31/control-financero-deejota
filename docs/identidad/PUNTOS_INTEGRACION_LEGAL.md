# Puntos de integración legal (Gate 2) — estructura lista, contenido pendiente

Fecha: 2026-11-20 · **No se implementó ningún texto legal definitivo.** Antes de publicar cualquier documento hay que completar `TAREA_VERIFICACION_LEGAL.md` (fuentes oficiales peruanas) y validar con asesoría jurídica. Aquí solo se deja preparado dónde y cómo se integrarán, distinguiendo lo que es **requisito de producto** de lo que es **recomendación** (el carácter *legalmente obligatorio* de cada punto sigue **NO VERIFICADO**).

| Punto | Qué existe hoy | Tipo (provisional) | Qué falta |
| --- | --- | --- | --- |
| Declaración de mayoría de edad (D4) | Casilla obligatoria en la bienvenida del onboarding; evidencia en `user_consents` (`declaracion_mayor_18`); `finish_onboarding` la exige | Decisión de producto (D4) | Texto definitivo y qué hacer si alguien declara ser menor |
| Términos y Condiciones / Política de Privacidad / Cookies | Tabla `legal_documents` (versionada, con hash y fecha de publicación) y `record_consent` (solo acepta documentos **publicados**); el onboarding pide su aceptación **solo cuando existan** | A determinar jurídicamente (consentimiento vs. aceptación contractual vs. información) | Redactar, validar, publicar (insertar en `legal_documents`) |
| Evidencia versionada | `user_consents` append-only: usuario, finalidad, documento y versión, otorgado/revocado, fecha. **No se guarda IP ni agente de usuario** (minimización; solo si se justifica y se informa) | Buena práctica / posible requisito | Definir retención y si se requiere más evidencia |
| Revocación | Fila nueva con `granted = false`; botón «Revocar» en Configuración → Privacidad para finalidades revocables (`cookies`, `notificaciones`, `comunicaciones`) | Posible requisito | Conectar con las funciones reales cuando existan (notificaciones: Gate 6) |
| Acceso a documentos legales | Configuración → Privacidad lista los documentos publicados (vacío hoy: «se publicarán aquí antes de abrir el registro») | Buena práctica / posible requisito | Páginas públicas accesibles **antes** del registro (Gate 4) |
| Derechos ARCO | Panel «Tus derechos»: acceso/portabilidad (exportación existente) y rectificación (edición de perfil y datos) enlazan a funciones reales; cancelación y oposición declaran que **aún no están disponibles** | Posible requisito | Flujo de solicitudes y eliminación de cuenta (Gate 7); canal de atención |
| Datos opcionales | Alias y foto son opcionales; la foto se guarda sin metadatos en un espacio privado | Minimización | Clasificación jurídica de la foto como dato personal |
| Menores y datos de terceros | Aviso en la bienvenida y en Privacidad; ver `MENORES_Y_DATOS_DE_TERCEROS.md` | A determinar | Análisis jurídico |
| Información del responsable | **No se muestra ni se inventa** (nombre legal, RUC/DNI, domicilio y correo de privacidad quedan `[PENDIENTE]`) | Requisito casi seguro | Datos del titular (D2) |

## Qué NO se hizo (a propósito)
- No se afirma «cumple la Ley N.º 29733» ni se menciona inscripción ante la autoridad.
- No se redactaron textos de consentimiento ni de política.
- No hay banner de cookies: la app solo usa almacenamiento **necesario** (sesión, preferencias); si se agregan elementos opcionales habrá que revisarlo.
