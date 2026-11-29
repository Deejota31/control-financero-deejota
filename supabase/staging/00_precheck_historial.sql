-- SOLO LECTURA. Ejecutar en el SQL Editor del proyecto de STAGING (nunca en producción) ANTES de aplicar cualquier migración.
-- Objetivo: conocer el estado REAL del proyecto; no se asume nada del repositorio. No contiene referencias a producción ni modifica nada.
-- Es UNA sola consulta (el editor muestra solo el resultado de la última sentencia): devuelve filas «comprobacion | valor». Copie el resultado completo.
-- No falla si faltan objetos (p. ej. el historial de migraciones en un proyecto nuevo).
select * from (
  select 10 as n, 'base de datos' as comprobacion, current_database() as valor
  union all select 11, 'rol actual', current_user::text
  union all select 12, 'versión de PostgreSQL', version()
  union all select 13, 'zona horaria del servidor', current_setting('TimeZone')
  -- Historial real de migraciones (la tabla puede no existir)
  union all select 20, 'existe historial de migraciones', (to_regclass('supabase_migrations.schema_migrations') is not null)::text
  union all select 21, 'migraciones aplicadas',
    case when to_regclass('supabase_migrations.schema_migrations') is null then '(sin historial)'
         else coalesce((xpath('/row/c/text()', query_to_xml('select coalesce(string_agg(version, '', '' order by version), ''(vacío)'') as c from supabase_migrations.schema_migrations', false, true, '')))[1]::text, '(vacío)') end
  -- ¿Vacío? En staging debe estarlo. Si NO lo está, esto NO es un proyecto nuevo: detenerse y verificar que es el proyecto correcto.
  union all select 30, 'tablas en public', (select count(*)::text from information_schema.tables where table_schema = 'public')
  union all select 31, 'usuarios en auth.users', (select count(*)::text from auth.users)
  union all select 32, 'objetos en storage.objects', (select count(*)::text from storage.objects)
  union all select 33, 'buckets', coalesce((select string_agg(id || case when public then ' (público)' else ' (privado)' end, ', ' order by id) from storage.buckets), '(ninguno)')
  union all select 34, 'AVISO', case when (select count(*) from information_schema.tables where table_schema = 'public') > 0 or (select count(*) from auth.users) > 0
                                  then 'EL PROYECTO NO ESTÁ VACÍO: no continuar hasta confirmar que es deejota-staging y no producción' else 'vacío (esperado en staging)' end
  -- Extensiones disponibles / instaladas
  union all select 40, 'extensión ' || name, 'disponible ' || default_version || ' · instalada: ' || coalesce(installed_version, 'no')
    from pg_available_extensions where name in ('pg_cron', 'pg_net', 'pgcrypto', 'pgtap', 'supabase_vault')
  -- Roles de plataforma
  union all select 50, 'rol ' || rolname, 'superusuario: ' || rolsuper::text || ' · crea BD: ' || rolcreatedb::text
    from pg_roles where rolname in ('postgres', 'authenticator', 'supabase_auth_admin', 'supabase_storage_admin', 'service_role')
  -- Propietarios de las tablas de plataforma donde pondremos disparadores
  union all select 60, 'propietario de ' || n.nspname || '.' || c.relname, pg_get_userbyid(c.relowner)::text
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where (n.nspname, c.relname) in (('storage', 'objects'), ('auth', 'identities'), ('auth', 'users'))
  -- Disparadores y políticas existentes (detectar choques de nombre)
  union all select 70, 'disparador en ' || event_object_schema || '.' || event_object_table, trigger_name::text
    from information_schema.triggers where (event_object_schema, event_object_table) in (('storage', 'objects'), ('auth', 'identities'))
  union all select 71, 'política en storage.objects', policyname::text from pg_policies where schemaname = 'storage' and tablename = 'objects'
  -- ¿Es el rol actual miembro de los propietarios? (condiciona CREATE TRIGGER)
  union all select 80, 'postgres es miembro de supabase_storage_admin', pg_has_role('postgres', 'supabase_storage_admin', 'member')::text
  union all select 81, 'postgres es miembro de supabase_auth_admin', pg_has_role('postgres', 'supabase_auth_admin', 'member')::text
) t order by n, comprobacion, valor;
