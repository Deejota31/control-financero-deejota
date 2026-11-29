# 11. CAPTCHA (comparación, sin implementar) y estrategia de usuarios de prueba

## 11.1 CAPTCHA: estado
**Pendiente** hasta que elijas proveedor. No se contrató ni se implementó nada. Fuentes consultadas el 2026-11-20 (las cifras de planes varían entre fuentes y cambian: confirmar en las páginas oficiales): [Supabase: CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha), [Turnstile: CSP](https://developers.cloudflare.com/turnstile/reference/content-security-policy/), [Turnstile: planes](https://developers.cloudflare.com/turnstile/plans), comparativas de terceros (menor fiabilidad).

### Compatibilidad con Supabase Auth
- Supabase Auth admite **solo dos** proveedores: **hCaptcha** y **Cloudflare Turnstile** (reCAPTCHA no). Se activa en el panel de Auth (*Bot and Abuse Protection*) con la clave **secreta** del proveedor; el cliente envía un `captchaToken`.
- Protege registro, inicio de sesión y recuperación de contraseña. Error de verificación: `captcha_failed`.
- El cliente instalado (`@supabase/auth-js` 2.118.0) ya acepta `options.captchaToken` en `signUp`, `signInWithPassword`, `resetPasswordForEmail`, `signInWithOtp` y `resend` (comprobado en sus tipos). **Efecto importante:** en cuanto se active en el panel, **toda** llamada sin token falla; por eso el orden es código → pruebas con claves de prueba → activar (R-08).
- Superficies de la app que deberían llevar token: `LoginPage` (contraseña), `RecoverPage` (recuperación), `MetodosAcceso`/registro cuando se abra. El inicio de sesión social (redirección) no usa CAPTCHA en nuestro cliente.

### Cambios que exigiría en la CSP actual
La CSP de `netlify.toml` tiene `script-src 'self'` y ningún `frame-src` (cae en `default-src 'self'`). Hay que ampliarla **solo para el proveedor elegido**:
| Proveedor | Directivas que habría que añadir | Observación |
| --- | --- | --- |
| Turnstile | `script-src` y `frame-src` → `https://challenges.cloudflare.com` | Dos directivas |
| hCaptcha | `script-src`, `frame-src`, `style-src`, `connect-src` → `https://hcaptcha.com https://*.hcaptcha.com` | Cuatro directivas y amplía `style-src`; mayor superficie |
Además cambia el test `e2e-pwa/csp.spec.ts` y `verify:security` (hoy exige `default-src 'self'`, `object-src 'none'`, sin `unsafe-inline` en scripts: seguirían cumpliéndose). El Service Worker/PWA no debe cachear el script del proveedor.

### Comparación
| Criterio | Cloudflare Turnstile | hCaptcha |
| --- | --- | --- |
| Costo | Plan gratuito (cifras de límites varían según la fuente: confirmar; sin SLA en gratuito) | Nivel gratuito limitado; el modo **invisible/pasivo** suele requerir plan de pago **[VERIFICAR]** |
| Experiencia | Mayormente invisible o con una comprobación mínima; pocas veces muestra desafío visible | El nivel gratuito suele mostrar desafíos de imágenes: más fricción en móvil |
| Móvil / iOS / Android | Widget responsive; funciona en navegadores móviles y PWA (se debe probar en iOS Safari y en modo PWA instalado) | Widget responsive; los desafíos de imagen son incómodos en pantallas pequeñas |
| Accesibilidad | Menos intrusivo por diseño; sin certificación independiente conocida **[VERIFICAR]** | Declara WCAG 2.2 AA; ofrece opciones de accesibilidad **[VERIFICAR]** |
| Privacidad | Dato tratado por Cloudflare; **residencia de datos solo UE en plan Enterprise** según una fuente → en gratuito el tratamiento puede ser fuera de la UE **[VERIFICAR]** | Declara recolectar poco dato; proveedor distinto, también tercero fuera del control del proyecto |
| CSP | 2 directivas | 4 directivas |
| Integración | Muy simple; documentación oficial de Supabase con ejemplo | Simple; es el proveedor «histórico» de Supabase |
| Riesgo | Dependencia de Cloudflare | Costo si se quiere invisible |

### Recomendación provisional (a confirmar contigo)
**Turnstile**: menos fricción móvil, menor ampliación de CSP y costo nulo. Reserva: confirmar su tratamiento de datos para la **evaluación legal** (§5.4 del doc. 5: sin obligaciones legales verificadas todavía; el proveedor entraría en el inventario de encargados). Alternativa si pesa la privacidad o la UE: un proveedor europeo no admitido por Supabase Auth requeriría verificar el token **nosotros** (función propia), lo que añade superficie; **no** se recomienda ahora.
### Plan cuando elijas (sin hacer nada antes)
1. Autorización de proveedor y de crear la cuenta/clave de **prueba** (Turnstile ofrece claves de prueba que siempre pasan/fallan **[VERIFICAR]**).
2. Código del cliente (componente, `captchaToken` en las 3 pantallas, estados de error), ampliación de CSP, pruebas unitarias y E2E con claves de prueba; PWA sin caché del script.
3. Activar en el Auth de **staging**, probar C-06 en iOS/Android reales y en PWA.
4. Solo después, producción.

## 11.2 Usuarios ficticios en staging sin abrir el registro
**Principio:** `enable_signup = false` se mantiene siempre. Los usuarios de prueba se crean por la **API de administración** de Auth con la clave de servicio de staging (no pública), que **no** está sujeta al interruptor de registro y se ejecuta desde tu terminal con variables del proceso.

| Necesidad | Cómo | Estado |
| --- | --- | --- |
| Usuarios de correo/contraseña con hogar y datos | `npm run staging:sembrar -- --ejecutar --destino=staging` (guardia + `CONFIRMO_STAGING`; `--limpiar` los elimina). `email_confirm: true` evita depender del correo para las pruebas de datos | Probado en local (2 usuarios, 24 gastos; limpieza verificada); en staging, **pendiente** de proyecto |
| Probar el flujo real de **registro y confirmación por correo** (C-01…C-03) | **Ventana de prueba** corta: abrir el registro en el panel, crear 1–2 cuentas de `@<dominio de pruebas>`, **cerrarlo** y verificar `enable_signup=false` (C-08). Requiere SMTP propio | Pendiente (acción 11) |
| Cuentas sociales | Fuera de alcance: Google/Facebook siguen **deshabilitados** | — |

### ¿Bloquean `before_user_created` y el disparador de `auth.identities` las pruebas administrativas?
Revisión del código (`20261120000003`) y verificación local:
- **Gancho `before_user_created`** (`hook_before_user_created`): si el proveedor es `email` devuelve `{}` (permite) sin condiciones. Solo rechaza proveedores **distintos de email** sin correo o con `email_verified` ≠ true. Los usuarios sintéticos son de proveedor `email` → **no se bloquean**. Evidencia local: con el gancho activo en `config.toml`, la siembra creó los usuarios por la API de administración sin errores. **[VERIFICAR en staging]** si el servicio alojado invoca el gancho en altas por administración: en cualquier caso el resultado es «permite».
- **Disparador `identities_correo_verificado`** (`BEFORE INSERT` en `auth.identities`): ignora `provider = 'email'`; solo rechaza identidades de otros proveedores sin `email_verified = true` → **no bloquea** usuarios de correo. Evidencia local: la siembra y las auditorías crean usuarios por administración con el disparador instalado.
- **Bloqueo deliberado y deseable:** crear por administración un usuario con una identidad social **sin** `email_verified=true` **sí** se rechaza. Si en algún momento se necesita simular un usuario social para pruebas de datos, se hace con proveedor `email`, nunca falseando una identidad social; las pruebas sociales reales esperan a las credenciales (Gate 2.5, fase OAuth).
- **Orden en staging:** el gancho se configura en el panel **después** de aplicar la migración; antes de eso no existe y no interviene. Así la siembra puede ocurrir antes o después sin conflicto, pero conviene sembrar **después** de las migraciones (el alta crea hogar/perfil con el disparador de la base).
- **Prueba pendiente en staging (O-15 y siembra):** repetir la siembra con el gancho y el disparador instalados y confirmar 0 rechazos; probar que una identidad social sin verificar sí se rechaza.
