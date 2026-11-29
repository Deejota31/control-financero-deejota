begin;
select plan(28);
insert into auth.users(instance_id,id,aud,role,email,raw_app_meta_data) values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','authenticated','authenticated','a@onb.test','{"provider":"email"}'),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','authenticated','authenticated','b@onb.test','{"provider":"email"}'),
  ('00000000-0000-0000-0000-000000000000','cccccccc-cccc-cccc-cccc-cccccccccccc','authenticated','authenticated','c@onb.test','{"provider":"google"}');

-- Alta: un hogar, una membresía y un perfil por usuario; onboarding pendiente; sin contraseña si entró con un proveedor
select is((select onboarding_status from public.profiles where user_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),'pending','una cuenta nueva empieza con el onboarding pendiente');
select is((select count(*)::int from public.households where created_by in ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','cccccccc-cccc-cccc-cccc-cccccccccccc')),3,'un hogar por usuario, sin duplicados');
select is((select password_set from public.profiles where user_id='cccccccc-cccc-cccc-cccc-cccccccccccc'),false,'quien entra con Google no tiene contraseña local');
select is((select password_set from public.profiles where user_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),true,'quien entra con correo sí');

-- Como A
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}',true);
select is((public.save_onboarding('{"step":2,"display_name":"  Ana  ","timezone":"America/Lima","theme":"oscuro","household_name":"Casa de Ana"}'::jsonb))->>'display_name','Ana','guarda el alias recortado');
select is((select onboarding_status from public.profiles),'in_progress','el primer guardado pasa a «en curso»');
select is((select name from public.households),'Casa de Ana','renombra el hogar propio');
select is((public.save_onboarding('{"step":1}'::jsonb))->>'onboarding_step','2','el paso nunca retrocede (reanudar donde se quedó)');
select is((public.save_onboarding('{"step":2,"display_name":"Ana","household_name":"Casa de Ana"}'::jsonb))->>'display_name','Ana','guardar dos veces es idempotente');
select throws_ok($$select public.save_onboarding('{"timezone":"Marte/Olimpo"}'::jsonb)$$,'22023',null,'rechaza zonas horarias inválidas');
select throws_ok($$select public.save_onboarding('{"theme":"neon"}'::jsonb)$$,'22023',null,'rechaza temas inválidos');
select throws_ok($$select public.save_onboarding('{"household_name":"   "}'::jsonb)$$,'22023',null,'rechaza un hogar sin nombre');
select throws_ok($$select public.finish_onboarding()$$,'22023',null,'no se puede terminar sin la declaración de mayoría de edad');
select throws_ok($$select public.record_consent('terminos', true)$$,'22023',null,'no se registra la aceptación de un documento que no existe');
select lives_ok($$select public.record_consent('declaracion_mayor_18', true)$$,'registra la declaración de mayoría de edad');
select is((public.finish_onboarding())->>'onboarding_status','completed','con la declaración, termina el onboarding');
select is((public.finish_onboarding())->>'onboarding_status','completed','terminar dos veces es idempotente');
select throws_ok($$update public.user_consents set granted=false$$,'42501',null,'la evidencia no se edita (sin privilegio)');
select lives_ok($$select public.record_consent('declaracion_mayor_18', false)$$,'revocar es una fila nueva');
select is((select count(*)::int from public.user_consents),2,'la evidencia conserva ambas filas');

-- B no ve ni toca lo de A
reset role;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}',true);
set local role authenticated;
select is((select count(*)::int from public.user_consents),0,'B no ve los consentimientos de A');
select is((select name is distinct from 'Casa de Ana' from public.households),true,'B conserva su propio hogar sin cambios');
reset role;
-- El disparador de inmutabilidad protege también frente a roles privilegiados
select throws_ok($$update public.user_consents set granted=true$$,'P0001',null,'tampoco el propietario de la tabla edita evidencias');

-- Gancho y disparador de identidades sociales
select is(public.hook_before_user_created('{"user":{"email":"x@y.z","app_metadata":{"provider":"email"}}}'::jsonb),'{}'::jsonb,'el gancho deja pasar el correo');
select ok(public.hook_before_user_created('{"user":{"app_metadata":{"provider":"facebook"},"user_metadata":{}}}'::jsonb) ? 'error','el gancho rechaza un proveedor sin correo');
select ok(public.hook_before_user_created('{"user":{"email":"x@y.z","app_metadata":{"provider":"google"},"user_metadata":{"email_verified":false}}}'::jsonb) ? 'error','el gancho rechaza un correo no verificado');
select is(public.hook_before_user_created('{"user":{"email":"x@y.z","app_metadata":{"provider":"google"},"user_metadata":{"email_verified":true}}}'::jsonb),'{}'::jsonb,'el gancho acepta un correo verificado');
select throws_ok($$insert into auth.identities(provider_id,user_id,identity_data,provider) values ('g1','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','{"email":"b@onb.test"}','google')$$,'22023',null,'no se vincula una identidad social sin correo verificado');
select * from finish();
rollback;
