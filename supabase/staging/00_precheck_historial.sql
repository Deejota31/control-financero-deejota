-- SOLO LECTURA. Ejecutar en el SQL Editor del proyecto de STAGING (nunca en producción) ANTES de aplicar cualquier migración.
-- Objetivo: conocer el estado REAL del proyecto; no se asume nada del repositorio.

-- 1. Identidad del proyecto: debe ser el de staging (comparar con la referencia anotada en el plan).
select current_database() as base, current_user as rol, version() as version_postgres;

-- 2. Historial real de migraciones aplicadas (puede no existir si nunca se usó la CLI).
select to_regclass('supabase_migrations.schema_migrations') is not null as existe_historial;
select version, name from supabase_migrations.schema_migrations order by version;  -- falla si no existe: es información, no un error

-- 3. ¿El proyecto está vacío? (debe estarlo en staging: sin tablas de la aplicación ni usuarios)
select count(*) as tablas_en_public from information_schema.tables where table_schema = 'public';
select count(*) as usuarios from auth.users;
select count(*) as objetos_storage from storage.objects;
select id, public from storage.buckets order by id;

-- 4. Extensiones necesarias o útiles y si están disponibles en este plan
select name, default_version, installed_version from pg_available_extensions
where name in ('pg_cron', 'pg_net', 'pgcrypto', 'pgtap', 'supabase_vault') order by name;

-- 5. Configuración que condiciona el diseño
show timezone;
select rolname, rolsuper, rolcreatedb from pg_roles where rolname in ('postgres', 'authenticator', 'supabase_auth_admin', 'supabase_storage_admin', 'service_role') order by 1;

-- 6. Propietarios de las tablas de plataforma donde pondremos disparadores (condiciona si `postgres` puede crearlos)
select n.nspname, c.relname, pg_get_userbyid(c.relowner) as propietario
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where (n.nspname, c.relname) in (('storage', 'objects'), ('auth', 'identities'), ('auth', 'users'));

-- 7. Disparadores y políticas ya existentes en esas tablas (para detectar conflictos de nombre)
select event_object_schema, event_object_table, trigger_name from information_schema.triggers
where (event_object_schema, event_object_table) in (('storage', 'objects'), ('auth', 'identities'));
select schemaname, tablename, policyname from pg_policies where schemaname = 'storage' and tablename = 'objects';
