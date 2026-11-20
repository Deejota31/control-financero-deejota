-- Gate 2 · M-01: los bytes descargables son exactamente los que el servidor validó (fail-closed).
--
-- Modelo:
--   · La Edge Function `validate-upload` (con la clave de servicio, no el cliente) lee el objeto, comprueba sus bytes reales, calcula su SHA-256
--     y registra en `validated_uploads` la identidad exacta del objeto aprobado: id, versión, eTag y tamaño de Storage, bucket, ruta,
--     propietario/hogar y tipo detectado.
--   · Un archivo SOLO está disponible (descarga, URL firmada, adjuntar a un gasto) si existe un registro que coincide con el objeto ACTUAL
--     (mismo id, versión, eTag y tamaño). Cualquier cambio de bytes, o un objeto nuevo en la misma ruta, deja de coincidir.
--   · No existe política de UPDATE sobre los buckets (ni `upsert`, ni «mover»), y una ruta ya usada por un archivo validado, histórico o
--     rechazado queda RESERVADA: no se puede volver a subir ahí ni siquiera tras borrar el objeto (así una URL firmada anterior nunca sirve
--     bytes nuevos).
--   · Los comprobantes anteriores a esta validación se identifican explícitamente (`legacy_receipts`, una fila por objeto adjunto a un gasto),
--     conservan su acceso mientras sea el MISMO objeto, y se pueden revisar y validar de forma progresiva. No se elimina ni modifica ninguno.
-- Reversión: ver docs/identidad/PLAN_DESPLIEGUE_GATE1_GATE2.md.

create table public.validated_uploads (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  path text not null,
  object_id uuid not null,
  object_version text not null,
  etag text not null,
  size_bytes integer not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  mime text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid references public.households (id) on delete cascade,
  status text not null default 'validated' check (status = 'validated'),
  validated_at timestamptz not null default now(),
  unique (bucket, path, object_id)
);
create index validated_uploads_path_idx on public.validated_uploads (bucket, path);
create index validated_uploads_household_idx on public.validated_uploads (household_id) where household_id is not null;
create index validated_uploads_user_idx on public.validated_uploads (user_id);
alter table public.validated_uploads enable row level security;
create policy validated_uploads_select on public.validated_uploads for select to authenticated
  using (user_id = (select auth.uid()) or (household_id is not null and public.is_household_member(household_id)));
revoke all on public.validated_uploads from anon, authenticated;
grant select on public.validated_uploads to authenticated;

-- Archivos rechazados (el objeto se elimina; queda la huella para trazabilidad y para reservar la ruta).
create table public.upload_rejections (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  path text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid references public.households (id) on delete cascade,
  reason text not null,
  size_bytes integer,
  created_at timestamptz not null default now()
);
create index upload_rejections_path_idx on public.upload_rejections (bucket, path);
alter table public.upload_rejections enable row level security;
create policy upload_rejections_select on public.upload_rejections for select to authenticated
  using (user_id = (select auth.uid()) or (household_id is not null and public.is_household_member(household_id)));
revoke all on public.upload_rejections from anon, authenticated;
grant select on public.upload_rejections to authenticated;

-- Comprobantes históricos: se identifican AHORA, objeto por objeto (los adjuntos a un gasto del propio hogar). Nada se borra ni se modifica.
create table public.legacy_receipts (
  object_id uuid primary key,
  bucket text not null default 'comprobantes',
  path text not null,
  object_version text not null,
  etag text not null,
  size_bytes bigint,
  household_id uuid not null references public.households (id) on delete cascade,
  expense_id uuid,
  review_status text not null default 'pending_review' check (review_status in ('pending_review', 'validated', 'rejected')),
  recorded_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index legacy_receipts_path_idx on public.legacy_receipts (bucket, path);
alter table public.legacy_receipts enable row level security;
create policy legacy_receipts_select on public.legacy_receipts for select to authenticated using (public.is_household_member(household_id));
revoke all on public.legacy_receipts from anon, authenticated;
grant select on public.legacy_receipts to authenticated;

insert into public.legacy_receipts (object_id, path, object_version, etag, size_bytes, household_id, expense_id)
select o.id, o.name, coalesce(o.version, ''), coalesce(o.metadata ->> 'eTag', ''), (o.metadata ->> 'size')::bigint, e.household_id, e.id
from storage.objects o
join public.expenses e on e.receipt_path = o.name and e.household_id = public.storage_household(o.name)
where o.bucket_id = 'comprobantes'
on conflict (object_id) do nothing;

create index if not exists expenses_receipt_path_idx on public.expenses (household_id, receipt_path) where receipt_path is not null;

-- Reserva de rutas: una fila por (bucket, ruta) con CLAVE PRIMARIA. La crea un disparador AL SUBIR el objeto (no el cliente) y no se borra al borrar el
-- objeto: así dos subidas simultáneas a la misma ruta no pueden prosperar ambas y borrar un objeto no libera su ruta. Una ruta validada, histórica o
-- rechazada queda reservada para siempre; solo las reservas de subidas ABANDONADAS (nunca validadas, sin objeto) se liberan con el mantenimiento de abajo.
create table public.path_reservations (
  bucket text not null,
  path text not null,
  object_id uuid,
  reason text not null check (reason in ('upload', 'validated', 'legacy', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (bucket, path)
);
alter table public.path_reservations enable row level security;
revoke all on public.path_reservations from anon, authenticated; -- sin políticas ni privilegios: el cliente no las ve, altera ni elimina
insert into public.path_reservations (bucket, path, object_id, reason)
  select bucket, path, object_id, 'legacy' from public.legacy_receipts on conflict do nothing;

create function public.reservar_ruta_subida() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.bucket_id in ('comprobantes', 'avatares') then
    -- Si la ruta ya está reservada, la clave primaria rechaza la subida (23505) y Storage la deshace.
    insert into public.path_reservations (bucket, path, object_id, reason) values (new.bucket_id, new.name, new.id, 'upload');
  end if;
  return new;
end $$;
revoke all on function public.reservar_ruta_subida() from public, anon, authenticated;
create trigger storage_objects_reserva_ruta after insert on storage.objects for each row execute function public.reservar_ruta_subida();

-- Segunda capa (política de subida): rechaza antes de insertar si la ruta ya está reservada.
create function public.ruta_reservada(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.path_reservations r where r.bucket = p_bucket and r.path = p_name);
$$;
revoke all on function public.ruta_reservada(text, text) from public, anon;
grant execute on function public.ruta_reservada(text, text) to authenticated;

-- Mantenimiento de huérfanos (solo con la clave de servicio, desde la Edge Function purge-uploads o un trabajo programado):
--   1) subidas que nunca se validaron y siguen en Storage tras N horas → se eliminan del bucket;
--   2) reservas 'upload' cuyo objeto ya no existe tras N días → se liberan. Las reservas validated/legacy/rejected NO se tocan.
create function public.listar_subidas_abandonadas(p_horas int default 24) returns table (bucket text, path text, object_id uuid)
language sql stable security definer set search_path = '' as $$
  select r.bucket, r.path, r.object_id from public.path_reservations r
  join storage.objects o on o.bucket_id = r.bucket and o.name = r.path and o.id = r.object_id
  where r.reason = 'upload' and r.created_at < now() - make_interval(hours => p_horas)
    and not exists (select 1 from public.validated_uploads v where v.bucket = r.bucket and v.path = r.path);
$$;
revoke all on function public.listar_subidas_abandonadas(int) from public, anon, authenticated;
create function public.liberar_reservas_huerfanas(p_dias int default 7) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.path_reservations r
  where r.reason = 'upload' and r.created_at < now() - make_interval(days => p_dias)
    and not exists (select 1 from storage.objects o where o.bucket_id = r.bucket and o.name = r.path and o.id = r.object_id)
    and not exists (select 1 from public.validated_uploads v where v.bucket = r.bucket and v.path = r.path);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.liberar_reservas_huerfanas(int) from public, anon, authenticated;
grant execute on function public.listar_subidas_abandonadas(int), public.liberar_reservas_huerfanas(int) to service_role;

-- ¿El objeto ACTUAL de esa ruta es exactamente el que se validó (o un histórico identificado y no rechazado)?
create function public.objeto_validado(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from storage.objects o
    where o.bucket_id = p_bucket and o.name = p_name
      and (
        exists (select 1 from public.validated_uploads v
                where v.bucket = o.bucket_id and v.path = o.name and v.object_id = o.id
                  and v.object_version = coalesce(o.version, '') and v.etag = coalesce(o.metadata ->> 'eTag', '')
                  and v.size_bytes = (o.metadata ->> 'size')::int)
        or exists (select 1 from public.legacy_receipts l
                   where l.object_id = o.id and l.bucket = o.bucket_id and l.review_status <> 'rejected'
                     and l.object_version = coalesce(o.version, '') and l.etag = coalesce(o.metadata ->> 'eTag', ''))
      )
  );
$$;
revoke all on function public.objeto_validado(text, text) from public, anon;
grant execute on function public.objeto_validado(text, text) to authenticated;

-- Lectura de comprobantes: miembro del hogar Y objeto validado. Sin política de UPDATE (ni upsert ni mover). Subida solo a rutas nunca usadas.
drop policy comprobantes_select on storage.objects;
drop policy comprobantes_update on storage.objects;
drop policy comprobantes_insert on storage.objects;
create policy comprobantes_select on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and public.is_household_member(public.storage_household(name)) and public.objeto_validado('comprobantes', name));
create policy comprobantes_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and public.is_household_member(public.storage_household(name)) and not public.ruta_reservada('comprobantes', name));

-- Un gasto solo puede apuntar a un comprobante validado de su propio hogar (o conservar el que ya tenía).
create function public.exigir_comprobante_validado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.receipt_path is null then return new; end if;
  if tg_op = 'UPDATE' and new.receipt_path is not distinct from old.receipt_path then return new; end if;
  -- Cargas administrativas (fixtures, restauraciones con psql) no pasan por la API.
  if session_user in ('postgres', 'supabase_admin') then return new; end if;
  if not exists (
    select 1 from public.validated_uploads v
    join storage.objects o on o.id = v.object_id and o.bucket_id = v.bucket and o.name = v.path
    where v.bucket = 'comprobantes' and v.path = new.receipt_path and v.household_id = new.household_id
      and v.object_version = coalesce(o.version, '') and v.etag = coalesce(o.metadata ->> 'eTag', '') and v.size_bytes = (o.metadata ->> 'size')::int
  ) then
    raise exception 'El comprobante no ha sido validado.' using errcode = 'GD010';
  end if;
  return new;
end $$;
revoke all on function public.exigir_comprobante_validado() from public, anon, authenticated;
create trigger expenses_comprobante_validado before insert or update of receipt_path on public.expenses
  for each row execute function public.exigir_comprobante_validado();

-- Revisión progresiva de los comprobantes históricos del hogar.
create function public.listar_comprobantes_historicos() returns table (object_id uuid, path text, expense_id uuid, review_status text)
language sql stable security definer set search_path = '' as $$
  select l.object_id, l.path, l.expense_id, l.review_status from public.legacy_receipts l
  where l.household_id = public.current_household_id() order by l.recorded_at, l.path;
$$;
revoke all on function public.listar_comprobantes_historicos() from public, anon;
grant execute on function public.listar_comprobantes_historicos() to authenticated;
