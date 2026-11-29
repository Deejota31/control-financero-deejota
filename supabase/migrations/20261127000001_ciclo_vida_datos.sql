-- Gate 3 · Ciclo de vida de los datos personales: solicitudes de derechos, trazabilidad, retención configurable y eliminación de cuenta.
-- Aditiva: no modifica ni borra datos al aplicarse. Dos decisiones que requieren validación jurídica quedan APAGADAS:
--   · la eliminación de cuenta está deshabilitada (ajustes_privacidad.eliminacion_habilitada = false);
--   · ningún plazo de retención está definido (politica_retencion.dias = null): nada se purga por antigüedad.
-- Reversión: eliminar las tablas y funciones nuevas y restaurar la política avatares_insert de 20261120000003.

-- 1. Interruptores (una sola fila; solo se cambian por SQL administrativo)
create table public.ajustes_privacidad (
  id boolean primary key default true check (id),
  eliminacion_habilitada boolean not null default false,
  actualizado_el timestamptz not null default now()
);
insert into public.ajustes_privacidad (id) values (true);
alter table public.ajustes_privacidad enable row level security;
revoke all on public.ajustes_privacidad from anon, authenticated;

create function public.eliminacion_habilitada() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select a.eliminacion_habilitada from public.ajustes_privacidad a where a.id), false);
$$;
revoke all on function public.eliminacion_habilitada() from public, anon;
grant execute on function public.eliminacion_habilitada() to authenticated, service_role;

-- 2. Trazabilidad de acciones sobre los datos personales (solo agregar; sin IP, agente de usuario ni contenido)
create table public.security_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  event text not null check (event in ('exportacion_csv', 'exportacion_respaldo', 'exportacion_completa', 'solicitud_creada', 'solicitud_desistida', 'solicitud_actualizada', 'eliminacion_iniciada')),
  created_at timestamptz not null default now()
);
create index security_events_user_idx on public.security_events (user_id, created_at desc);
alter table public.security_events enable row level security;
create policy security_events_select on public.security_events for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.security_events from anon, authenticated;
grant select on public.security_events to authenticated;

create function public.solo_agregar() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Este registro no se modifica.'; end $$;
revoke all on function public.solo_agregar() from public, anon, authenticated;
create trigger security_events_inmutable before update on public.security_events for each row execute function public.solo_agregar();

-- La persona deja constancia de que exportó sus datos. Repeticiones en menos de un minuto no agregan filas.
create function public.registrar_exportacion(p_tipo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_evento text;
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  if p_tipo is null or p_tipo not in ('csv', 'respaldo', 'completa') then raise exception 'Tipo no válido.' using errcode = '22023'; end if;
  v_evento := 'exportacion_' || p_tipo;
  insert into public.security_events (user_id, event)
  select v_uid, v_evento where not exists (
    select 1 from public.security_events e where e.user_id = v_uid and e.event = v_evento and e.created_at > now() - interval '1 minute');
end $$;
revoke all on function public.registrar_exportacion(text) from public, anon;
grant execute on function public.registrar_exportacion(text) to authenticated;

-- Los intentos de validación de archivos no son legibles por tabla; la persona los obtiene en su exportación.
create function public.mis_intentos_validacion() returns table (kind text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select v.kind, v.created_at from public.validation_attempts v where v.user_id = (select auth.uid()) order by v.created_at;
$$;
revoke all on function public.mis_intentos_validacion() from public, anon;
grant execute on function public.mis_intentos_validacion() to authenticated;

-- 3. Solicitudes de derechos (acceso, rectificación, cancelación, oposición). El plazo de respuesta NO se calcula: lo fija quien atiende.
create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  type text not null check (type in ('acceso', 'rectificacion', 'cancelacion', 'oposicion')),
  detail text check (length(detail) between 1 and 2000),
  status text not null default 'recibida' check (status in ('recibida', 'en_revision', 'atendida', 'rechazada', 'desistida', 'cerrada_por_eliminacion')),
  response text check (length(response) <= 4000),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index data_requests_user_idx on public.data_requests (user_id, created_at desc);
create unique index data_requests_una_abierta on public.data_requests (user_id, type) where status in ('recibida', 'en_revision');
alter table public.data_requests enable row level security;
create policy data_requests_select on public.data_requests for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.data_requests from anon, authenticated;
grant select on public.data_requests to authenticated;

create table public.data_request_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.data_requests (id) on delete cascade,
  status text not null,
  actor text not null check (actor in ('titular', 'operador', 'sistema')),
  created_at timestamptz not null default now()
);
create index data_request_events_request_idx on public.data_request_events (request_id, id);
alter table public.data_request_events enable row level security;
create policy data_request_events_select on public.data_request_events for select to authenticated
  using (exists (select 1 from public.data_requests r where r.id = request_id and r.user_id = (select auth.uid())));
revoke all on public.data_request_events from anon, authenticated;
grant select on public.data_request_events to authenticated;
create trigger data_request_events_inmutable before update on public.data_request_events for each row execute function public.solo_agregar();

create function public.crear_solicitud_datos(p_type text, p_detail text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_detalle text := btrim(coalesce(p_detail, ''));
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  if p_type is null or p_type not in ('acceso', 'rectificacion', 'cancelacion', 'oposicion') then raise exception 'Tipo de solicitud no válido.' using errcode = '22023'; end if;
  if length(v_detalle) not between 1 and 2000 then raise exception 'Describe tu solicitud (entre 1 y 2000 caracteres).' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('data_requests:' || v_uid::text, 0));
  if exists (select 1 from public.data_requests r where r.user_id = v_uid and r.type = p_type and r.status in ('recibida', 'en_revision')) then
    raise exception 'Ya tienes una solicitud abierta de ese tipo.' using errcode = 'GD023';
  end if;
  -- Freno técnico contra abuso (no es un plazo legal).
  if (select count(*) from public.data_requests r where r.user_id = v_uid and r.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Enviaste demasiadas solicitudes hoy. Inténtalo mañana.' using errcode = 'GD024';
  end if;
  insert into public.data_requests (user_id, type, detail) values (v_uid, p_type, v_detalle) returning id into v_id;
  insert into public.data_request_events (request_id, status, actor) values (v_id, 'recibida', 'titular');
  insert into public.security_events (user_id, event) values (v_uid, 'solicitud_creada');
  return v_id;
end $$;
revoke all on function public.crear_solicitud_datos(text, text) from public, anon;
grant execute on function public.crear_solicitud_datos(text, text) to authenticated;

create function public.desistir_solicitud_datos(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  update public.data_requests set status = 'desistida', updated_at = now() where id = p_id and user_id = v_uid and status in ('recibida', 'en_revision');
  if not found then raise exception 'Solicitud no encontrada o ya cerrada.' using errcode = 'GD004'; end if;
  insert into public.data_request_events (request_id, status, actor) values (p_id, 'desistida', 'titular');
  insert into public.security_events (user_id, event) values (v_uid, 'solicitud_desistida');
end $$;
revoke all on function public.desistir_solicitud_datos(uuid) from public, anon;
grant execute on function public.desistir_solicitud_datos(uuid) to authenticated;

-- Atención por quien administra (SQL administrativo o clave de servicio).
create function public.atender_solicitud_datos(p_id uuid, p_status text, p_response text default null, p_due date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_row public.data_requests;
begin
  if p_status is null or p_status not in ('en_revision', 'atendida', 'rechazada') then raise exception 'Estado no válido.' using errcode = '22023'; end if;
  if p_status in ('atendida', 'rechazada') and length(btrim(coalesce(p_response, ''))) = 0 then raise exception 'Una solicitud no se cierra sin respuesta.' using errcode = '22023'; end if;
  update public.data_requests set status = p_status, response = coalesce(nullif(btrim(coalesce(p_response, '')), ''), response), due_date = coalesce(p_due, due_date), updated_at = now()
  where id = p_id and status in ('recibida', 'en_revision') returning * into v_row;
  if not found then raise exception 'Solicitud no encontrada o ya cerrada.' using errcode = 'GD004'; end if;
  insert into public.data_request_events (request_id, status, actor) values (p_id, p_status, 'operador');
  if v_row.user_id is not null then insert into public.security_events (user_id, event) values (v_row.user_id, 'solicitud_actualizada'); end if;
end $$;
revoke all on function public.atender_solicitud_datos(uuid, text, text, date) from public, anon, authenticated;
grant execute on function public.atender_solicitud_datos(uuid, text, text, date) to service_role;

-- 4. Constancia de eliminaciones: sin correo, nombre ni datos financieros. `subject_hash` permite comprobar una eliminación concreta.
create table public.account_deletions (
  id uuid primary key default gen_random_uuid(),
  subject_hash text not null,
  user_id uuid unique,                       -- solo mientras está en proceso (para reanudar); null al completar
  household_ids uuid[] not null default '{}', -- ídem: prefijos de Storage pendientes de verificar
  status text not null default 'en_proceso' check (status in ('en_proceso', 'completada')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  summary jsonb not null default '{}'::jsonb
);
alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated;

-- Una cuenta en proceso de eliminación (o sin perfil) no puede subir archivos aunque su token aún no haya vencido.
create function public.cuenta_activa() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.user_id = (select auth.uid()))
     and not exists (select 1 from public.account_deletions d where d.user_id = (select auth.uid()));
$$;
revoke all on function public.cuenta_activa() from public, anon;
grant execute on function public.cuenta_activa() to authenticated;
drop policy avatares_insert on storage.objects;
create policy avatares_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = (select auth.uid())::text and public.cuenta_activa() and not public.ruta_reservada('avatares', name));

-- Archivos de una eliminación que todavía existen en Storage.
create function public.archivos_de_eliminacion(p_id uuid) returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name from public.account_deletions d join storage.objects o
    on (o.bucket_id = 'avatares' and split_part(o.name, '/', 1) = d.user_id::text)
    or (o.bucket_id = 'comprobantes' and split_part(o.name, '/', 1) = any (select h::text from unnest(d.household_ids) h))
  where d.id = p_id;
$$;
revoke all on function public.archivos_de_eliminacion(uuid) from public, anon, authenticated;
grant execute on function public.archivos_de_eliminacion(uuid) to service_role;

-- Paso 1: corta el acceso (retira la membresía) y devuelve qué archivos hay que borrar. Reanudable.
-- Fail-closed: deshabilitada por defecto y no actúa sobre hogares compartidos.
create function public.iniciar_eliminacion_cuenta(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_hogares uuid[];
begin
  if not public.eliminacion_habilitada() then raise exception 'La eliminación de cuenta no está habilitada.' using errcode = 'GD020'; end if;
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then raise exception 'Cuenta no encontrada.' using errcode = 'GD004'; end if;
  perform pg_advisory_xact_lock(hashtextextended('account_deletions:' || p_user::text, 0));
  select d.id into v_id from public.account_deletions d where d.user_id = p_user;
  if found then return v_id; end if;

  select coalesce(array_agg(distinct h.id), '{}') into v_hogares from public.households h
  where h.created_by = p_user or exists (select 1 from public.household_members m where m.household_id = h.id and m.user_id = p_user);
  if exists (select 1 from public.household_members m where m.household_id = any (v_hogares) and m.user_id <> p_user)
     or exists (select 1 from public.households h where h.id = any (v_hogares) and h.created_by <> p_user) then
    raise exception 'Tu hogar está compartido: la eliminación requiere atención manual.' using errcode = 'GD021';
  end if;

  insert into public.account_deletions (subject_hash, user_id, household_ids)
  values (encode(sha256(convert_to(p_user::text, 'UTF8')), 'hex'), p_user, v_hogares) returning id into v_id;
  insert into public.security_events (user_id, event) values (p_user, 'eliminacion_iniciada');
  delete from public.household_members m where m.user_id = p_user;
  return v_id;
end $$;
revoke all on function public.iniciar_eliminacion_cuenta(uuid) from public, anon, authenticated;
grant execute on function public.iniciar_eliminacion_cuenta(uuid) to service_role;

-- Paso 2: con Storage ya vacío, borra los datos del hogar en orden de dependencias. Idempotente.
create function public.purgar_datos_cuenta(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.account_deletions; t text; n bigint; r jsonb; r_tabla record;
begin
  select * into v from public.account_deletions d where d.id = p_id for update;
  if not found or v.status <> 'en_proceso' then raise exception 'Eliminación no encontrada o ya completada.' using errcode = 'GD004'; end if;
  if exists (select 1 from public.archivos_de_eliminacion(p_id)) then raise exception 'Quedan archivos en Storage: no se borran los datos todavía.' using errcode = 'GD022'; end if;
  r := v.summary;

  foreach t in array array[
    'template_batch_items', 'template_batches', 'expense_uncovered', 'expense_fund_allocations', 'expenses', 'expense_templates',
    'event_commitments', 'event_items', 'events', 'fund_period_budgets', 'fund_scope_rules', 'fund_payment_rules', 'period_fund_snapshots', 'funds',
    'fund_template_scope_rules', 'fund_template_payment_rules', 'fund_templates', 'period_plans', 'budget_periods',
    'subcategorias', 'categorias', 'ambitos', 'medios_pago', 'description_shared_contexts', 'idempotency_requests', 'storage_cleanup_tasks',
    'legacy_receipts', 'validated_uploads', 'upload_rejections', 'audit_logs'
  ] loop
    execute format('delete from public.%I where household_id = any ($1)', t) using v.household_ids;
    get diagnostics n = row_count;
    if n > 0 then r := r || jsonb_build_object(t, n + coalesce((r ->> t)::bigint, 0)); end if;
  end loop;

  -- Copias de seguridad internas creadas por migraciones (esquemas respaldo_*): también contienen datos del hogar.
  for r_tabla in
    select c.table_schema, c.table_name from information_schema.columns c
    where c.table_schema like 'respaldo\_%' and c.column_name = 'household_id'
  loop
    execute format('delete from %I.%I where household_id = any ($1)', r_tabla.table_schema, r_tabla.table_name) using v.household_ids;
  end loop;

  delete from public.path_reservations p where split_part(p.path, '/', 1) = v.user_id::text or split_part(p.path, '/', 1) = any (select h::text from unnest(v.household_ids) h);
  delete from public.validated_uploads u where u.user_id = v.user_id;
  delete from public.upload_rejections u where u.user_id = v.user_id;
  delete from public.profiles p where p.user_id = v.user_id;
  delete from public.households h where h.id = any (v.household_ids);

  -- Solicitudes de derechos: se conserva que existieron (tipo, estado y fechas) y se borra el texto libre.
  insert into public.data_request_events (request_id, status, actor)
  select q.id, case when q.type = 'cancelacion' then 'atendida' else 'cerrada_por_eliminacion' end, 'sistema'
  from public.data_requests q where q.user_id = v.user_id and q.status in ('recibida', 'en_revision');
  update public.data_requests q set
    status = case when q.status not in ('recibida', 'en_revision') then q.status when q.type = 'cancelacion' then 'atendida' else 'cerrada_por_eliminacion' end,
    detail = null, response = null, updated_at = now()
  where q.user_id = v.user_id;

  update public.account_deletions d set summary = r where d.id = p_id;
  return r;
end $$;
revoke all on function public.purgar_datos_cuenta(uuid) from public, anon, authenticated;
grant execute on function public.purgar_datos_cuenta(uuid) to service_role;

-- Paso 3: una vez eliminada la cuenta de Auth, la constancia pierde las referencias.
create function public.finalizar_eliminacion_cuenta(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.account_deletions;
begin
  select * into v from public.account_deletions d where d.id = p_id for update;
  if not found then raise exception 'Eliminación no encontrada.' using errcode = 'GD004'; end if;
  if v.status = 'completada' then return; end if;
  if exists (select 1 from auth.users u where u.id = v.user_id) then raise exception 'La cuenta de acceso todavía existe.' using errcode = 'GD022'; end if;
  if exists (select 1 from public.households h where h.id = any (v.household_ids)) or exists (select 1 from public.archivos_de_eliminacion(p_id)) then
    raise exception 'Quedan datos o archivos de la cuenta.' using errcode = 'GD022';
  end if;
  update public.account_deletions d set status = 'completada', completed_at = now(), user_id = null, household_ids = '{}' where d.id = p_id;
end $$;
revoke all on function public.finalizar_eliminacion_cuenta(uuid) from public, anon, authenticated;
grant execute on function public.finalizar_eliminacion_cuenta(uuid) to service_role;

-- 5. Retención configurable. Sin plazo VALIDADO no se borra nada.
create table public.politica_retencion (
  categoria text primary key check (categoria in ('eventos_seguridad', 'intentos_validacion', 'rechazos_subida', 'solicitudes_cerradas', 'constancias_eliminacion', 'auditoria_cambios')),
  descripcion text not null,
  dias integer check (dias between 1 and 36500),
  validado_por text,
  validado_el date,
  check (dias is null or (length(btrim(coalesce(validado_por, ''))) > 0 and validado_el is not null))
);
insert into public.politica_retencion (categoria, descripcion) values
  ('eventos_seguridad', 'Constancias de exportaciones y solicitudes'),
  ('intentos_validacion', 'Registro de intentos de validación de archivos (el mantenimiento actual ya los recorta a las 24 horas)'),
  ('rechazos_subida', 'Archivos rechazados por el servidor (solo metadatos)'),
  ('solicitudes_cerradas', 'Solicitudes de derechos ya cerradas'),
  ('constancias_eliminacion', 'Constancias de cuentas eliminadas'),
  ('auditoria_cambios', 'Historial de cambios de gastos, fondos y catálogo');
alter table public.politica_retencion enable row level security;
revoke all on public.politica_retencion from anon, authenticated;

create function public.aplicar_retencion(p_simular boolean default true) returns table (categoria text, dias int, filas bigint, aplicada boolean)
language plpgsql security definer set search_path = '' as $$
declare p record; v_tabla text; v_fecha text; v_extra text; n bigint; v_corte timestamptz;
begin
  for p in select r.categoria, r.dias from public.politica_retencion r order by r.categoria loop
    if p.dias is null then
      categoria := p.categoria; dias := null; filas := 0; aplicada := false; return next; continue;
    end if;
    v_extra := '';
    case p.categoria
      when 'eventos_seguridad' then v_tabla := 'security_events'; v_fecha := 'created_at';
      when 'intentos_validacion' then v_tabla := 'validation_attempts'; v_fecha := 'created_at';
      when 'rechazos_subida' then v_tabla := 'upload_rejections'; v_fecha := 'created_at';
      when 'solicitudes_cerradas' then v_tabla := 'data_requests'; v_fecha := 'updated_at'; v_extra := ' and status not in (''recibida'', ''en_revision'')';
      when 'constancias_eliminacion' then v_tabla := 'account_deletions'; v_fecha := 'completed_at'; v_extra := ' and status = ''completada''';
      when 'auditoria_cambios' then v_tabla := 'audit_logs'; v_fecha := 'created_at';
    end case;
    v_corte := now() - make_interval(days => p.dias);
    if coalesce(p_simular, true) then
      execute format('select count(*) from public.%I where %I < $1', v_tabla, v_fecha) || v_extra into n using v_corte;
    else
      execute format('delete from public.%I where %I < $1', v_tabla, v_fecha) || v_extra using v_corte;
      get diagnostics n = row_count;
    end if;
    categoria := p.categoria; dias := p.dias; filas := n; aplicada := not coalesce(p_simular, true); return next;
  end loop;
end $$;
revoke all on function public.aplicar_retencion(boolean) from public, anon, authenticated;
grant execute on function public.aplicar_retencion(boolean) to service_role;
