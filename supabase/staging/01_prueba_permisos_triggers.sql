-- PRUEBA DE PERMISOS que NO deja ningún cambio. Ejecutar en el SQL Editor del proyecto de STAGING, DESPUÉS de 00_precheck_historial.sql y ANTES de migrar.
-- Responde: ¿puede el rol actual (postgres) crear disparadores y políticas sobre storage.objects y auth.identities?
-- Seguridad:
--   · No contiene referencias a producción ni toca datos: solo crea objetos de prueba con prefijo «__prueba» dentro de una transacción.
--   · GUARDIA: se niega (error) si la base NO está vacía (hay tablas en public o usuarios): eso indicaría que NO es un proyecto nuevo de staging.
--   · La transacción termina SIEMPRE en ROLLBACK. Además el informe se entrega con una excepción final, que también deshace todo: no es un fallo.
-- Cómo leer el resultado: el editor mostrará un ERROR cuyo mensaje empieza por «RESULTADO DE LA PRUEBA (no es un fallo)» y trae tres líneas OK / NO PERMITIDO.
begin;

create function public.__prueba_disparador() returns trigger language plpgsql as $f$ begin return new; end $f$;

do $do$
declare
  r1 text; r2 text; r3 text;
begin
  -- Guardia: proyecto nuevo y vacío
  if (select count(*) from information_schema.tables where table_schema = 'public') > 0
     or (select count(*) from auth.users) > 0 then
    raise exception 'ABORTADO: la base no está vacía (tablas en public o usuarios). Esta prueba es solo para un proyecto nuevo de staging; no se hizo nada.';
  end if;

  begin
    create trigger __prueba_storage after insert on storage.objects for each row execute function public.__prueba_disparador();
    r1 := 'OK';
  exception when others then r1 := 'NO PERMITIDO: ' || sqlerrm; end;

  begin
    create trigger __prueba_identities before insert on auth.identities for each row execute function public.__prueba_disparador();
    r2 := 'OK';
  exception when others then r2 := 'NO PERMITIDO: ' || sqlerrm; end;

  begin
    create policy __prueba_politica on storage.objects for select to authenticated using (false);
    r3 := 'OK';
  exception when others then r3 := 'NO PERMITIDO: ' || sqlerrm; end;

  raise exception E'RESULTADO DE LA PRUEBA (no es un fallo; todo se deshizo):\n1) disparador sobre storage.objects: %\n2) disparador sobre auth.identities: %\n3) política sobre storage.objects: %', r1, r2, r3;
end
$do$;

rollback;
