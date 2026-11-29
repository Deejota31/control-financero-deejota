# Publicar en producción sin romperla

**Ejecutado el 2026-11-28:** 40 migraciones, 4 funciones, limpieza horaria y publicación (`main` en `c714638`). Fusionar a `main` publica automáticamente. La auditoría de abajo es del 2026-11-26.

## Restaurar desde un respaldo

Los respaldos de `scripts/produccion/respaldar.mjs` quedan en `%LOCALAPPDATA%\deejota-produccion\respaldos\<fecha>\`: `base.dump`, `storage\` y `manifiesto.json` (huella para comparar).
1. No restaurar encima de la base en uso: crear un proyecto o base vacía.
2. `pg_restore -f - base.dump`, quitar las líneas `ALTER TABLE … SET (pg_attver=…)` y cargar el resultado con `psql` (así lo hace la comprobación del propio script, que restauró sin errores en local). La restauración en un proyecto alojado de Supabase **no está probada**.
3. Subir los archivos de `storage\<bucket>\<ruta>` por la API de Storage y comparar recuentos y huellas con el manifiesto.
4. Para volver a la aplicación anterior: Netlify → *Deploys* → publicar el despliegue previo. La versión anterior no puede adjuntar comprobantes nuevos con la base actual.

## Qué puede desplegar solo

| Evento | Efecto observado o probable | Cómo se comprobó |
|---|---|---|
| Abrir o actualizar un PR | Netlify publica una vista previa (`deploy-preview-N`) | Comentario y *checks* de Netlify en el PR #6 |
| Fusionar o hacer push a `main` | Netlify publica producción (probable) | **Sin confirmar**: revisar en el panel |
| Push a `develop` sin PR abierto | Sin efecto observado | No hay *checks* ni despliegues asociados |
| GitHub Actions / webhooks del repositorio | No hay ninguno | API de GitHub |
| Supabase (integración con GitHub) | Parece apuntar a `db-control-financero-deejota`, que solo tiene un README | **Sin confirmar**: revisar en el panel |

`main` no tiene protección de rama ni reglas. El repositorio es público (con detección de secretos y bloqueo de push activos).

**Antes de cualquier push o PR, comprueba:**
1. Netlify → *Build & deploy*: rama de producción y ramas que se publican. Desactiva la publicación automática (*Stop auto publishing* / *Lock*) durante el paso a producción.
2. Netlify → *Environment variables*: que las vistas previas **no** usen las variables de producción (si las usan, cada PR habla con la base real).
3. Supabase producción → *Integrations*: qué repositorio y rama están conectados, y que no aplique migraciones sola.
4. GitHub → protege `main` (exigir PR; sin push directo).

## Fondos multimoneda (PR #6)

El PR #6 se fusionó a `main` el 2026-11-19, unos seis minutos después de la vista previa, y exigía aplicar antes cinco migraciones. Desde GitHub no se puede saber si se aplicaron. Ejecuta [`comprobar_produccion_fondos.sql`](comprobar_produccion_fondos.sql).

El código de `main` tiene además dos fallos que la revisión automática del PR señaló y siguen allí (corregidos en `develop`): un gasto con residuo de S/ 0,01 hacia un fondo en dólares no se puede guardar (`20261127000002`), y el detalle de un fondo en dólares rotula soles como dólares.

## Respaldo (obligatorio antes de migrar)

- El plan gratuito de Supabase no ofrece copias descargables automáticas; los planes de pago sí (diarias; recuperación a un punto en el tiempo como extra). Verifícalo en *Database → Backups*.
- Copia manual de la base: `pg_dump` en formato `custom` con la cadena de conexión de producción, ejecutado por ti. Comprueba la copia restaurándola en una base desechable local antes de seguir.
- **La copia de la base no incluye los archivos de Storage.** Descarga aparte los buckets `comprobantes` (y `avatares` si existe).
- Aplicación: Netlify → *Deploys* → publicar un despliegue anterior (vuelta inmediata).
- Base de datos: no hay «deshacer». Cada migración documenta su reversión en su cabecera; ante una duda, restaurar la copia.

## Riesgo residual: caché de comprobantes

La CDN de Supabase Storage guarda copias de las descargas **por dirección y sesión**. La base bloquea de inmediato; la copia tarda en desaparecer.

| Situación (medido en staging, plan gratuito, 2026-11-26) | Quién la obtiene y hasta cuándo |
|---|---|
| Archivo eliminado | Solo la sesión que ya lo había descargado y sus enlaces firmados previos: 22 s en la última prueba, 75 s en una anterior |
| Cuarentena (el archivo se mueve) | Igual: 31 s en la última prueba. Sin moverlo seguía disponible a los 15 minutos |
| Cuarentena marcada por SQL o movimiento fallido | Hasta que la limpieza horaria lo mueva (hasta 1 hora) y unos segundos más |
| Otra sesión, otra persona, visitante o enlace firmado nuevo | Denegado de inmediato |

**Implicaciones:** no se expone a nadie que no hubiera obtenido ya el archivo, pero quien lo descargó puede volver a pedirlo durante ese intervalo, también tras eliminar su cuenta. Lo ya guardado en un dispositivo no se puede retirar. El proveedor no garantiza estos tiempos: la prueba exige que no haya lecturas desde los 90 s y debe repetirse (`con-credenciales.ps1 probar-cache`) si cambia el plan o el almacenamiento. Cuarentena urgente: llamar a `purge-uploads` a mano en lugar de esperar.

## Orden correcto: base de datos → funciones → aplicación

Hazlo en una ventana sin uso: entre el paso 2 y el 4, la aplicación **antigua no puede adjuntar comprobantes nuevos** (la base ya exige que el servidor los valide).

1. Respaldo de base y archivos, y publicación automática de Netlify detenida.
2. **Base:** comparar el historial (`supabase_migrations.schema_migrations`) con `supabase/migrations`, probar la lista pendiente con `--dry-run` y aplicarla en orden. Si el historial no es un prefijo exacto del repositorio, **detenerse**: no usar `--include-all` ni reparar el historial a ciegas. Siempre con `--db-url` explícito, nunca `--linked`.
3. **Funciones:** desplegar `exchange-rate`, `validate-upload`, `purge-uploads` y `delete-account`; programar `purge-uploads` cada hora (ver `scripts/staging/configurar-staging.mjs`) y activar el gancho *Before User Created*.
4. **Aplicación:** fusionar a `main` (o publicar el despliegue) con las variables de producción revisadas.
5. Comprobar: iniciar sesión, ver Fondos y Dashboard, registrar un gasto con comprobante y abrirlo, exportar datos. La eliminación de cuenta debe aparecer **no disponible**.

Los scripts de `scripts/staging/` rechazan producción a propósito: no los adaptes sobre la marcha.
