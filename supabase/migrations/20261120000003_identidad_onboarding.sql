-- Gate 2 · Identidad: onboarding persistente, foto de perfil, evidencias de consentimiento y salvaguardas de acceso con proveedores sociales.
-- No altera datos financieros. Las cuentas existentes quedan con el onboarding COMPLETADO (no se les impone nada).
-- Reversión: los objetos son aditivos; basta eliminar las columnas/tablas/funciones nuevas (no hay datos de otros módulos que dependan de ellos).

-- 1. Estado de onboarding y de acceso en el perfil (se reutiliza `profiles`: sin tablas duplicadas)
alter table public.profiles
  add column avatar_path text,
  add column onboarding_status text not null default 'pending' check (onboarding_status in ('pending', 'in_progress', 'completed')),
  add column onboarding_step smallint not null default 0 check (onboarding_step between 0 and 10),
  add column onboarding_completed_at timestamptz,
  add column tour_status text not null default 'pending' check (tour_status in ('pending', 'completed', 'skipped')),
  add column password_set boolean not null default true;
update public.profiles set onboarding_status = 'completed', onboarding_completed_at = now(), tour_status = 'skipped';

-- Alta idempotente: un solo hogar, una sola membresía y un solo perfil por usuario; `password_set` es falso si entró con un proveedor social.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare hid uuid;
begin
  if exists (select 1 from public.profiles where user_id = new.id) then return new; end if;
  insert into public.households (created_by) values (new.id) returning id into hid;
  insert into public.household_members (household_id, user_id, role) values (hid, new.id, 'owner');
  insert into public.profiles (user_id, household_id, password_set)
  values (new.id, hid, coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email');
  return new;
end $$;

-- 2. Foto de perfil: bucket privado; solo se puede apuntar a un archivo propio y validado por contenido
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Lectura: solo la propia carpeta y solo el objeto exactamente validado. Sin UPDATE (no hay upsert ni mover). Subida solo a rutas nunca usadas.
create policy avatares_select on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = (select auth.uid())::text and public.objeto_validado('avatares', name));
create policy avatares_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = (select auth.uid())::text and not public.ruta_reservada('avatares', name));
create policy avatares_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.exigir_avatar_validado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.avatar_path is null or new.avatar_path is not distinct from old.avatar_path then return new; end if;
  if session_user in ('postgres', 'supabase_admin') then return new; end if;
  if new.avatar_path not like new.user_id::text || '/%' or not exists (
    select 1 from public.validated_uploads v
    join storage.objects o on o.id = v.object_id and o.bucket_id = v.bucket and o.name = v.path
    where v.bucket = 'avatares' and v.path = new.avatar_path and v.user_id = new.user_id
      and v.object_version = coalesce(o.version, '') and v.etag = coalesce(o.metadata ->> 'eTag', '') and v.size_bytes = (o.metadata ->> 'size')::int
  ) then
    raise exception 'La foto no ha sido validada.' using errcode = 'GD010';
  end if;
  return new;
end $$;
revoke all on function public.exigir_avatar_validado() from public, anon, authenticated;
create trigger profiles_avatar_validado before update of avatar_path on public.profiles
  for each row execute function public.exigir_avatar_validado();

-- 3. Evidencias de consentimiento y documentos legales (estructura lista; NO hay textos definitivos publicados)
create table public.legal_documents (
  doc_type text not null check (doc_type in ('terminos', 'privacidad', 'cookies')),
  version text not null check (length(version) between 1 and 40),
  title text not null,
  url text not null,
  sha256 text not null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (doc_type, version)
);
alter table public.legal_documents enable row level security;
create policy legal_documents_select on public.legal_documents for select to authenticated using (published_at is not null and published_at <= now());
revoke all on public.legal_documents from anon, authenticated;
grant select on public.legal_documents to authenticated;

create table public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('declaracion_mayor_18', 'terminos', 'privacidad', 'cookies', 'notificaciones', 'comunicaciones')),
  doc_type text,
  doc_version text,
  granted boolean not null,
  created_at timestamptz not null default now(),
  foreign key (doc_type, doc_version) references public.legal_documents (doc_type, version),
  check ((doc_type is null) = (doc_version is null))
);
create index user_consents_user_idx on public.user_consents (user_id, purpose, created_at desc);
alter table public.user_consents enable row level security;
create policy user_consents_select on public.user_consents for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.user_consents from anon, authenticated;
grant select on public.user_consents to authenticated;
-- Evidencia append-only: ni siquiera la API de servicio edita filas (revocar = nueva fila con granted = false).
create function public.consent_append_only() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Las evidencias de consentimiento no se modifican.'; end $$;
revoke all on function public.consent_append_only() from public, anon, authenticated;
create trigger user_consents_inmutable before update on public.user_consents for each row execute function public.consent_append_only();

create function public.record_consent(p_purpose text, p_granted boolean, p_doc_type text default null, p_doc_version text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  if p_purpose in ('terminos', 'privacidad', 'cookies') then
    if p_doc_type is distinct from p_purpose or p_doc_version is null
       or not exists (select 1 from public.legal_documents d where d.doc_type = p_doc_type and d.version = p_doc_version and d.published_at is not null and d.published_at <= now()) then
      raise exception 'Documento legal no publicado.' using errcode = '22023';
    end if;
  elsif p_doc_type is not null or p_doc_version is not null then
    raise exception 'Este consentimiento no se asocia a un documento.' using errcode = '22023';
  end if;
  insert into public.user_consents (user_id, purpose, doc_type, doc_version, granted) values (v_uid, p_purpose, p_doc_type, p_doc_version, p_granted) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.record_consent(text, boolean, text, text) from public, anon;
grant execute on function public.record_consent(text, boolean, text, text) to authenticated;

-- 4. Onboarding: guardado por pasos, idempotente y validado en el servidor
create function public.save_onboarding(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := case when p ? 'display_name' then nullif(btrim(p ->> 'display_name'), '') end;
  v_tz text := p ->> 'timezone';
  v_theme text := p ->> 'theme';
  v_fmt text := p ->> 'date_format';
  v_hname text := case when p ? 'household_name' then btrim(p ->> 'household_name') end;
  v_step int := coalesce((p ->> 'step')::int, 0);
  v_row public.profiles;
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  if v_name is not null and length(v_name) > 80 then raise exception 'El nombre es demasiado largo.' using errcode = '22023'; end if;
  if v_tz is not null and not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = v_tz) then raise exception 'Zona horaria no válida.' using errcode = '22023'; end if;
  if v_theme is not null and v_theme not in ('claro', 'oscuro') then raise exception 'Tema no válido.' using errcode = '22023'; end if;
  if v_fmt is not null and v_fmt not in ('dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd') then raise exception 'Formato de fecha no válido.' using errcode = '22023'; end if;
  if v_hname is not null and (length(v_hname) = 0 or length(v_hname) > 80) then raise exception 'El nombre del hogar debe tener entre 1 y 80 caracteres.' using errcode = '22023'; end if;
  if v_step < 0 or v_step > 10 then raise exception 'Paso no válido.' using errcode = '22023'; end if;

  update public.profiles set
    display_name = case when p ? 'display_name' then v_name else display_name end,
    timezone = coalesce(v_tz, timezone), theme = coalesce(v_theme, theme), date_format = coalesce(v_fmt, date_format),
    onboarding_step = greatest(onboarding_step, v_step),
    onboarding_status = case when onboarding_status = 'pending' then 'in_progress' else onboarding_status end
  where user_id = v_uid returning * into v_row;
  if not found then raise exception 'Perfil no encontrado.' using errcode = 'GD004'; end if;

  if v_hname is not null then
    update public.households set name = v_hname where id = v_row.household_id and public.is_household_owner(id);
  end if;
  return to_jsonb(v_row);
end $$;
revoke all on function public.save_onboarding(jsonb) from public, anon;
grant execute on function public.save_onboarding(jsonb) to authenticated;

create function public.finish_onboarding() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_row public.profiles;
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  -- Solo personas adultas (decisión D4): se exige la declaración vigente de mayoría de edad.
  if not coalesce((select c.granted from public.user_consents c where c.user_id = v_uid and c.purpose = 'declaracion_mayor_18' order by c.created_at desc, c.id limit 1), false) then
    raise exception 'Falta la declaración de mayoría de edad.' using errcode = '22023';
  end if;
  update public.profiles set onboarding_status = 'completed', onboarding_completed_at = coalesce(onboarding_completed_at, now()), onboarding_step = 10
  where user_id = v_uid returning * into v_row;
  return to_jsonb(v_row);
end $$;
revoke all on function public.finish_onboarding() from public, anon;
grant execute on function public.finish_onboarding() to authenticated;

create function public.set_tour_status(p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  if p_status not in ('pending', 'completed', 'skipped') then raise exception 'Estado no válido.' using errcode = '22023'; end if;
  update public.profiles set tour_status = p_status where user_id = (select auth.uid());
end $$;
revoke all on function public.set_tour_status(text) from public, anon;
grant execute on function public.set_tour_status(text) to authenticated;

create function public.mark_password_set() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  update public.profiles set password_set = true where user_id = (select auth.uid());
end $$;
revoke all on function public.mark_password_set() from public, anon;
grant execute on function public.mark_password_set() to authenticated;

-- Cambia la foto (null la quita) y devuelve la ruta anterior para que el cliente la elimine.
create function public.set_avatar(p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_old text;
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  select avatar_path into v_old from public.profiles where user_id = v_uid for update;
  update public.profiles set avatar_path = p_path where user_id = v_uid;
  return v_old;
end $$;
revoke all on function public.set_avatar(text) from public, anon;
grant execute on function public.set_avatar(text) to authenticated;

-- 5. Proveedores sociales: nunca se acepta una identidad sin correo verificado por el proveedor.
-- Gancho oficial «antes de crear usuario» (mensaje claro) + disparador sobre auth.identities (cubre también la VINCULACIÓN a una cuenta existente).
create function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare v_prov text := coalesce(event #>> '{user,app_metadata,provider}', 'email');
begin
  if v_prov = 'email' then return '{}'::jsonb; end if;
  if nullif(event #>> '{user,email}', '') is null then
    return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'Tu cuenta de ese proveedor no compartió un correo. Usa otro método de acceso.'));
  end if;
  if coalesce(event #>> '{user,user_metadata,email_verified}', 'false') <> 'true' then
    return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'El correo de ese proveedor no está verificado. Verifícalo allí o usa otro método de acceso.'));
  end if;
  return '{}'::jsonb;
end $$;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;

create function public.exigir_identidad_verificada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.provider <> 'email' and coalesce(new.identity_data ->> 'email_verified', 'false') <> 'true' then
    raise exception 'La identidad del proveedor no tiene un correo verificado.' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.exigir_identidad_verificada() from public, anon, authenticated;
create trigger identities_correo_verificado before insert on auth.identities
  for each row execute function public.exigir_identidad_verificada();
