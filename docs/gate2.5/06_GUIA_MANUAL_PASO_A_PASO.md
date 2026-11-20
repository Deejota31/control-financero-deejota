# 6. Guía manual paso a paso (para cuando autorices cada acción)

> Los nombres de menús pueden cambiar; los pasos indican la intención. **[VERIFICAR]** = confirmar en el panel/documentación vigente. Regla: ningún secreto se pega en chats, archivos del repositorio ni capturas; se escribe directamente en el panel correspondiente.

## A. Supabase — proyecto de staging
1. Panel de Supabase → *New project*. Nombre `deejota-staging`. Contraseña de base de datos **nueva y distinta** (gestor de contraseñas). Región: elegir y **anotar** (afecta el inventario de datos y la transferencia internacional; para pruebas la más cercana disponible).
2. Anotar: *Project ref* (`<REF-STAGING>`), URL y la clave pública (*publishable/anon*). **No** copiar la clave privilegiada a ningún archivo.
3. Authentication → URL Configuration: *Site URL* = URL del front de staging; *Redirect URLs* = solo `https://staging.<dominio>/**`.
4. Authentication → Sign In / Providers: **desactivar** *Allow new users to sign up*; activar *Confirm email*; activar *Manual linking*; dejar todos los proveedores apagados.
5. Authentication → Password: longitud mínima 10; requisitos minúsculas+mayúsculas+números; protección de contraseñas filtradas si existe **[VERIFICAR]**.
6. Authentication → Hooks: *Before user created* → función Postgres `public.hook_before_user_created` (existe tras aplicar la migración `…120000003`; hasta entonces dejarlo sin configurar).
7. Authentication → Rate Limits y Attack Protection: valores de `03_…` §3.7; captcha solo cuando el cliente lo soporte.
8. SQL Editor → ejecutar `supabase/staging/00_precheck_historial.sql` y `01_prueba_permisos_triggers.sql`; **guardar los resultados** y pasármelos (sin secretos).
9. Database → Extensions: habilitar `pg_cron` y `pg_net` si el precheck los muestra disponibles **[VERIFICAR]**; Vault disponible.
10. Settings → API: confirmar el formato de claves (clásicas JWT o `sb_…`) y anotarlo (afecta R-12).
11. Settings → Logs/Reports: confirmar que los logs de Auth, API y Edge Functions están visibles.
12. (Tras tu autorización 9) aplicar migraciones y desplegar funciones **con la CLI vinculada solo a staging** (ver `02_…`).

## B. Netlify — sitio de staging
1. Nuevo sitio (o *branch deploy*) para la rama de staging. Variables del contexto: `VITE_APP_ENV=staging`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (públicas de staging), `VITE_OAUTH_PROVIDERS` vacío.
2. No copiar variables del sitio de producción. Verificar con `verificar-entorno.mjs` sobre un archivo local equivalente antes de desplegar.
3. Tras el despliegue: `curl -I https://staging.<dominio>` → cabeceras CSP/HSTS presentes; consola del navegador sin violaciones.

## C. Google Cloud — OAuth de staging
1. console.cloud.google.com → proyecto **nuevo** `deejota-staging-oauth` (no el de producción).
2. *APIs & Services → OAuth consent screen*: tipo **External**, nombre de la app, correo de soporte, dominio autorizado (`<dominio>`), estado **Testing**; *Test users*: añadir **solo** las cuentas de prueba creadas para esto. Alcances: `openid`, `email`, `profile`.
3. *Credentials → Create credentials → OAuth client ID → Web application*.
   - *Authorized JavaScript origins*: `https://staging.<dominio>`.
   - *Authorized redirect URIs*: `https://<REF-STAGING>.supabase.co/auth/v1/callback`.
4. Copiar *Client ID* y *Client secret* **directamente** a Supabase staging → Authentication → Providers → Google → Enable. «Skip nonce check» apagado.
5. No habilitar el proveedor en el front hasta tu autorización 12 (`VITE_OAUTH_PROVIDERS` sigue vacío).
6. Para producción (Gate posterior): proyecto y cliente **distintos**; la pantalla de consentimiento exigirá URLs de política de privacidad y términos **[VERIFICAR]**.

## D. Meta Developers — Facebook Login de staging
1. developers.facebook.com → *My Apps → Create App* → caso de uso de inicio de sesión con Facebook (tipo Consumer) **[VERIFICAR nombres vigentes]**. Nombre `deejota-staging`. La app permanece en modo **Desarrollo**.
2. Producto *Facebook Login → Settings*: *Valid OAuth Redirect URIs* = `https://<REF-STAGING>.supabase.co/auth/v1/callback`.
3. *App Roles → Test Users*: crear 3 usuarios de prueba (F1 con correo, F2, F3 según lo que la plataforma permita) **[VERIFICAR]**; nunca cuentas personales de terceros.
4. Permisos: `email` y `public_profile` (estándar).
5. *App Settings → Basic*: copiar *App ID* y *App Secret* **directamente** a Supabase staging → Providers → Facebook. No se rellenan aún URL de privacidad ni de eliminación de datos (no existen; solo hacen falta para Live).
6. Anotar el comportamiento observado del correo (llega/no llega, verificado/no) en la matriz O-09/O-10.

## E. Correo transaccional (SMTP) y DNS
1. Elegir proveedor (tu autorización 6). Crear la cuenta y añadir el **subdominio de envío** de staging.
2. En el DNS del dominio: crear los registros SPF, DKIM y DMARC (`03_…` §3.5) con los valores que entregue el proveedor. Esperar la propagación y pulsar *Verify* en el proveedor.
3. Supabase staging → Authentication → SMTP Settings: remitente (`no-reply@mail-staging.<dominio>`), host, puerto, usuario y contraseña **escritos directamente en el panel**.
4. Authentication → Email Templates: pegar las plantillas en español (neutras, sin datos de más; el pie con datos del responsable queda `[PENDIENTE]`).
5. Enviar correos de prueba a buzones de varios proveedores; revisar cabeceras *Authentication-Results* (SPF/DKIM/DMARC = pass).
6. Rotar la credencial SMTP al terminar la fase de pruebas.

## F. Captura de evidencias (cada paso)
Capturas de configuración (sin secretos), resultados de los SQL, salida de la CLI (`functions list`, historial de migraciones), JSON de las auditorías y la matriz O-/M-/C- completada. Se archivan en una carpeta privada de pruebas (no versionada) y su resumen se anexa a `docs/identidad/GATE2_INFORME.md`.

## G. Cierre y limpieza de staging
- Verificar `enable_signup = false` y proveedores apagados; rotar claves usadas; borrar usuarios sintéticos y objetos de prueba; pausar o eliminar el proyecto si no se seguirá usando; revocar a los usuarios de prueba de las apps de Google/Meta.
