# 5. Riesgos, costos, privacidad y acciones que requieren tu autorización

## 5.1 Matriz de riesgos
Severidad: A = alta, M = media, B = baja. Probabilidad estimada sin evidencia de staging.
| ID | Riesgo | Sev. | Prob. | Mitigación / acción | Bloquea |
| --- | --- | --- | --- | --- | --- |
| R-01 | El proyecto alojado **no permite** disparadores sobre `storage.objects` | A | M | `01_prueba_permisos_triggers.sql` antes de migrar; alternativa 2.7 (subida mediada por función) | M-01 remoto |
| R-02 | El proyecto alojado no permite el disparador sobre `auth.identities` | A | M | Solo gancho `before_user_created`; no habilitar proveedores sociales | OAuth público |
| R-03 | Supabase vincula automáticamente por correo y el proveedor declara verificado un correo que no lo es | A | B–M | Disparador `email_verified`, *Confirm email* activado, prueba O-12; Facebook deshabilitado por defecto | Facebook |
| R-04 | Facebook no entrega `email_verified` ni correo fiable | M | A | Alternativas A–D (doc. 3, §3.4) | Facebook |
| R-05 | Fuga de secretos (service key, secretos OAuth, SMTP) en repositorio/logs | A | B | Guardia, `verify:security`, secretos solo en paneles/variables de proceso; rotación si se expone | Todo |
| R-06 | Conexión accidental de staging a producción (o al revés) | A | B | Proyecto, claves y URLs separados; `verificar-entorno.mjs`; `exigirStaging`; `VITE_EXPECTED_SUPABASE_REF` | Todo |
| R-07 | Datos personales reales en staging | A | B | Solo sintéticos; correos de dominio de pruebas; revisión previa de cualquier carga | Legal |
| R-08 | Activar captcha antes de que el cliente lo soporte → nadie puede entrar | M | M | Orden: código, prueba, activar | Acceso |
| R-09 | Entregabilidad de correo (SPF/DKIM/DMARC mal configurados) → confirmaciones/recuperaciones en spam | M | M | Pruebas C-01…C-03; DMARC gradual | Registro |
| R-10 | Cron de `purge-uploads` sin ejecutar → acumulación de pendientes | M | M | Verificación de ciclos; alerta de última ejecución; tope por hogar | M-01 remoto |
| R-11 | Abuso de validación/subida (llenado de Storage, `upload_rejections`) | M | M | Límite por usuario en la función; tope de pendientes; cuotas del plan | M-01 remoto |
| R-12 | Claves nuevas (`sb_…`) vs. verificación JWT en la puerta de las funciones | M | M | Probar en staging; `--no-verify-jwt` solo para `purge-uploads` con comprobación interna | Despliegue |
| R-13 | Diferencias entre `supabase start` (local) y el servicio alojado (versiones de Auth/Storage, configuración) invalidan resultados locales | M | M | Repetir allí las pruebas críticas; no extrapolar | Todo |
| R-14 | Migraciones pendientes en producción aplicadas en orden distinto o parcial | A | B | Plan de despliegue; `--dry-run`; precheck del historial real; respaldo | Producción |
| R-15 | Las migraciones `…119` (multimoneda) siguen sin confirmar en producción | M | M | Confirmar en lectura el historial de producción **solo con tu autorización** | Producción |
| R-16 | Costo inesperado (límites del plan gratuito, correos, almacenamiento, funciones) | B | M | 5.2; revisar cuotas; apagar staging al terminar | — |
| R-17 | Textos legales y normativa peruana sin verificar | A | A | Tarea de verificación (5.4); no publicar documentos | Registro público |
| R-18 | Páginas legales públicas y URL de eliminación de datos exigidas por Meta no existen | M | A | Gate 3; Facebook no pasa a Live sin ellas | Facebook Live |
| R-19 | Variaciones en la política de Google/Meta (verificación de app, revisión) | B | M | Alcances mínimos; modo Testing/Desarrollo en staging | OAuth producción |
| R-20 | Tiempo de espera/arranque en frío de funciones afecta la UX de validación | B | M | Medir en staging; reintentos ya soportados en el cliente | — |
| R-21 | **El repositorio local está enlazado al proyecto de PRODUCCIÓN** (`supabase/.temp/project-ref`, desde 2026-11-18): un comando de la CLI sin destino explícito, con `--linked`, o lanzado desde la raíz del repo, actuaría sobre producción (descubierto en P0) | A | M | Todo comando de staging lleva destino explícito (`--db-url`/`--project-ref`) **y** `--workdir` temporal sin `.temp`; lista blanca de comandos en P0; `--linked` prohibido; **no** se desenlaza sin decisión de la persona responsable; avisos en el script y en la guía | Todo comando de la CLI |
| R-22 | La cadena de conexión, al usarse con `--db-url`, es un argumento de la CLI: visible para otros procesos del equipo mientras corre (no se imprime ni se guarda) | M | B | Sesión de PowerShell de uso exclusivo, historial desactivado, contraseña de BD rotada al terminar (P12); `psql` usa variables `PG*` del proceso hijo, nunca argumentos | Rotación al cerrar |
| R-23 | El proyecto de **producción** tiene un repositorio de GitHub conectado (visto el 2026-11-26): según su configuración, un merge podría aplicar migraciones a producción automáticamente | A | **[VERIFICAR]** | Revisar Settings → Integrations de producción sin modificar nada, antes de cualquier merge a `main` | Merge a `main` |
| R-24 | El disparador sobre `auth.users` y el `insert` en `storage.buckets` no entraron en la prueba de permisos de staging | M | B | Postchecks de A1; parada si se rechazan (recrear staging) | P1 |

## 5.2 Costos potenciales (estimaciones; **no se ha contratado ni activado nada**)
Todas las cifras son orientativas y deben **confirmarse en las páginas oficiales de precios** antes de decidir; los planes cambian.
| Concepto | Posible costo | Comentario |
| --- | --- | --- |
| Proyecto Supabase de staging | Plan gratuito (si hay cupo de proyectos y cumple los límites) o plan de pago por proyecto/mes | El plan gratuito suele limitar proyectos activos, pausa por inactividad y algunas funciones; `pg_cron`/`pg_net`/Vault y SMTP propio **[VERIFICAR]** que estén disponibles en ese plan |
| Netlify (sitio de staging) | Normalmente dentro de lo ya contratado; revisar créditos/minutos de build | Un sitio adicional o *branch deploy* |
| Dominio / subdominio de staging | Un subdominio de un dominio existente: sin costo; dominio nuevo: cuota anual | Necesario para SPF/DKIM/DMARC |
| SMTP transaccional | Plan gratuito o de prueba de varios proveedores; pago por volumen si se excede | Solo volumen de pruebas en staging |
| Google Cloud (OAuth) | Sin costo para el consentimiento OAuth básico | Requiere cuenta de Google Cloud (puede pedir método de pago para crear el proyecto **[VERIFICAR]**) |
| Meta Developers | Sin costo | Verificación de empresa solo si se pidiera acceso avanzado |
| CAPTCHA | Turnstile/hCaptcha: nivel gratuito | |
| Tiempo del equipo | Estimación: 2–4 jornadas de configuración + pruebas, más desarrollo de límites/captcha/`staging` en código | Sin contar la verificación legal |
**Recomendación de contención:** crear staging solo cuando vayas a ejecutar el Gate 2.5; pausar o eliminar el proyecto al terminar y conservar el anexo de evidencia.

## 5.3 Acciones manuales que debo autorizar (una por una)
Marca cada una con tu aprobación explícita; hasta entonces **no se hace ninguna**.
| # | Acción | Quién la ejecuta | Riesgo/costo |
| --- | --- | --- | --- |
| 1 | Crear el proyecto Supabase de **staging** (y elegir plan) | Tú, en el panel | Posible costo (5.2) |
| 2 | Crear el sitio de Netlify de staging y sus variables | Tú | Bajo |
| 3 | Elegir/registrar el dominio o subdominio de staging | Tú | Posible costo |
| 4 | Crear el proyecto de Google Cloud de staging y el cliente OAuth | Tú | Posible método de pago |
| 5 | Crear la app de Meta de staging (modo Desarrollo) y usuarios de prueba | Tú | Sin costo |
| 6 | Elegir y abrir cuenta con un proveedor SMTP (y su dominio verificado) | Tú | Posible costo |
| 7 | Crear los registros DNS (SPF/DKIM/DMARC) | Tú | Bajo |
| 8 | Entregarme (por variables de proceso, **no por chat ni archivos**) la clave privilegiada de staging para ejecutar las pruebas | Tú | Sensible: rotación al terminar |
| 9 | Autorizarme a aplicar las migraciones en **staging** y a desplegar las Edge Functions de **staging** | Tú → yo | Bajo (proyecto vacío) |
| 10 | Autorizarme a programar `purge-uploads` en staging | Tú → yo | Bajo |
| 11 | Abrir y cerrar el registro en staging durante ventanas de prueba | Tú | Bajo (se vuelve a cerrar) |
| 12 | Habilitar Google y, después, Facebook en staging (uno a uno) | Tú | Bajo |
| 13 | Autorizar el desarrollo de código previo: `VITE_APP_ENV=staging`, captcha en el cliente, límite de validaciones, variante protegida de la auditoría, generador de datos sintéticos. **Alcance y estado detallados en `10_ACCION_13_Y_AUDITORIA_SECRETOS.md`**: 4 de 5 implementados localmente; el CAPTCHA queda pendiente porque exige un servicio externo | Tú → yo | Bajo |
| 14 | (Más adelante, aparte) lectura del historial de migraciones de **producción** para confirmar qué está aplicado | Tú | Solo lectura |
**Nunca** se me deben compartir secretos por el chat; se pasan como variables de entorno del proceso o se escriben directamente en los paneles.

## 5.4 Privacidad y legislación peruana (se mantiene como borrador)
**Obligaciones legales verificadas: NINGUNA todavía.** La matriz `docs/identidad/LEGAL_APPLICABILITY_PERU.md` está en estado «NO VERIFICADO». Reglas:
- Los documentos legales **siguen como borradores** y no se publican. La tabla `legal_documents` se mantiene **vacía**.
- No se registra ningún consentimiento automáticamente: ni al iniciar sesión con Google/Facebook ni al vincular (prueba O-14). El único consentimiento que registra el producto es la casilla de mayoría de edad, por acción explícita.
- **Antes de publicar** cualquier texto: completar `docs/identidad/TAREA_VERIFICACION_LEGAL.md` con fuentes oficiales (El Peruano, SPIJ, gob.pe/Autoridad de Protección de Datos Personales, Indecopi) y validación jurídica.
- **Datos pendientes del responsable del tratamiento** (no se inventan): nombre legal o razón social; RUC/DNI; domicilio; correo de privacidad; canal de atención de derechos; delegado/responsable de atención (si corresponde); fecha de vigencia; encargados y **regiones** de cada proveedor (Supabase, Netlify, Google, Meta, SMTP); decisión sobre edad mínima y menores (D4).
- **Separación de contenidos** en todo documento: (1) *obligación legal verificada* (cita de la fuente oficial, versión y fecha), (2) *requisito de plataforma* (p. ej. Meta exige URL de política y de eliminación de datos), (3) *recomendación técnica o de buenas prácticas* (p. ej. DMARC gradual, retención mínima). Hoy solo existen los grupos 2 y 3; el grupo 1 está vacío.
- **Staging y datos personales:** solo sintéticos; los correos de prueba pertenecen al dominio de pruebas; no se importan datos de producción.
