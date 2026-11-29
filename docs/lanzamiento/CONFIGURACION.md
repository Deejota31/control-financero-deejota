# Configuración de lanzamiento

Nada de esto está activado. Pruébalo primero en staging. Las claves secretas van **solo** en los paneles, nunca en el repositorio ni en variables `VITE_*`.

## 1. Dominio y DNS
1. Contratar el dominio (decisión tuya).
2. Netlify → *Domain management*: añadirlo y crear en tu DNS **los registros que muestre el panel**. HTTPS lo emite Netlify.
3. Supabase → *Authentication → URL Configuration*: `Site URL` = `https://tudominio`; `Redirect URLs` = `https://tudominio/**`.
4. HSTS sigue sin `includeSubDomains` hasta confirmar que todos los subdominios usan HTTPS.

## 2. Correo transaccional (SMTP)
1. Elegir proveedor (ver `docs/gate2.5/09_EVALUACION_SMTP.md`) y verificar el dominio: registros **SPF**, **DKIM** y **DMARC** que indique el proveedor (empezar con `p=none` y revisar informes).
2. Supabase → *Authentication → Emails → SMTP Settings*: servidor, puerto, usuario, contraseña, remitente.
3. Plantillas: copiar [`confirmacion.html`](../../supabase/templates/confirmacion.html) en *Confirm signup* y [`recuperacion.html`](../../supabase/templates/recuperacion.html) en *Reset password*.
4. Ajustar *Rate Limits* de correo y probar entrega, confirmación y recuperación.

## 3. Cloudflare Turnstile (anti-bots)
**El orden importa:** si se activa en Supabase antes de publicar la clave en la aplicación, **nadie puede iniciar sesión**.
1. Cloudflare → *Turnstile* → crear sitio para tu dominio.
2. Netlify: `VITE_TURNSTILE_SITE_KEY` (clave pública) y publicar. La CSP ya permite `challenges.cloudflare.com`.
3. Supabase → *Authentication → Attack Protection*: activar CAPTCHA, proveedor Turnstile, **clave secreta**.
4. Probar acceso, recuperación, registro, vincular método y eliminar cuenta. No está probado contra Turnstile real.

Con CAPTCHA activo, las pruebas automáticas de staging que inician sesión con contraseña dejan de funcionar: usar para ellas las claves de prueba de Cloudflare.

## 4. Google (opcional)
1. Google Cloud → pantalla de consentimiento (dominio, privacidad y términos publicados) → cliente OAuth web, permisos `openid email profile`.
2. URI de redirección: `https://<referencia>.supabase.co/auth/v1/callback`.
3. Supabase → *Providers → Google*: ID y secreto. Netlify: `VITE_OAUTH_PROVIDERS=google`.
4. Antes de abrirlo, ejecutar las pruebas de `docs/identidad/OAUTH_DIAGNOSTICO_Y_POLITICA.md` (Supabase vincula automáticamente cuentas con el mismo correo verificado).

**Facebook permanece deshabilitado.**

## 5. Documentos legales y consentimiento
Partir de los borradores de [`legal/`](legal/) y de `docs/identidad/DATA_INVENTORY_PERU.md`. **Requieren revisión jurídica.** Una vez publicados en una dirección pública:

```sql
insert into public.legal_documents (doc_type, version, title, url, sha256, published_at) values
  ('terminos',   '1.0', 'Términos y Condiciones', 'https://tudominio/terminos.html',   '<sha256 del archivo publicado>', now()),
  ('privacidad', '1.0', 'Política de Privacidad', 'https://tudominio/privacidad.html', '<sha256 del archivo publicado>', now());
```
Desde ese momento no se puede terminar la configuración inicial sin aceptarlos. Las cuentas que ya la terminaron **no** vuelven a aceptar una versión nueva: si la ley lo exige, falta implementar ese aviso.

## 6. Datos personales: operación (SQL administrativo)
- Solicitudes pendientes: `select id, type, status, created_at, detail from public.data_requests where status in ('recibida','en_revision') order by created_at;`
- Responder: `select public.atender_solicitud_datos('<id>', 'atendida', 'Respuesta…', date '2027-01-31');` (la fecha límite la fijas tú según la norma). **No hay avisos automáticos**: revisa la lista periódicamente.
- Definir un plazo, solo tras validación jurídica: `update public.politica_retencion set dias = <n>, validado_por = '<quién>', validado_el = current_date where categoria = '<categoría>';` Simular: `select * from public.aplicar_retencion(true);` Aplicar: `aplicar_retencion(false)`. No hay tarea programada.
- Habilitar la eliminación de cuenta, solo tras decidir qué debe conservarse: `update public.ajustes_privacidad set eliminacion_habilitada = true, actualizado_el = now();`
- Una eliminación que quede a medias: `select id, requested_at from public.account_deletions where status = 'en_proceso';` la persona puede repetirla; si la cuenta de acceso ya no existe, `select public.finalizar_eliminacion_cuenta('<id>');`.

Decisiones pendientes de validación: plazos de retención; si algo debe conservarse tras eliminar una cuenta (hoy se borra todo salvo una constancia sin identificadores y el tipo, estado y fechas de las solicitudes); copias de seguridad del proveedor; plazos y canal de respuesta; hogares compartidos (hoy requieren atención manual).

## 7. Registro público: abrir en este orden
1. Producción actualizada y probada ([PRODUCCION.md](PRODUCCION.md)).
2. Dominio, SMTP y Turnstile funcionando.
3. Textos legales publicados.
4. Gancho *Before User Created* activo; *Confirm email* activo; contraseña de 10 caracteres con mayúscula, minúscula y número.
5. Netlify: `VITE_SIGNUP_ENABLED=true` (la pantalla solo aparece si además hay Turnstile).
6. **Último paso, con tu autorización:** Supabase → *Allow new users to sign up*. Para cerrar de nuevo, desactivarlo.
