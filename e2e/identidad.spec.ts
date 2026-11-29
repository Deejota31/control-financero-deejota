import AxeBuilder from '@axe-core/playwright'
import { type Page } from '@playwright/test'
import { sqlLocal } from './db'
import { expect, test } from './fixtures'
import { email, enlaceModulo, iniciarSesion, password } from './helpers'

/**
 * Gate 2 · Identidad. Google y Facebook NO tienen credenciales en este entorno: se prueba todo lo que la aplicación controla
 * (botones, redirección, retorno con error, cancelación, mensajes, vinculación rechazada por el servidor) interceptando la
 * respuesta del proveedor. El flujo completo con un proveedor real queda para el entorno de pruebas con credenciales oficiales.
 */
const CALLBACK = '/auth/callback'

/** Simula que el proveedor devuelve a la persona a /auth/callback con los parámetros dados (sin tocar ningún servicio externo). */
async function proveedorResponde(page: Page, consulta: string) {
  await page.route('**/auth/v1/authorize**', (route) => route.fulfill({ status: 302, headers: { location: `http://127.0.0.1:5173${CALLBACK}?${consulta}` } }))
}

test.describe('Acceso con Google y Facebook (sin credenciales: retorno simulado)', () => {
  test('los botones aparecen y llevan al proveedor con el retorno a /auth/callback', async ({ page }) => {
    let url = ''
    await page.route('**/auth/v1/authorize**', (route) => { url = route.request().url(); return route.fulfill({ status: 302, headers: { location: `http://127.0.0.1:5173${CALLBACK}?error=access_denied` } }) })
    await page.goto('/acceso')
    await expect(page.getByText('o continúa con')).toBeVisible()
    await page.getByRole('button', { name: 'Continuar con Google' }).click()
    await expect(page.getByText(/Cancelaste el acceso con/)).toBeVisible()
    const u = new URL(url)
    expect(u.searchParams.get('provider')).toBe('google')
    expect(u.searchParams.get('redirect_to')).toBe(`http://127.0.0.1:5173${CALLBACK}`)
    expect(u.searchParams.get('code_challenge')).toBeTruthy() // PKCE
    expect(url).not.toMatch(/access_token|refresh_token/)
  })

  for (const [nombre, consulta, esperado] of [
    ['acceso cancelado', 'error=access_denied&error_code=access_denied&error_description=The+user+denied+access', /Cancelaste el acceso con Google/],
    ['error del proveedor', 'error=server_error&error_code=unexpected_failure&error_description=boom+interno', /No se pudo completar el acceso con Google/],
    ['correo no verificado o ausente', 'error=server_error&error_description=Error+getting+user+email+from+external+provider', /no compartió un correo verificado/],
    ['registro cerrado', 'error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed', /registro no está abierto/],
  ] as const) {
    test(`retorno con ${nombre}: mensaje claro, sin sesión y sin filtrar el texto del proveedor`, async ({ page }) => {
      await proveedorResponde(page, consulta)
      await page.goto('/acceso')
      await page.getByRole('button', { name: 'Continuar con Google' }).click()
      await expect(page.getByRole('alert').or(page.getByText(esperado)).first()).toBeVisible()
      await expect(page.getByText(esperado)).toBeVisible()
      expect(await page.locator('body').innerText()).not.toMatch(/boom interno/)
      expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token(?!.*code-verifier)/.test(k)))).toEqual([])
      await page.getByRole('link', { name: 'Volver a iniciar sesión' }).click()
      await expect(page).toHaveURL(/\/acceso$/)
    })
  }

  test('Facebook sin correo se informa con su propio nombre', async ({ page }) => {
    await page.route('**/auth/v1/authorize**', (route) => route.fulfill({ status: 302, headers: { location: `http://127.0.0.1:5173${CALLBACK}?error=server_error&error_description=Error+getting+user+email+from+external+provider&proveedor=facebook` } }))
    await page.goto('/acceso')
    await page.getByRole('button', { name: 'Continuar con Facebook' }).click()
    await expect(page.getByText(/Facebook no compartió un correo verificado/)).toBeVisible()
  })

  test('entrar a /auth/callback sin código ni sesión no deja a la persona atascada', async ({ page }) => {
    await page.goto(CALLBACK)
    await expect(page.getByText('No pudimos completar el acceso')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Volver a iniciar sesión' })).toBeVisible()
  })

  test('un parámetro «destino» o «redirect» en el retorno nunca se usa para navegar', async ({ page }) => {
    await page.goto(`${CALLBACK}?error=access_denied&destino=https://evil.test&redirect_to=https://evil.test`)
    await expect(page.getByText(/Cancelaste el acceso/)).toBeVisible()
    await expect(page).toHaveURL(/127\.0\.0\.1:5173/)
  })
})

test.describe('Métodos de acceso de una cuenta existente', () => {
  test.skip(!email || !password, 'Define E2E_USER_EMAIL y E2E_USER_PASSWORD en .env.local')

  test('lista el correo como método, ofrece vincular y el servidor sin proveedor activo rechaza con un mensaje claro', async ({ page }) => {
    await iniciarSesion(page)
    await enlaceModulo(page, 'Configuración').first().click()
    await page.getByRole('tab', { name: /^Cuenta y seguridad/ }).click()
    const lista = page.getByRole('list', { name: 'Métodos de acceso' })
    await expect(lista.getByText('Correo y contraseña')).toBeVisible()
    await expect(lista.getByRole('button', { name: /Desvincular/ })).toHaveCount(0) // nada vinculado todavía
    await lista.getByRole('button', { name: 'Vincular Google' }).click()
    await expect(page.getByRole('alert').getByText(/El acceso con Google no está disponible por ahora|No se pudo completar el acceso con Google/)).toBeVisible()
    await expect(page).toHaveURL(/configuracion/)
  })

  test('con inicio de sesión reciente vincular no pide contraseña; la sección de contraseña sigue disponible', async ({ page }) => {
    await iniciarSesion(page)
    await page.goto('/configuracion?seccion=cuenta')
    await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeVisible()
    await page.getByRole('button', { name: 'Vincular Facebook' }).click()
    await expect(page.getByLabel('Tu contraseña actual')).toHaveCount(0)
  })

  test('la pestaña Privacidad muestra documentos pendientes de publicación, consentimientos y derechos', async ({ page }) => {
    await iniciarSesion(page)
    await page.goto('/configuracion?seccion=privacidad')
    await expect(page.getByText(/se publicarán aquí antes de abrir el registro/)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Exportar datos' })).toBeVisible()
    await expect(page.getByText(/menores de 18 años no pueden crear cuenta/)).toBeVisible()
  })
})

// ---------- Onboarding de una cuenta nueva ----------
const UID_NUEVO = '33333333-3333-3333-3333-333333333333'
const CORREO_NUEVO = 'onboarding.e2e@example.test'
const CLAVE_NUEVA = 'Onboarding-E2E-2026'
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

function crearCuentaNueva() {
  limpiarCuentaNueva()
  sqlLocal(`do $do$ begin
    insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000','${UID_NUEVO}','authenticated','authenticated','${CORREO_NUEVO}',crypt('${CLAVE_NUEVA}',gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
    insert into auth.identities (id,user_id,provider_id,identity_data,provider,created_at,updated_at,last_sign_in_at)
    values (gen_random_uuid(),'${UID_NUEVO}','${UID_NUEVO}',jsonb_build_object('sub','${UID_NUEVO}','email','${CORREO_NUEVO}','email_verified',true),'email',now(),now(),now());
  end $do$`)
}
function limpiarCuentaNueva() {
  // Storage prohíbe borrar objetos por SQL directo; para la limpieza de pruebas se desactivan sus protecciones solo en esa transacción.
  sqlLocal(`set local session_replication_role = replica; delete from storage.objects where bucket_id = 'avatares' and name like '${UID_NUEVO}/%'`)
  sqlLocal(`do $do$ begin
    delete from public.households where created_by = '${UID_NUEVO}';
    delete from auth.users where id = '${UID_NUEVO}';
  end $do$`)
}
const consulta = (sql: string) => sqlLocal(sql)

async function entrarComoNueva(page: Page) {
  await page.goto('/acceso')
  await page.getByLabel('Correo').fill(CORREO_NUEVO)
  await page.getByLabel('Contraseña', { exact: true }).fill(CLAVE_NUEVA)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).toHaveURL(/\/bienvenida$/)
}

test.describe('Onboarding de una cuenta nueva', () => {
  test.beforeEach(() => crearCuentaNueva())
  test.afterEach(() => limpiarCuentaNueva())

  test('la cuenta nueva pasa por el onboarding, no puede saltarlo y termina con su hogar, perfil y consentimiento guardados una sola vez', async ({ page }) => {
    await entrarComoNueva(page)
    await page.goto('/gastos')
    await expect(page).toHaveURL(/\/bienvenida$/) // las rutas privadas esperan al onboarding

    // 1. Bienvenida: la declaración de mayoría de edad es obligatoria
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByRole('alert')).toContainText('18 años o más')
    await page.getByLabel(/Declaro que tengo/).check()
    await page.getByRole('button', { name: 'Continuar' }).click()

    // 2. Perfil: alias y foto (el servidor valida el contenido real)
    await expect(page.getByRole('heading', { name: 'Tu perfil' })).toBeVisible()
    await page.getByLabel('Alias').fill('Ana E2E')
    await page.getByLabel('Foto de perfil').setInputFiles({ name: 'yo.png', mimeType: 'image/png', buffer: PNG_1X1 })
    await expect(page.getByRole('button', { name: 'Cambiar foto' })).toBeVisible()
    await expect(page.getByRole('main').locator('img')).toBeVisible() // la foto se muestra desde una URL firmada privada
    await expect.poll(() => page.getByRole('main').locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
    expect(consulta(`select count(*) from public.validated_uploads where bucket='avatares' and user_id='${UID_NUEVO}'`)).toBe('1')
    await page.getByRole('button', { name: 'Continuar' }).click()

    // Interrupción: al recargar se retoma en el paso guardado, con el alias ya persistido
    await expect(page.getByRole('heading', { name: 'Preferencias' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Preferencias' })).toBeVisible()
    expect(consulta(`select display_name||'|'||onboarding_status||'|'||onboarding_step from public.profiles where user_id='${UID_NUEVO}'`)).toBe('Ana E2E|in_progress|2')

    // 3. Preferencias
    await page.getByRole('radio', { name: 'Oscuro' }).click()
    await page.getByRole('radio', { name: /Año-mes-día/ }).click()
    await page.getByRole('button', { name: 'Continuar' }).click()

    // 4. Hogar
    await page.getByLabel('Nombre del hogar').fill('Casa E2E')
    await page.getByRole('button', { name: 'Continuar' }).click()

    // 5. Planificación → terminar sin planificar
    await expect(page.getByRole('heading', { name: 'Planificación' })).toBeVisible()
    await page.getByRole('button', { name: 'Lo haré después' }).click()
    await expect(page.getByRole('dialog', { name: 'Recorrido por el Dashboard' })).toBeVisible()

    // Tour: recorre los cinco pasos y termina
    for (let i = 1; i <= 4; i++) {
      await expect(page.getByText(`Paso ${i} de 5`)).toBeVisible()
      await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
    }
    await expect(page.getByText('Paso 5 de 5')).toBeVisible()
    await page.getByRole('button', { name: 'Terminar' }).click()
    await expect(page.getByRole('dialog', { name: 'Recorrido por el Dashboard' })).toHaveCount(0)

    // Persistencia y ausencia de duplicados
    await page.reload()
    await expect(page.getByRole('dialog', { name: 'Recorrido por el Dashboard' })).toHaveCount(0)
    await page.goto('/bienvenida')
    await expect(page).not.toHaveURL(/bienvenida/) // ya completado: no se repite
    expect(consulta(`select onboarding_status||'|'||tour_status||'|'||(avatar_path is not null) from public.profiles where user_id='${UID_NUEVO}'`)).toBe('completed|completed|true')
    expect(consulta(`select (select count(*) from public.households where created_by='${UID_NUEVO}')||'|'||(select count(*) from public.household_members where user_id='${UID_NUEVO}')||'|'||(select count(*) from public.profiles where user_id='${UID_NUEVO}')`)).toBe('1|1|1')
    expect(consulta(`select name from public.households where created_by='${UID_NUEVO}'`)).toBe('Casa E2E')
    expect(consulta(`select count(*) from public.user_consents where user_id='${UID_NUEVO}' and purpose='declaracion_mayor_18' and granted`)).toBe('1')
    expect(await page.locator('html').getAttribute('data-theme')).toBe('dark')
  })

  test('«Planificar este mes» abre el asistente de planificación al llegar al Dashboard', async ({ page }) => {
    await entrarComoNueva(page)
    await page.getByLabel(/Declaro que tengo/).check()
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByRole('button', { name: 'Planificar este mes' }).click()
    await expect(page.getByRole('dialog').first()).toBeVisible()
    await expect(page).toHaveURL(/127\.0\.0\.1:5173\/$/)
  })

  test('omitir el recorrido lo marca como omitido y no vuelve a aparecer', async ({ page }) => {
    await entrarComoNueva(page)
    await page.getByLabel(/Declaro que tengo/).check()
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByRole('button', { name: 'Lo haré después' }).click()
    await page.getByRole('button', { name: 'Omitir' }).click()
    await expect.poll(() => consulta(`select tour_status from public.profiles where user_id='${UID_NUEVO}'`)).toBe('skipped')
    await page.reload()
    await expect(page.getByRole('dialog', { name: 'Recorrido por el Dashboard' })).toHaveCount(0)
  })

  test('foto inválida (HTML disfrazado de PNG): se rechaza y no queda ningún archivo', async ({ page }) => {
    await entrarComoNueva(page)
    await page.getByLabel(/Declaro que tengo/).check()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByLabel('Foto de perfil').setInputFiles({ name: 'falso.png', mimeType: 'image/png', buffer: Buffer.from('<html><script>alert(1)</script></html>') })
    await expect(page.getByRole('alert')).toContainText('contenido no coincide')
    expect(consulta(`select count(*) from storage.objects where bucket_id='avatares' and name like '${UID_NUEVO}/%'`)).toBe('0')
    expect(consulta(`select avatar_path is null from public.profiles where user_id='${UID_NUEVO}'`)).toBe('t')
  })

  test('la sesión expirada durante el onboarding lleva a «sesión expirada» y al volver se retoma el paso', async ({ page }) => {
    await entrarComoNueva(page)
    await page.getByLabel(/Declaro que tengo/).check()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByLabel('Alias').fill('Ana')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByRole('heading', { name: 'Preferencias' })).toBeVisible()
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/auth-token/.test(k)) localStorage.removeItem(k) })
    await page.reload()
    await expect(page).toHaveURL(/\/acceso/)
    await page.getByLabel('Correo').fill(CORREO_NUEVO)
    await page.getByLabel('Contraseña', { exact: true }).fill(CLAVE_NUEVA)
    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    await expect(page.getByRole('heading', { name: 'Preferencias' })).toBeVisible()
  })

  for (const [w, h, etiqueta] of [[390, 844, 'iPhone'], [412, 915, 'Android'], [820, 1180, 'tablet'], [1440, 900, 'escritorio']] as const) {
    for (const tema of ['claro', 'oscuro'] as const) {
      test(`responsive y accesibilidad del onboarding: ${etiqueta} ${w}×${h}, tema ${tema}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h })
        await entrarComoNueva(page)
        const actual = await page.locator('html').getAttribute('data-theme')
        if ((tema === 'oscuro') !== (actual === 'dark')) await page.getByRole('switch', { name: /Cambiar a tema/ }).filter({ visible: true }).click()
        for (const paso of ['¡Te damos la bienvenida!', 'Tu perfil', 'Preferencias', 'Tu hogar', 'Planificación']) {
          await expect(page.getByRole('heading', { name: paso })).toBeVisible()
          expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
          const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
          expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`), `axe en «${paso}»`).toEqual([])
          const siguiente = page.getByRole('button', { name: /Continuar|Planificar este mes/ }).last()
          await siguiente.scrollIntoViewIfNeeded()
          await expect(siguiente).toBeInViewport()
          if (paso === '¡Te damos la bienvenida!') await page.getByLabel(/Declaro que tengo/).check()
          if (paso !== 'Planificación') await page.getByRole('button', { name: 'Continuar' }).click()
        }
      })
    }
  }
})
