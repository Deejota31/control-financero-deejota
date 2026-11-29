# 3. Auth, OAuth, SMTP y antiabuso (configuración preparada, nada activado)

> Convención: **[VERIFICAR]** = dato que depende de la versión/plan de Supabase, Google o Meta vigentes y que se debe confirmar en su documentación oficial y en el propio panel durante la ejecución autorizada. Este documento no afirma comportamientos externos como hechos.

## 3.1 Auth de staging — lista de configuración
| Ajuste (Supabase → Authentication) | Valor en staging | Motivo |
| --- | --- | --- |
| Site URL | `https://staging.<dominio>` (URL del front de staging) | Solo el front de staging |
| Redirect URLs | `https://staging.<dominio>/**` y, si se usan previews, su patrón exacto. **Sin** `localhost`, sin comodines de dominios ajenos, sin la URL de producción | Evita redirecciones a otros orígenes |
| Allow new users to sign up | **Desactivado**; se activa solo en ventanas de prueba de OAuth/registro y se desactiva al terminar (registrar fecha/hora) | D1: el registro público sigue cerrado |
| Confirm email | **Activado** | Prerrequisito de apertura (anti-apropiación) |
| Contraseña | Mínimo 10 con minúsculas, mayúsculas y números; protección de contraseñas filtradas si el plan la ofrece **[VERIFICAR]** | Coincide con el cliente y con producción |
| Secure password change / reautenticación para cambiar correo | Activado | Coherente con la política de reautenticación del cliente. Revisar la interacción con el flujo de recuperación |
| Manual linking | **Activado** | `linkIdentity` desde la sesión iniciada |
| Hook *Before User Created* | Activar con `public.hook_before_user_created` | Rechaza identidades sociales sin correo verificado |
| Providers | Todos **apagados** al inicio; Google y Facebook se encienden uno a uno con credenciales de **staging** | D3 |
| SMTP personalizado | Proveedor de pruebas + subdominio de staging (3.5) | El SMTP integrado está limitado **[VERIFICAR]** |
| Attack Protection (captcha) | Preparado (3.6); se enciende cuando el cliente lo soporte | |
| Rate limits | Valores de 3.7 | |
| Duración de sesión / inactividad | Valores por defecto en la primera fase; evaluar `timebox`/inactividad si el plan lo permite **[VERIFICAR]** | |
| MFA | Fuera de alcance del Gate 2.5; dejar apagado y documentado | |

Cada ajuste se anota (captura o exportación de la configuración, **sin secretos**) en el anexo de evidencia.

## 3.2 Google OAuth (staging)
1. Proyecto de Google Cloud **exclusivo de staging** (no el de producción). Pantalla de consentimiento *External*, en modo **Testing** con usuarios de prueba explícitos (así solo cuentas autorizadas pueden entrar).
2. Alcances mínimos: `openid`, `email`, `profile` (no sensibles).
3. Credencial *OAuth client ID – Web application*: *Authorized redirect URI* = `https://<REF-STAGING>.supabase.co/auth/v1/callback`; *Authorized JavaScript origins* = URL del front de staging.
4. Client ID/Secret → solo en Supabase staging (Providers → Google). Dejar «Skip nonce check» desactivado.
5. Pruebas con cuentas de Google creadas para esto (ver doc. 4, matriz OAuth). **Verificación del correo:** Google entrega `email_verified`; se confirma en la prueba, no se asume.

## 3.3 Meta (Facebook) OAuth (staging)
1. App de Meta for Developers **exclusiva de staging**, tipo Consumer, producto *Facebook Login*, en modo **Desarrollo**; las pruebas usan *Test Users* y cuentas de roles de la propia app (no personas reales ajenas).
2. *Valid OAuth Redirect URIs*: `https://<REF-STAGING>.supabase.co/auth/v1/callback`. Permisos: `email`, `public_profile`.
3. Datos requeridos por Meta antes de pasar a **Live** (producción, no staging): URL de política de privacidad, URL o instrucciones de eliminación de datos, categoría, ícono. **Ninguno existe aún** (dependen del Gate 3/legal).
4. App ID / App Secret → solo en Supabase staging.

## 3.4 Protección contra apropiación de cuentas y vinculación (el punto crítico)
**Hechos del repositorio:** la aplicación nunca vincula por coincidencia de correo; `linkIdentity` exige sesión; el cliente pide confirmar contraseña si el último inicio de sesión tiene más de 10 minutos; `hook_before_user_created` y el disparador de `auth.identities` rechazan identidades sin `email_verified = true`.
**Hecho de plataforma a confirmar [VERIFICAR]:** al iniciar sesión con un proveedor, Supabase puede **vincular automáticamente** la identidad a un usuario existente con el mismo correo verificado; esto no se desactiva con un ajuste simple. Por eso la protección real son (a) la verificación del correo por el proveedor y (b) nuestro disparador.

**Preguntas que staging debe responder con evidencia** (cada una = una prueba del doc. 4):
1. Con Google y correo coincidente verificado → ¿se vincula al usuario existente o crea uno nuevo? ¿El perfil/hogar se conservan y no se duplican?
2. Con Facebook → ¿llega `email_verified`? ¿Llega el correo siempre? ¿Qué pasa si la cuenta de Facebook solo tiene teléfono?
3. Con un correo **no verificado** del proveedor → ¿lo rechaza el gancho (cuenta nueva) y el disparador (vinculación)? ¿Con qué mensaje llega al usuario?
4. Cuenta de correo/contraseña **sin confirmar** creada con el correo de la víctima, luego inicio con Google de la víctima → ¿qué ocurre? (con *Confirm email* activado no debería poder crearse útilmente).
5. Desvincular el último método → rechazado. Desvincular uno de dos → permitido; la sesión sigue.
6. Cancelar el flujo OAuth en el proveedor → regreso con mensaje claro; sin sesión; sin filas huérfanas (`auth.identities`/`profiles`/`households` sin cambios).

**Si Facebook no ofrece garantías suficientes de correo verificado — alternativas ordenadas (recomendación: A):**
- **A. Mantener Facebook deshabilitado** (no hay riesgo; Google + correo cubren el acceso). Es la opción por defecto hasta tener evidencia clara.
- **B. Facebook solo como método *vinculado* a una cuenta ya creada**, con reautenticación y sin vinculación automática; requiere confirmar en staging que el disparador evita la vinculación automática y que el rechazo es limpio; si no, no se usa.
- **C. Verificación propia por código:** tras el retorno de Facebook, exigir un código enviado al correo de la cuenta antes de activar el acceso (código de un solo uso). Es una funcionalidad nueva (Edge Function + tabla), con coste de desarrollo y superficie de ataque: solo si el producto exige Facebook.
- **D. Sustituir Facebook** por otro proveedor con verificación de correo documentada.
Si ninguna se valida, **Facebook queda como bloqueo explícito** para el registro público.

## 3.5 Correo transaccional (SMTP) — preparado, sin contratar
**Requisitos:** dominio propio (staging: subdominio, p. ej. `mail-staging.<dominio>`), **SPF**, **DKIM**, **DMARC**, remitente `no-reply@…` y `soporte@…` (**pendiente de definir**), manejo de rebotes/quejas, límites de envío, plantillas en español, registro de entregas.
Candidatos a evaluar (sin recomendación de contratación): Resend, Postmark, Amazon SES, Brevo. Criterios: región/subencargados, verificación de dominio, SMTP + API, *sandbox*, plan gratuito o de prueba **[VERIFICAR]**, reputación y soporte en español.
**Registros DNS (plantillas; los valores exactos los da el proveedor):**
| Registro | Tipo | Nombre | Valor (forma) |
| --- | --- | --- | --- |
| SPF | TXT | `mail-staging.<dominio>` | `v=spf1 include:<proveedor> -all` |
| DKIM | TXT/CNAME | `<selector>._domainkey.mail-staging.<dominio>` | el que entrega el proveedor |
| DMARC | TXT | `_dmarc.mail-staging.<dominio>` | `v=DMARC1; p=none; rua=mailto:dmarc@<dominio>` (empezar en `none`; subir a `quarantine`/`reject` tras observar) |
**Plantillas** (Authentication → Email Templates; variables propias de Supabase **[VERIFICAR]**): *Confirmación de registro*, *Recuperación de contraseña*, *Cambio de correo*, *Cambio de contraseña (aviso)*, *Invitación* (no se usa), *Magic link* (no se usa). Reglas de redacción: sin datos del usuario más allá del necesario, enlace único, caducidad indicada, texto neutro que **no revele** si la cuenta existe, sin marcas de terceros, pie con los datos del responsable **solo cuando estén definidos** (`[PENDIENTE]` mientras tanto).
**Pruebas:** entrega a buzones de prueba de varios proveedores, revisión de cabeceras (SPF/DKIM/DMARC en *pass*), prueba de *spam score*, caducidad del enlace, enlace reutilizado, correo con alias `+`.

## 3.6 CAPTCHA
Proveedor candidato: Cloudflare Turnstile o hCaptcha **[VERIFICAR vigencia y soporte en Supabase]**. **Tarea de código previa:** el cliente debe obtener el token del widget y enviarlo en inicio de sesión, registro y recuperación (`options.captchaToken`); **activar el captcha en Supabase sin ese soporte rompe el acceso**, por lo que el orden es: (1) implementar y probar en local/staging con claves de prueba del proveedor, (2) activar en el panel. Claves de prueba y de producción separadas; la clave privada solo en Supabase.

## 3.7 Límites de tasa y abuso
| Control | Propuesta inicial (ajustar con datos) |
| --- | --- |
| Supabase → Rate Limits | Correos/hora bajos (p. ej. 10), inicios de sesión por IP y por 5 min restringidos, verificaciones OTP restringidas **[VERIFICAR rangos permitidos por plan]** |
| Validación de archivos | **Código previo:** límite por usuario en `validate-upload` (p. ej. máximo 30 validaciones/minuto y 200/día; rechazos contados aparte) con tabla de conteo y respuesta 429; evita llenar `upload_rejections` y Storage |
| Subidas pendientes | `purge-uploads` ya acota las pendientes; añadir tope de objetos pendientes por hogar |
| Eliminación de cuenta / exportación (Gate 3) | Límites propios |
| Registro de eventos | Registrar intentos fallidos y bloqueos en logs; alerta ante picos |

## 3.8 Protección contra enumeración de cuentas
- **Ya existente:** recuperación de contraseña responde igual exista o no el correo (probado); el inicio de sesión devuelve un mensaje genérico.
- **A comprobar en staging [VERIFICAR]:** registro con correo ya existente (con *Confirm email* activado la respuesta debería ser indistinguible); mensajes de error de OAuth y vinculación (no deben revelar si un correo tiene cuenta); **tiempos de respuesta** comparables entre correo existente e inexistente; el límite de tasa aplica igual en ambos casos.
- Prueba automatizada propuesta: enviar N solicitudes de recuperación/registro para correos existentes e inexistentes y comparar cuerpo, código HTTP y distribución de tiempos (umbral definido en el doc. 4).
