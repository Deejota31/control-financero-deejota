-- HUELLA DEL ESQUEMA · ESTRICTAMENTE DE SOLO LECTURA (un único SELECT sobre catálogos del sistema).
-- No contiene credenciales, no menciona ningún proyecto ni entorno concreto, no crea, modifica ni elimina objetos y no lee datos de la aplicación
-- (solo nombres, tipos y definiciones de catálogo; la tabla storage.buckets se lee solo para identificadores, tamaños y visibilidad).
-- Reproducible: el orden está fijado en cada agregación, así que la misma estructura da siempre el mismo MD5.
-- Uso: SQL Editor de staging (o psql). Se compara con la referencia del plan (docs/gate2.5/12_PLAN_APLICACION_CONTROLADA.md §8), solo tras el lote F.
-- Referencia del esquema completo de las 36 migraciones (idéntica en la base de desarrollo y en una instalación desde cero):
--   tablas 41 · columnas 463 · funciones 92 · políticas 60 · disparadores 61 · sin RLS 0 · SECURITY DEFINER sin search_path 0 · privilegios de anon 0 · buckets 2
select * from (
  select 1 as n, 'tablas public' as huella, count(*)::text as cuantos, md5(coalesce(string_agg(table_name, ',' order by table_name), '')) as md5
    from information_schema.tables where table_schema = 'public'
  union all select 2, 'columnas public', count(*)::text, md5(coalesce(string_agg(table_name || '.' || column_name || ':' || data_type || ':' || is_nullable, ',' order by table_name, column_name), ''))
    from information_schema.columns where table_schema = 'public'
  union all select 3, 'funciones public', count(*)::text, md5(coalesce(string_agg(p.oid::regprocedure::text, ',' order by p.oid::regprocedure::text), ''))
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all select 4, 'políticas public+storage', count(*)::text, md5(coalesce(string_agg(schemaname || '.' || tablename || '.' || policyname || ':' || cmd, ',' order by schemaname, tablename, policyname), ''))
    from pg_policies where schemaname in ('public', 'storage')
  union all select 5, 'disparadores (public, storage.objects, auth.users, auth.identities)', count(*)::text, md5(coalesce(string_agg(event_object_schema || '.' || event_object_table || '.' || trigger_name, ',' order by event_object_schema, event_object_table, trigger_name), ''))
    from (select distinct event_object_schema, event_object_table, trigger_name from information_schema.triggers where event_object_schema = 'public' or (event_object_schema, event_object_table) in (('storage', 'objects'), ('auth', 'users'), ('auth', 'identities'))) t
  union all select 6, 'tablas public sin RLS', count(*)::text, ''
    from pg_tables where schemaname = 'public' and not rowsecurity
  union all select 7, 'SECURITY DEFINER sin search_path fijo (public)', count(*)::text, ''
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  union all select 8, 'privilegios de anon sobre tablas public', count(*)::text, ''
    from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'
  union all select 9, 'buckets', count(*)::text, md5(coalesce(string_agg(id || ':' || public::text || ':' || coalesce(file_size_limit::text, '') , ',' order by id), ''))
    from storage.buckets
) t order by n;
