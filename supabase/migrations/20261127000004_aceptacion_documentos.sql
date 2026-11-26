-- Consentimiento: si hay Términos o Política de Privacidad PUBLICADOS, no se puede terminar el onboarding sin haber aceptado la versión vigente.
-- Mientras no se publique ningún documento, no cambia nada. No modifica datos ni afecta a cuentas con el onboarding ya completado.
-- Reversión: restaurar finish_onboarding de 20261120000003.
create or replace function public.finish_onboarding() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_row public.profiles;
begin
  if v_uid is null then raise exception 'Sesión no válida.' using errcode = '28000'; end if;
  -- Solo personas adultas (decisión D4): se exige la declaración vigente de mayoría de edad.
  if not coalesce((select c.granted from public.user_consents c where c.user_id = v_uid and c.purpose = 'declaracion_mayor_18' order by c.created_at desc, c.id limit 1), false) then
    raise exception 'Falta la declaración de mayoría de edad.' using errcode = '22023';
  end if;
  if exists (
    select 1 from (
      select distinct on (d.doc_type) d.doc_type, d.version from public.legal_documents d
      where d.doc_type in ('terminos', 'privacidad') and d.published_at is not null and d.published_at <= now()
      order by d.doc_type, d.published_at desc, d.version desc
    ) v
    where not exists (select 1 from public.user_consents c where c.user_id = v_uid and c.purpose = v.doc_type and c.doc_version = v.version and c.granted)
  ) then
    raise exception 'Falta aceptar los documentos publicados.' using errcode = '22023';
  end if;
  update public.profiles set onboarding_status = 'completed', onboarding_completed_at = coalesce(onboarding_completed_at, now()), onboarding_step = 10
  where user_id = v_uid returning * into v_row;
  return to_jsonb(v_row);
end $$;
