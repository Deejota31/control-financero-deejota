import { mkdirSync } from 'node:fs'
import { type Page } from '@playwright/test'
import { sqlLocal } from './db'
import { expect, test } from './fixtures'

/**
 * Revisión visual responsive del Gate 2 (acceso, retorno OAuth, onboarding completo con foto, configuración y tour). Además de guardar capturas
 * en qa/capturas-gate2/ para revisarlas a ojo, comprueba geometría: sin scroll horizontal, ningún control fuera de pantalla ni tapado,
 * acciones alcanzables con poca altura (teclado abierto) y tarjeta del tour dentro del viewport.
 */
const UID = '44444444-4444-4444-4444-444444444444'
const CORREO = 'visual.gate2@example.test'
const CLAVE = 'Visual-Gate2-2026'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const DIR = 'qa/capturas-gate2'
const PANTALLAS = [
  { id: 'iphone', w: 390, h: 844 },
  { id: 'android', w: 412, h: 915 },
  { id: 'tablet', w: 820, h: 1180 },
  { id: 'escritorio', w: 1440, h: 900 },
] as const

function crear(completo: boolean) {
  limpiar()
  sqlLocal(`do $do$ begin
    insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000','${UID}','authenticated','authenticated','${CORREO}',crypt('${CLAVE}',gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
    insert into auth.identities (id,user_id,provider_id,identity_data,provider,created_at,updated_at,last_sign_in_at)
    values (gen_random_uuid(),'${UID}','${UID}',jsonb_build_object('sub','${UID}','email','${CORREO}','email_verified',true),'email',now(),now(),now());
  end $do$`)
  if (completo) sqlLocal(`update public.profiles set onboarding_status='completed', onboarding_step=10, display_name='Ana Visual' where user_id='${UID}'`)
}
function limpiar() {
  sqlLocal(`set local session_replication_role = replica; delete from storage.objects where bucket_id = 'avatares' and name like '${UID}/%'`)
  sqlLocal(`do $do$ begin delete from public.households where created_by = '${UID}'; delete from auth.users where id = '${UID}'; end $do$`)
}

async function sinProblemas(page: Page, contexto: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `scroll horizontal en ${contexto}`).toBeLessThanOrEqual(1)
  const fuera = await page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll('button, a[href], input, [role="radio"], [role="tab"]')) {
      const r = (el as HTMLElement).getBoundingClientRect()
      const s = getComputedStyle(el as HTMLElement)
      if (r.width === 0 || r.height === 0 || s.visibility === 'hidden' || (el as HTMLElement).closest('.sr-only')) continue
      if (r.left < -1 || r.right > window.innerWidth + 1) out.push(`${el.tagName} «${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}» x=${Math.round(r.left)}..${Math.round(r.right)}`)
    }
    return out
  })
  expect(fuera, `controles fuera de pantalla en ${contexto}`).toEqual([])
}

async function foto(page: Page, nombre: string) {
  mkdirSync(DIR, { recursive: true })
  await page.screenshot({ path: `${DIR}/${nombre}.png`, fullPage: true })
}
async function tema(page: Page, t: 'claro' | 'oscuro') {
  const actual = await page.locator('html').getAttribute('data-theme')
  if ((t === 'oscuro') !== (actual === 'dark')) await page.getByRole('switch', { name: /Cambiar a tema/ }).filter({ visible: true }).first().click()
  await page.waitForTimeout(600) // deja terminar la transición de color antes de medir y fotografiar
}
async function entrar(page: Page) {
  await page.goto('/acceso')
  await page.getByLabel('Correo').fill(CORREO)
  await page.getByLabel('Contraseña', { exact: true }).fill(CLAVE)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
}

test.afterAll(() => limpiar())

for (const p of PANTALLAS) {
  for (const t of ['claro', 'oscuro'] as const) {
    test.describe(`${p.id} ${p.w}×${p.h} · ${t}`, () => {
      test.use({ viewport: { width: p.w, height: p.h } })

      test('acceso con Google/Facebook y retorno OAuth con error', async ({ page }) => {
        await page.goto('/acceso')
        await tema(page, t)
        await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible()
        await sinProblemas(page, 'login')
        await foto(page, `${p.id}-${t}-login`)
        await page.goto('/auth/callback?error=access_denied')
        await tema(page, t)
        await expect(page.getByText(/Cancelaste el acceso/)).toBeVisible()
        await sinProblemas(page, 'callback')
        await foto(page, `${p.id}-${t}-callback`)
      })

      test('onboarding completo con foto', async ({ page }) => {
        crear(false)
        await entrar(page)
        await expect(page).toHaveURL(/bienvenida/)
        await tema(page, t)
        const pasos = ['bienvenida', 'perfil', 'preferencias', 'hogar', 'planificacion']
        const titulos = ['¡Te damos la bienvenida!', 'Tu perfil', 'Preferencias', 'Tu hogar', 'Planificación']
        for (let i = 0; i < pasos.length; i++) {
          await expect(page.getByRole('heading', { name: titulos[i] })).toBeVisible() // la captura es del paso, no del anterior
          await expect(page.getByRole('button', { name: /Continuar|Planificar este mes/ }).last()).toBeEnabled()
          if (i === 0) await page.getByLabel(/Declaro que tengo/).check()
          if (i === 1) {
            await page.getByLabel('Alias').fill('Ana Visual')
            await page.getByLabel('Foto de perfil').setInputFiles({ name: 'yo.png', mimeType: 'image/png', buffer: PNG })
            await expect(page.getByRole('button', { name: 'Cambiar foto' })).toBeVisible()
            await expect.poll(() => page.getByRole('main').locator('img').evaluate((im: HTMLImageElement) => im.complete && im.naturalWidth > 0)).toBe(true)
          }
          await sinProblemas(page, `onboarding ${pasos[i]}`)
          await foto(page, `${p.id}-${t}-onboarding-${i + 1}-${pasos[i]}`)
          // con poca altura (teclado abierto) el botón principal sigue alcanzable haciendo scroll
          const alto = page.viewportSize()!.height
          await page.setViewportSize({ width: p.w, height: 380 })
          const accion = page.getByRole('button', { name: /Continuar|Planificar este mes/ }).last()
          await accion.scrollIntoViewIfNeeded()
          await expect(accion).toBeInViewport()
          await page.setViewportSize({ width: p.w, height: alto })
          if (i < pasos.length - 1) await page.getByRole('button', { name: 'Continuar' }).click()
        }
        await page.getByRole('button', { name: 'Lo haré después' }).click()
        // Tour: tarjeta dentro del viewport y resaltado visible en cada paso
        await expect(page.getByRole('dialog', { name: 'Recorrido por el Dashboard' })).toBeVisible()
        for (let i = 1; i <= 5; i++) {
          const caja = await page.getByRole('dialog', { name: 'Recorrido por el Dashboard' }).boundingBox()
          expect(caja && caja.x >= 0 && caja.y >= 0 && caja.x + caja.width <= p.w + 1 && caja.y + caja.height <= page.viewportSize()!.height + 1, `tarjeta del tour fuera de pantalla en el paso ${i}`).toBe(true)
          await foto(page, `${p.id}-${t}-tour-${i}`)
          await page.getByRole('button', { name: i === 5 ? 'Terminar' : 'Siguiente', exact: true }).click()
        }
      })

      test('configuración: perfil con foto, cuenta y privacidad', async ({ page }) => {
        crear(true)
        await entrar(page)
        await expect(page).not.toHaveURL(/bienvenida|acceso/)
        await tema(page, t)
        for (const [seccion, espera] of [['perfil', 'Formato de fecha'], ['cuenta', 'Métodos de acceso'], ['privacidad', 'Tus derechos sobre tus datos']] as const) {
          await page.goto(`/configuracion?seccion=${seccion}`)
          await expect(page.getByText(espera).first()).toBeVisible()
          await sinProblemas(page, `configuración ${seccion}`)
          await foto(page, `${p.id}-${t}-config-${seccion}`)
        }
      })
    })
  }
}
