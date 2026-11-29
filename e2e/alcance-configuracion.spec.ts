import { sqlLocal } from './db'
import { expect, test } from './fixtures'
const UID = '55555555-5555-5555-5555-555555555555'
test('el final de Configuración queda por encima de la barra inferior y del botón flotante (móvil y tablet)', async ({ page }) => {
  sqlLocal(`do $do$ begin delete from public.households where created_by='${UID}'; delete from auth.users where id='${UID}'; end $do$`)
  sqlLocal(`do $do$ begin insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new) values ('00000000-0000-0000-0000-000000000000','${UID}','authenticated','authenticated','alcance@example.test',crypt('Alcance-Gate2-2026',gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','',''); insert into auth.identities (id,user_id,provider_id,identity_data,provider,created_at,updated_at,last_sign_in_at) values (gen_random_uuid(),'${UID}','${UID}',jsonb_build_object('sub','${UID}','email','alcance@example.test','email_verified',true),'email',now(),now(),now()); update public.profiles set onboarding_status='completed', onboarding_step=10, tour_status='skipped' where user_id='${UID}'; end $do$`)
  try {
    for (const [w, h] of [[390, 844], [412, 915], [820, 1180]] as const) {
      await page.setViewportSize({ width: w, height: h })
      await page.goto('/acceso')
      await page.getByLabel('Correo').fill('alcance@example.test')
      await page.getByLabel('Contraseña', { exact: true }).fill('Alcance-Gate2-2026')
      await page.getByRole('button', { name: 'Iniciar sesión' }).click()
      for (const seccion of ['perfil', 'cuenta', 'privacidad']) {
        await page.goto(`/configuracion?seccion=${seccion}`)
        await page.waitForLoadState('networkidle')
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        const r = await page.evaluate(() => {
          const nav = [...document.querySelectorAll('nav[aria-label="Módulos"]')].map((n) => n.getBoundingClientRect()).find((b) => b.width > 0 && b.height > 0)!
          const fab = document.querySelector('.fab-gasto')!.getBoundingClientRect()
          const ultimo = [...document.querySelectorAll('main button, main a, main p')].filter((e) => (e as HTMLElement).offsetParent).pop()!.getBoundingClientRect()
          return { nav: nav.top, fabTop: fab.top, ultimoBottom: ultimo.bottom, ultimoRight: ultimo.right, fabLeft: fab.left }
        })
        expect(r.ultimoBottom, `${w}×${h} ${seccion}: el último elemento queda tapado por la barra inferior`).toBeLessThanOrEqual(r.nav + 1)
        expect(r.ultimoBottom <= r.fabTop + 1 || r.ultimoRight <= r.fabLeft + 1, `${w}×${h} ${seccion}: el último elemento queda bajo el botón flotante`).toBe(true)
      }
      await page.evaluate(() => localStorage.clear())
      await page.context().clearCookies()
    }
  } finally {
    sqlLocal(`do $do$ begin delete from public.households where created_by='${UID}'; delete from auth.users where id='${UID}'; end $do$`)
  }
})
