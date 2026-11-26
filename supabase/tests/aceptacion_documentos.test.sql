begin;
select plan(5);
insert into auth.users(instance_id,id,aud,role,email) values ('00000000-0000-0000-0000-000000000000','d4d4d4d4-4444-4444-8444-444444444444','authenticated','authenticated','d@documentos.test');
insert into public.legal_documents(doc_type,version,title,url,sha256,published_at) values
  ('terminos','p1','Términos de prueba','https://example.test/t1','x',now() - interval '2 days'),
  ('terminos','p2','Términos de prueba 2','https://example.test/t2','x',now() - interval '1 day'),
  ('privacidad','p1','Privacidad de prueba','https://example.test/p1','x',now() - interval '1 day'),
  ('privacidad','futura','Aún no vigente','https://example.test/p2','x',now() + interval '1 day');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d4d4d4d4-4444-4444-8444-444444444444","role":"authenticated"}',true);
select public.record_consent('declaracion_mayor_18', true);
select throws_ok($$select public.finish_onboarding()$$,'22023','Falta aceptar los documentos publicados.','no se termina sin aceptar los documentos');
select public.record_consent('terminos', true, 'terminos', 'p1');
select public.record_consent('privacidad', true, 'privacidad', 'p1');
select throws_ok($$select public.finish_onboarding()$$,'22023',null,'una versión anterior de los términos no basta');
select lives_ok($$select public.record_consent('terminos', true, 'terminos', 'p2')$$,'acepta la versión vigente');
select throws_ok($$select public.record_consent('privacidad', true, 'privacidad', 'futura')$$,'22023',null,'no se acepta un documento que aún no está vigente');
select is((public.finish_onboarding())->>'onboarding_status','completed','con las versiones vigentes aceptadas, termina');
select * from finish();
rollback;
