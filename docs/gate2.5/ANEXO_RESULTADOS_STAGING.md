# Anexo · Resultados en staging (evidencia)

Proyecto: `deejota-staging`, organización «Deejota Staging» (plan Free), región East US (North Virginia), igual que producción. Referencia (ref): `livyghtwnlnbjbupxjrg` (captura del 2026-11-26; distinta de la de producción). Estado: Healthy, sin repositorio de GitHub, sin migraciones, sin copias de seguridad. Fecha: 2026-11-20. Ejecutado manualmente por la persona responsable en el SQL Editor. **No se aplicó ninguna migración, no se desplegó ninguna función, no se habilitó ningún proveedor ni el registro.** No se registran secretos ni valores de claves.

## A. Configuración inicial de Auth (confirmada con capturas)
| Ajuste | Valor |
| --- | --- |
| Allow new users to sign up | Apagado |
| Allow anonymous sign-ins | Apagado |
| Allow manual linking | Activado |
| Confirm email | Activado |
| Email provider | Habilitado; contraseña mínima 10; Secure email change activado; Prevent leaked passwords apagado (solo plan Pro) |
| Password requirements | Minúsculas, mayúsculas y números (captura 2026-11-26); Secure password change y Require current password apagados |
| Magic links y OTP por correo | Apagados (captura 2026-11-26) |
| Proveedores sociales (Google, Facebook, Apple, etc.) | Todos *Disabled* |
| Auth Hooks | Ninguno configurado |
| Formato de claves de API | Nuevas: `sb_publishable_…` y `sb_secret_…` (las claves antiguas se retirarán a principios de 2027). Relacionado con el riesgo R-12 |

## B. `00_precheck_historial.sql` (solo lectura)
- PostgreSQL 17.12 (aarch64), zona horaria UTC. Producción y local: PostgreSQL 17.x.
- Sin historial de migraciones; 0 tablas en `public`; 0 usuarios; 0 objetos y 0 buckets en Storage. AVISO: «vacío (esperado en staging)».
- Extensiones: `pgcrypto` y `supabase_vault` (0.3.2) instaladas; **`pg_cron` 1.6.4 y `pg_net` 0.20.4 disponibles (sin instalar)**; `pgtap` disponible (no se necesita).
- Propietarios: `auth.users` y `auth.identities` → `supabase_auth_admin`; `storage.objects` → `supabase_storage_admin`. `postgres` no es miembro de ninguno (igual que en local).
- Disparadores existentes en `storage.objects`: solo `protect_objects_delete` y `update_objects_updated_at` (plataforma); ninguno en `auth.identities`; sin políticas en `storage.objects`: **sin choques de nombre**.

## C. `01_prueba_permisos_triggers.sql` (con ROLLBACK)
```
RESULTADO DE LA PRUEBA (no es un fallo; todo se deshizo):
1) disparador sobre storage.objects: OK
2) disparador sobre auth.identities: OK
3) política sobre storage.objects: OK
```
- **Conclusión:** el rol `postgres` del proyecto alojado **puede** crear los disparadores y las políticas que necesitan M-01 y la salvaguarda de identidades. Riesgos **R-01 y R-02: levantados en cuanto a permisos**.
- **Lo que NO demuestra:** el funcionamiento de esos disparadores con subidas y vinculaciones reales, `validate-upload` desplegada, la programación de `purge-uploads` ni el límite de validaciones. **M-01 sigue «cerrado localmente, NO validado remotamente».**
- Verificación de limpieza (consulta de solo lectura de disparadores/funciones/políticas `__prueba*`), 2026-11-26: **0, 0, 0** (captura del SQL Editor). La prueba no dejó objetos.

## C2. Hallazgo local de P0 (2026-11-20)
- **El repositorio está enlazado al proyecto de PRODUCCIÓN** (`supabase/.temp/project-ref`, `linked-project.json`, fechado 2026-11-18). Corrige una afirmación anterior del plan que lo daba por vacío (error de lectura de un listado truncado). Consecuencia: ningún comando de la CLI sin destino explícito ni `--workdir` temporal; nunca `--linked`. No se ha desenlazado (decisión tuya). Ningún comando de esta fase tocó producción: las pruebas usaron `--db-url` local y `--workdir` temporal.
- Método de lotes validado en local (doc. 12 §7.5). Huella de esquema de referencia comprobada en instalación desde cero.

## C3. P0 sobre staging (2026-11-26)
Sin hallazgos bloqueantes. Detalle completo en `13_INFORME_P0.md`. La contraseña de la base de datos de staging fue restablecida por la persona responsable.

## D. Pendiente (no autorizado todavía)
Plan de aplicación controlada de las 36 migraciones; despliegue de `validate-upload`, `purge-uploads` y `exchange-rate`; habilitar `pg_cron`/`pg_net` y programar `purge-uploads`; prueba del límite de validaciones en staging (`scripts/probar-limite-validaciones.mjs --destino=staging`); auditoría de aislamiento en staging; SMTP, CAPTCHA y OAuth.
