-- Prueba de permisos que NO deja ningún cambio (todo dentro de una transacción que termina en ROLLBACK).
-- Ejecutar en el SQL Editor del proyecto de STAGING. Responde a: ¿puede el rol postgres crear disparadores y políticas sobre storage.objects y auth.identities?
-- Resultado esperado: dos filas «OK». Si alguna dice «NO PERMITIDO», M-01 / la salvaguarda de identidades NO se puede aplicar tal cual en ese proyecto.
begin;

create or replace function public.__prueba_disparador() returns trigger language plpgsql as $$ begin return new; end $$;

do $do$
declare r text;
begin
  begin
    create trigger __prueba_storage after insert on storage.objects for each row execute function public.__prueba_disparador();
    r := 'OK';
  exception when others then r := 'NO PERMITIDO: ' || sqlerrm; end;
  raise notice 'disparador sobre storage.objects: %', r;

  begin
    create trigger __prueba_identities before insert on auth.identities for each row execute function public.__prueba_disparador();
    r := 'OK';
  exception when others then r := 'NO PERMITIDO: ' || sqlerrm; end;
  raise notice 'disparador sobre auth.identities: %', r;

  begin
    create policy __prueba_politica on storage.objects for select to authenticated using (false);
    r := 'OK';
  exception when others then r := 'NO PERMITIDO: ' || sqlerrm; end;
  raise notice 'política sobre storage.objects: %', r;
end
$do$;

rollback;
