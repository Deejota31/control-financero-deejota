-- SOLO LECTURA. Pégalo en el SQL Editor del proyecto de PRODUCCIÓN. No crea, modifica ni borra nada, ni lee tus datos financieros.
-- Cada fila debe decir «true». Una fila en «false» significa que esa migración NO está aplicada (aunque la aplicación ya esté publicada).
select '20261118000001 multimoneda' as migracion, to_regclass('public.exchange_rate_quotes') is not null as aplicada
union all select '20261119000001 fondos multimoneda', to_regclass('public.expense_uncovered') is not null
union all select '20261119000002 funciones de fondos', coalesce((select bool_or(prosrc ilike '%currency%') from pg_proc where pronamespace = 'public'::regnamespace and proname = 'save_fund'), false)
union all select '20261119000003 consumo por moneda', coalesce((select bool_or(prosrc ilike '%fund_amount%') from pg_proc where pronamespace = 'public'::regnamespace and proname = 'open_consumption'), false)
union all select '20261119000004 dashboard en dólares', coalesce((select true from pg_proc where pronamespace = 'public'::regnamespace and proname = 'dashboard_usd' limit 1), false)
union all select '20261119000005 eliminar fondo', coalesce((select bool_or(prosrc ilike '%currency%') from pg_proc where pronamespace = 'public'::regnamespace and proname = 'delete_fund'), false);
