-- Gate 2.5 · Límite de validaciones por persona, aplicado por el servidor y atómico.
-- Sustituye al conteo sin bloqueo de la versión anterior de la Edge Function (dos solicitudes simultáneas podían leer el mismo total y pasar ambas).
--   · La identidad la entrega Auth (la función valida el JWT contra /auth/v1/user): el cliente no puede declarar de quién es el intento.
--   · La función de base de datos solo la puede ejecutar service_role; authenticated/anon no tienen acceso a la tabla ni a la función.
--   · Un bloqueo asesor por usuario serializa el «contar + registrar»: N solicitudes simultáneas no pueden superar el máximo.
--   · Cada intento permitido se registra ANTES de hacer el trabajo, así que los intentos fallidos (404, 409, 422…) también consumen cupo.
--   · Los intentos denegados no se registran (no prolongan el bloqueo). Los registros viejos los elimina el mantenimiento programado.
-- Aditiva: no toca datos existentes. Reversión: drop function/table de abajo.

create table public.validation_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('validar', 'descartar')),
  created_at timestamptz not null default now()
);
create index validation_attempts_user_kind_time_idx on public.validation_attempts (user_id, kind, created_at desc);
alter table public.validation_attempts enable row level security;
revoke all on public.validation_attempts from anon, authenticated; -- sin políticas ni privilegios: ni se ve ni se altera desde el cliente

create function public.registrar_intento_validacion(p_user uuid, p_kind text, p_max int, p_ventana_seg int default 3600)
returns table (permitido boolean, usados int, reintentar_seg int)
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  mas_antiguo timestamptz;
begin
  if p_user is null or p_kind not in ('validar', 'descartar') or p_max not between 1 and 1000 or p_ventana_seg not between 60 and 86400 then
    raise exception 'Parámetros no válidos.' using errcode = '22023';
  end if;
  -- Serializa por usuario y tipo hasta el final de la transacción: el conteo y la inserción son una sola decisión atómica.
  perform pg_advisory_xact_lock(hashtextextended('validation_attempts:' || p_user::text || ':' || p_kind, 0));
  select count(*), min(created_at) into n, mas_antiguo
  from public.validation_attempts
  where user_id = p_user and kind = p_kind and created_at > now() - make_interval(secs => p_ventana_seg);
  if n >= p_max then
    return query select false, n, greatest(1, ceil(extract(epoch from (mas_antiguo + make_interval(secs => p_ventana_seg) - now())))::int);
    return;
  end if;
  insert into public.validation_attempts (user_id, kind) values (p_user, p_kind);
  return query select true, n + 1, 0;
end $$;
revoke all on function public.registrar_intento_validacion(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.registrar_intento_validacion(uuid, text, int, int) to service_role;

-- Mantenimiento: los intentos solo importan dentro de la ventana; se conservan 24 h por trazabilidad y se eliminan después.
create function public.purgar_intentos_validacion(p_horas int default 24) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.validation_attempts where created_at < now() - make_interval(hours => greatest(p_horas, 24));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purgar_intentos_validacion(int) from public, anon, authenticated;
grant execute on function public.purgar_intentos_validacion(int) to service_role;
