begin;
select plan(46);
insert into auth.users(instance_id,id,aud,role,email,raw_app_meta_data) values
  ('00000000-0000-0000-0000-000000000000','a9a9a9a9-1111-4111-8111-111111111111','authenticated','authenticated','a@ciclo-vida.test','{"provider":"email"}'),
  ('00000000-0000-0000-0000-000000000000','b8b8b8b8-2222-4222-8222-222222222222','authenticated','authenticated','b@ciclo-vida.test','{"provider":"email"}');
create temp table t as
  select user_id as uid, household_id as hid, case when user_id = 'a9a9a9a9-1111-4111-8111-111111111111' then 'A' else 'B' end as quien
  from public.profiles where user_id in ('a9a9a9a9-1111-4111-8111-111111111111','b8b8b8b8-2222-4222-8222-222222222222');
grant select on t to authenticated, service_role;

-- Datos financieros mínimos para ambos hogares: catálogo, período, fondo, gasto imputado, plantilla y evento
do $$
declare h record; amb uuid; cat uuid; sub uuid; med uuid;
begin
  for h in select * from t loop
    perform set_config('request.jwt.claims', json_build_object('sub', h.uid, 'role', 'authenticated')::text, true);
    insert into public.ambitos (household_id, name) values (h.hid, 'Casa') returning id into amb;
    insert into public.categorias (household_id, ambito_id, name) values (h.hid, amb, 'Servicios') returning id into cat;
    insert into public.subcategorias (household_id, categoria_id, name) values (h.hid, cat, 'Luz') returning id into sub;
    insert into public.medios_pago (household_id, name) values (h.hid, 'Efectivo') returning id into med;
    perform public.create_expense(jsonb_build_object('description', 'Recibo ' || h.quien, 'amount', 10, 'expense_date', current_date, 'ambito_id', amb, 'categoria_id', cat, 'subcategoria_id', sub, 'payment_method_id', med, 'expense_type', 'fixed', 'is_recurring', false), gen_random_uuid());
    insert into public.expense_templates (household_id, name, description, ambito_id, categoria_id, payment_method_id, expense_type) values (h.hid, 'Plantilla', 'Plantilla', amb, cat, med, 'fixed');
    insert into public.events (household_id, user_id, name, target_date) values (h.hid, h.uid, 'Viaje', current_date + 30);
    insert into public.validated_uploads (bucket, path, object_id, object_version, etag, size_bytes, sha256, mime, user_id, household_id)
      values ('comprobantes', h.hid || '/x/1.pdf', gen_random_uuid(), 'v', 'e', 1, repeat('a', 64), 'application/pdf', h.uid, h.hid);
    insert into public.path_reservations (bucket, path, reason) values ('comprobantes', h.hid || '/x/1.pdf', 'validated'), ('avatares', h.uid || '/a.webp', 'validated');
    insert into public.validation_attempts (user_id, kind) values (h.uid, 'validar');
    insert into respaldo_fondos.budget_periods_20261101 select * from public.budget_periods where household_id = h.hid;
    perform public.record_consent('declaracion_mayor_18', true);
  end loop;
end $$;
select set_config('request.jwt.claims', '', true);

-- Cuenta filas que aún referencian a un hogar o usuario en CUALQUIER tabla (así una tabla nueva olvidada hace fallar la prueba)
create function pg_temp.restos(p_quien text) returns text language plpgsql as $$
declare c record; n bigint; v uuid; salida text := '';
begin
  for c in
    select x.table_schema, x.table_name, x.column_name from information_schema.columns x join information_schema.tables tt using (table_schema, table_name)
    where tt.table_type = 'BASE TABLE' and (x.table_schema = 'public' or x.table_schema like 'respaldo\_%')
      and x.column_name in ('household_id', 'user_id', 'created_by', 'annulled_by', 'executed_by') order by 1, 2, 3
  loop
    select case when c.column_name = 'household_id' then hid else uid end into v from t where quien = p_quien;
    execute format('select count(*) from %I.%I where %I = $1', c.table_schema, c.table_name, c.column_name) into n using v;
    if n > 0 then salida := salida || c.table_name || '.' || c.column_name || '=' || n || ' '; end if;
  end loop;
  return btrim(salida);
end $$;
create temp table antes_b as select pg_temp.restos('B') as r;
select ok(pg_temp.restos('A') like '%expenses.household_id=1%' and pg_temp.restos('A') like '%budget_periods_20261101.household_id=%', 'A tiene datos (incluida una copia de respaldo interna)');

-- Valores por defecto: todo apagado
select is(public.eliminacion_habilitada(), false, 'la eliminación de cuenta nace deshabilitada');
select is((select count(*)::int from public.politica_retencion where dias is not null), 0, 'ningún plazo de retención viene definido');
select is((select count(*)::int from public.aplicar_retencion(false) where aplicada or filas > 0), 0, 'sin plazos definidos no se borra nada, ni pidiendo aplicar');
select throws_ok($$update public.politica_retencion set dias = 30 where categoria = 'eventos_seguridad'$$, '23514', null, 'no se admite un plazo sin quién lo validó y cuándo');
select throws_ok($$select public.iniciar_eliminacion_cuenta('a9a9a9a9-1111-4111-8111-111111111111')$$, 'GD020', null, 'deshabilitada: ni la administración puede iniciarla');

-- Permisos: el cliente no ejecuta funciones privilegiadas ni lee tablas internas
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a9a9a9a9-1111-4111-8111-111111111111","role":"authenticated"}',true);
select throws_ok($$select public.iniciar_eliminacion_cuenta('b8b8b8b8-2222-4222-8222-222222222222')$$, '42501', null, 'el cliente no inicia eliminaciones');
select throws_ok($$select public.purgar_datos_cuenta(gen_random_uuid())$$, '42501', null, 'el cliente no purga');
select throws_ok($$select public.finalizar_eliminacion_cuenta(gen_random_uuid())$$, '42501', null, 'el cliente no finaliza');
select throws_ok($$select * from public.aplicar_retencion(true)$$, '42501', null, 'el cliente no ejecuta la retención');
select throws_ok($$select public.atender_solicitud_datos(gen_random_uuid(), 'atendida', 'x')$$, '42501', null, 'el cliente no atiende solicitudes');
select throws_ok($$update public.ajustes_privacidad set eliminacion_habilitada = true$$, '42501', null, 'el cliente no habilita la eliminación');
select throws_ok($$select * from public.account_deletions$$, '42501', null, 'el cliente no lee las constancias');

-- Solicitudes de derechos y trazabilidad
select lives_ok($$select public.crear_solicitud_datos('cancelacion', '  Quiero eliminar mi cuenta  ')$$, 'A crea una solicitud de cancelación');
select throws_ok($$select public.crear_solicitud_datos('cancelacion', 'otra vez')$$, 'GD023', null, 'solo una abierta por tipo');
select throws_ok($$select public.crear_solicitud_datos('acceso', '   ')$$, '22023', null, 'exige una descripción');
select throws_ok($$select public.crear_solicitud_datos('borrado', 'x')$$, '22023', null, 'rechaza tipos desconocidos');
select lives_ok($$select public.crear_solicitud_datos('oposicion', 'No quiero comunicaciones')$$, 'otro tipo sí puede abrirse');
select lives_ok($$select public.desistir_solicitud_datos((select id from public.data_requests where type = 'oposicion'))$$, 'A desiste de una');
select throws_ok($$select public.desistir_solicitud_datos((select id from public.data_requests where type = 'oposicion'))$$, 'GD004', null, 'no se desiste dos veces');
select is((select detail from public.data_requests where type = 'cancelacion'), 'Quiero eliminar mi cuenta', 'guarda el texto recortado');
select lives_ok($$select public.registrar_exportacion('completa')$$, 'deja constancia de la exportación');
select lives_ok($$select public.registrar_exportacion('completa')$$, 'repetirla en el mismo minuto no falla');
select is((select count(*)::int from public.security_events where event = 'exportacion_completa'), 1, 'ni duplica la constancia');
select throws_ok($$delete from public.security_events$$, '42501', null, 'la persona no borra su trazabilidad');
select throws_ok($$insert into public.data_requests (user_id, type, detail) values ('b8b8b8b8-2222-4222-8222-222222222222', 'acceso', 'x')$$, '42501', null, 'no se insertan solicitudes directamente');
select is((select count(*)::int from public.mis_intentos_validacion()), 1, 've sus propios intentos de validación');
select set_config('request.jwt.claims','{"sub":"b8b8b8b8-2222-4222-8222-222222222222","role":"authenticated"}',true);
select is((select (select count(*) from public.data_requests) + (select count(*) from public.data_request_events) + (select count(*) from public.security_events))::int, 0, 'B no ve solicitudes ni eventos de A');
reset role;
select throws_ok($$update public.security_events set event = 'exportacion_csv'$$, 'P0001', null, 'la trazabilidad no se edita ni con privilegios');
select throws_ok($$select public.atender_solicitud_datos((select id from public.data_requests where type = 'cancelacion'), 'atendida', '')$$, '22023', null, 'no se cierra sin respuesta');

-- Retención con un plazo validado (solo en esta transacción de prueba)
update public.politica_retencion set dias = 30, validado_por = 'Prueba', validado_el = current_date where categoria = 'intentos_validacion';
insert into public.validation_attempts (user_id, kind, created_at) values ('b8b8b8b8-2222-4222-8222-222222222222', 'validar', now() - interval '40 days');
select is((select filas::int from public.aplicar_retencion(true) where categoria = 'intentos_validacion'), 1, 'la simulación cuenta lo vencido');
select is((select count(*)::int from public.validation_attempts where user_id = 'b8b8b8b8-2222-4222-8222-222222222222'), 2, 'la simulación no borra');
select is((select filas::int from public.aplicar_retencion(false) where categoria = 'intentos_validacion'), 1, 'al aplicar borra solo lo vencido');
select is((select count(*)::int from public.validation_attempts where user_id = 'b8b8b8b8-2222-4222-8222-222222222222'), 1, 'conserva lo reciente');
update antes_b set r = pg_temp.restos('B');

-- Eliminación (habilitada solo dentro de esta transacción)
update public.ajustes_privacidad set eliminacion_habilitada = true;
insert into public.household_members (household_id, user_id, role) select hid, 'b8b8b8b8-2222-4222-8222-222222222222', 'owner' from t where quien = 'A';
select throws_ok($$select public.iniciar_eliminacion_cuenta('a9a9a9a9-1111-4111-8111-111111111111')$$, 'GD021', null, 'un hogar compartido requiere atención manual');
delete from public.household_members where user_id = 'b8b8b8b8-2222-4222-8222-222222222222' and household_id = (select hid from t where quien = 'A');
create temp table elim as select public.iniciar_eliminacion_cuenta('a9a9a9a9-1111-4111-8111-111111111111') as id;
select is(public.iniciar_eliminacion_cuenta('a9a9a9a9-1111-4111-8111-111111111111'), (select id from elim), 'reanudable: repetir devuelve la misma');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a9a9a9a9-1111-4111-8111-111111111111","role":"authenticated"}',true);
select is((select count(*)::int from public.expenses) + (select count(*)::int from public.households), 0, 'desde el primer paso la cuenta ya no accede a nada');
select is(public.cuenta_activa(), false, 'ni puede subir archivos');
reset role;
select set_config('request.jwt.claims', '', true);
insert into storage.objects (bucket_id, name) select 'comprobantes', hid || '/y/2.pdf' from t where quien = 'A';
select throws_ok(format('select public.purgar_datos_cuenta(%L)', (select id from elim)), 'GD022', null, 'con archivos pendientes no borra datos');
set local session_replication_role = replica; -- Storage impide borrar sus filas por SQL; en producción lo hace su API
delete from storage.objects where bucket_id = 'comprobantes' and name = (select hid || '/y/2.pdf' from t where quien = 'A');
set local session_replication_role = origin;
select lives_ok(format('select public.purgar_datos_cuenta(%L); set constraints all immediate', (select id from elim)), 'purga los datos y las restricciones diferidas se cumplen');
select throws_ok(format('select public.finalizar_eliminacion_cuenta(%L)', (select id from elim)), 'GD022', null, 'no finaliza mientras exista la cuenta de acceso');
delete from auth.users where id = 'a9a9a9a9-1111-4111-8111-111111111111';
select lives_ok(format('select public.finalizar_eliminacion_cuenta(%L)', (select id from elim)), 'finaliza tras eliminar la cuenta de acceso');
select is(pg_temp.restos('A'), '', 'no queda ninguna fila de A en ninguna tabla');
select is(pg_temp.restos('B'), (select r from antes_b), 'B conserva exactamente lo que tenía');
select ok((select status = 'completada' and user_id is null and household_ids = '{}' and (summary ->> 'expenses')::int = 1 from public.account_deletions), 'queda una constancia sin identificadores directos');
select ok((select count(*) = 2 and bool_and(detail is null and response is null and user_id is null) and bool_or(status = 'atendida') from public.data_requests), 'las solicitudes se conservan sin texto ni titular');

select * from finish();
rollback;
