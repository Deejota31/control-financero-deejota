begin;
select plan(18);
insert into auth.users(instance_id,id,aud,role,email) values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','authenticated','authenticated','a@lim.test'),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','authenticated','authenticated','b@lim.test');

-- Ráfaga: llama N veces, UNA POR UNA, a la decisión (una consulta con LATERAL ejecutaría la función una sola vez).
create function pg_temp.rafaga(p_user uuid, p_kind text, p_max int, p_n int) returns int language plpgsql as $f$
declare ok int := 0; r record;
begin
  for i in 1..p_n loop
    select * into r from public.registrar_intento_validacion(p_user, p_kind, p_max, 3600);
    if r.permitido then ok := ok + 1; end if;
  end loop;
  return ok;
end $f$;

-- Permisos: solo service_role ejecuta la función; ni authenticated ni anon ven la tabla.
select ok(has_function_privilege('service_role', 'public.registrar_intento_validacion(uuid,text,int,int)', 'execute'), 'service_role puede ejecutar el registro de intentos');
select ok(not has_function_privilege('authenticated', 'public.registrar_intento_validacion(uuid,text,int,int)', 'execute'), 'authenticated NO puede ejecutarlo (no puede declarar identidades ajenas ni vaciar su cupo)');
select ok(not has_function_privilege('anon', 'public.registrar_intento_validacion(uuid,text,int,int)', 'execute'), 'anon NO puede ejecutarlo');
select ok(not has_table_privilege('authenticated', 'public.validation_attempts', 'select') and not has_table_privilege('authenticated', 'public.validation_attempts', 'insert') and not has_table_privilege('authenticated', 'public.validation_attempts', 'delete'), 'authenticated no puede leer, insertar ni borrar intentos');
select ok(not has_function_privilege('authenticated', 'public.purgar_intentos_validacion(int)', 'execute'), 'authenticated no puede purgar intentos');
select ok((select relrowsecurity from pg_class where oid = 'public.validation_attempts'::regclass), 'la tabla de intentos tiene RLS');

-- Decisión: hasta el máximo se permite; el siguiente se deniega con espera > 0.
select is(pg_temp.rafaga('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'validar', 5, 8), 5, 'de 8 intentos seguidos se permiten exactamente 5');
select ok((select not permitido and usados = 5 and reintentar_seg between 1 and 3600 from public.registrar_intento_validacion('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'validar', 5, 3600)), 'el sexto se deniega con una espera válida');
select is((select count(*) from public.validation_attempts where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 5::bigint, 'los intentos denegados no se registran (no prolongan el bloqueo)');
select ok((select not permitido from public.registrar_intento_validacion('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'validar', 5, 3600)), 'sigue denegado mientras haya cupo agotado en la ventana');

-- Aislamiento por persona y por tipo
select ok((select permitido from public.registrar_intento_validacion('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'validar', 5, 3600)), 'otra persona no se ve afectada por el cupo agotado de A');
select ok((select permitido from public.registrar_intento_validacion('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'descartar', 5, 3600)), 'el cupo de descartar es independiente del de validar');

-- Ventana deslizante: los intentos viejos dejan de contar
update public.validation_attempts set created_at = now() - interval '90 minutes' where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and kind = 'validar';
select ok((select permitido from public.registrar_intento_validacion('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'validar', 5, 3600)), 'fuera de la ventana el cupo se recupera');
select is((select count(*) from public.registrar_intento_validacion('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'validar', 5, 7200) r where r.permitido), 0::bigint, 'con una ventana de 2 h esos intentos de hace 90 min sí cuentan: 5 viejos + 1 nuevo = deniega');

-- Parámetros no válidos (no se puede pedir un máximo enorme ni una ventana minúscula para esquivar el límite)
select throws_ok($$select * from public.registrar_intento_validacion(null, 'validar', 5, 3600)$$, '22023', null, 'usuario nulo se rechaza');
select throws_ok($$select * from public.registrar_intento_validacion('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'otro', 5, 3600)$$, '22023', null, 'tipo desconocido se rechaza');
select throws_ok($$select * from public.registrar_intento_validacion('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'validar', 5000, 3600)$$, '22023', null, 'máximo fuera de rango se rechaza');

-- Mantenimiento: purga solo lo anterior a 24 h
insert into public.validation_attempts (user_id, kind, created_at) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'validar', now() - interval '30 hours');
select ok(public.purgar_intentos_validacion(24) >= 1 and exists (select 1 from public.validation_attempts where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and created_at > now() - interval '1 hour'), 'la purga elimina lo viejo y conserva lo reciente');

select * from finish();
rollback;
