begin;
select plan(23);
insert into auth.users(instance_id,id,aud,role,email) values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','authenticated','authenticated','a@val.test'),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','authenticated','authenticated','b@val.test');
create temp table ctx as select
  (select household_id from public.profiles where user_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') as ha,
  (select household_id from public.profiles where user_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') as hb;
grant select on ctx to authenticated;

-- Objetos de Storage de prueba (metadatos como los escribe Storage: eTag y tamaño del contenido real). El disparador de subida reserva cada ruta.
insert into storage.objects(id,bucket_id,name,version,metadata) select '11111111-0000-0000-0000-000000000001','comprobantes',ha||'/g/1.pdf','v1','{"eTag":"\"e1\"","size":10}'::jsonb from ctx;
insert into storage.objects(id,bucket_id,name,version,metadata) select '11111111-0000-0000-0000-000000000002','comprobantes',ha||'/g/hist.pdf','v1','{"eTag":"\"h1\"","size":20}'::jsonb from ctx;
insert into storage.objects(id,bucket_id,name,version,metadata) select '11111111-0000-0000-0000-000000000003','comprobantes',ha||'/g/pend.pdf','v1','{"eTag":"\"p1\"","size":30}'::jsonb from ctx;

-- 1-2. Sin validar no hay disponibilidad
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/1.pdf' from ctx)),'un archivo subido sin validar no está disponible');
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/pend.pdf' from ctx)),'un archivo pendiente tampoco');

-- 3. La Edge Function registra la identidad exacta del objeto aprobado
insert into public.validated_uploads(bucket,path,object_id,object_version,etag,size_bytes,sha256,mime,user_id,household_id)
  select 'comprobantes',ha||'/g/1.pdf','11111111-0000-0000-0000-000000000001','v1','"e1"',10,repeat('a',64),'application/pdf','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',ha from ctx;
select ok(public.objeto_validado('comprobantes',(select ha||'/g/1.pdf' from ctx)),'el objeto exactamente validado está disponible');

-- 4-7. Cambian los bytes (eTag), el tamaño o la versión: la validación deja de coincidir
update storage.objects set metadata='{"eTag":"\"e2\"","size":10}'::jsonb where id='11111111-0000-0000-0000-000000000001';
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/1.pdf' from ctx)),'si cambia el eTag (otros bytes) deja de estar disponible');
update storage.objects set metadata='{"eTag":"\"e1\"","size":11}'::jsonb where id='11111111-0000-0000-0000-000000000001';
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/1.pdf' from ctx)),'si cambia el tamaño deja de estar disponible');
update storage.objects set metadata='{"eTag":"\"e1\"","size":10}'::jsonb, version='v2' where id='11111111-0000-0000-0000-000000000001';
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/1.pdf' from ctx)),'si cambia la versión deja de estar disponible');
update storage.objects set version='v1' where id='11111111-0000-0000-0000-000000000001';
select ok(public.objeto_validado('comprobantes',(select ha||'/g/1.pdf' from ctx)),'restaurados versión, eTag y tamaño vuelve a coincidir');

-- 8-10. Borrar un objeto no libera su ruta: la reserva (clave primaria) impide subir otro objeto en ella
select is((select reason from public.path_reservations where bucket='comprobantes' and path=(select ha||'/g/1.pdf' from ctx)),'upload','subir un objeto reserva su ruta (disparador, no el cliente)');
set local session_replication_role = replica;
delete from storage.objects where id='11111111-0000-0000-0000-000000000001';
set local session_replication_role = origin;
select throws_ok($$insert into storage.objects(id,bucket_id,name,version,metadata) select '11111111-0000-0000-0000-0000000000f1','comprobantes',ha||'/g/1.pdf','v1','{"eTag":"\"e1\"","size":10}'::jsonb from ctx$$,'23505',null,'tras borrar el objeto la ruta sigue reservada: no se puede subir otro');
select ok(public.ruta_reservada('comprobantes',(select ha||'/g/1.pdf' from ctx)) and not public.ruta_reservada('comprobantes',(select ha||'/g/libre.pdf' from ctx)),'ruta_reservada distingue rutas usadas de rutas libres');
-- Aun sin la reserva (p. ej. si el disparador no existiera), un objeto nuevo en la ruta no hereda la validación (distinto id)
delete from public.path_reservations where bucket='comprobantes' and path=(select ha||'/g/1.pdf' from ctx);
insert into storage.objects(id,bucket_id,name,version,metadata) select '11111111-0000-0000-0000-0000000000f1','comprobantes',ha||'/g/1.pdf','v1','{"eTag":"\"e1\"","size":10}'::jsonb from ctx;
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/1.pdf' from ctx)),'un objeto nuevo en la misma ruta, aunque tenga los mismos metadatos, no hereda la validación');

-- 12-14. Histórico: identificado explícitamente, mismo objeto; en cuarentena deja de servirse
insert into public.legacy_receipts(object_id,path,object_version,etag,size_bytes,household_id)
  select '11111111-0000-0000-0000-000000000002',ha||'/g/hist.pdf','v1','"h1"',20,ha from ctx;
select ok(public.objeto_validado('comprobantes',(select ha||'/g/hist.pdf' from ctx)),'un comprobante histórico identificado sigue disponible');
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/pend.pdf' from ctx)),'un objeto que no está identificado como histórico no se beneficia');
update public.legacy_receipts set review_status='rejected' where object_id='11111111-0000-0000-0000-000000000002';
select ok(not public.objeto_validado('comprobantes',(select ha||'/g/hist.pdf' from ctx)),'un histórico en cuarentena (rechazado) deja de servirse');
select ok(public.ruta_reservada('comprobantes',(select ha||'/g/hist.pdf' from ctx)),'la ruta de un histórico en cuarentena sigue reservada');

-- Reservas: una sola fila por (bucket, ruta) y ninguna política o privilegio de cliente
select throws_ok($$insert into public.path_reservations(bucket,path,reason) select 'comprobantes',ha||'/g/hist.pdf','upload' from ctx$$,'23505',null,'la clave primaria impide reservar dos veces la misma ruta');

-- 18-21. El cliente no escribe ni ve lo ajeno
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}',true);
select is((select count(*)::int from public.validated_uploads)+(select count(*)::int from public.legacy_receipts),0,'B no ve validaciones ni históricos del hogar de A');
select throws_ok($$insert into public.validated_uploads(bucket,path,object_id,object_version,etag,size_bytes,sha256,mime,user_id) values ('comprobantes','x/y.pdf',gen_random_uuid(),'v','e',1,repeat('a',64),'application/pdf','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')$$,'42501',null,'un usuario no registra validaciones por su cuenta');
select throws_ok($$select count(*) from public.path_reservations$$,'42501',null,'un usuario no puede ni leer las reservas de rutas');
select throws_ok($$delete from public.path_reservations$$,'42501',null,'ni borrarlas');
select throws_ok($$update public.legacy_receipts set review_status='validated'$$,'42501',null,'ni sacar un histórico de la cuarentena');
reset role;
-- Mantenimiento de huérfanos: solo la clave de servicio ejecuta las funciones
select ok(not has_function_privilege('authenticated','public.liberar_reservas_huerfanas(int)','execute') and not has_function_privilege('anon','public.listar_subidas_abandonadas(int)','execute'),'el mantenimiento de huérfanos no es invocable desde la API de usuarios');
-- Ninguna política permite UPDATE (upsert, mover) sobre Storage
select is((select count(*)::int from pg_policies where schemaname='storage' and tablename='objects' and cmd in ('UPDATE','ALL')),0,'Storage no tiene políticas de UPDATE: no hay upsert ni reemplazo de bytes');
select * from finish();
rollback;
