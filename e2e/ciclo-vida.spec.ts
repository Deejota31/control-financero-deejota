import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { type Page } from '@playwright/test'
import { leerZip } from '../src/lib/zip'
import { tokenDe } from './api'
import { E2E_UID, sqlLocal } from './db'
import { expect, test } from './fixtures'
import { email, iniciarSesion, password, vigilarConsola } from './helpers'

/** Gate 3: exportación completa, solicitudes sobre datos y eliminación de cuenta (esta última solo con una cuenta desechable creada aquí). */
const API = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const BAJA = { uid: '33333333-3333-3333-3333-333333333333', correo: 'baja-e2e@gastodeejota.local', clave: 'Baja-E2E-clave-2026' }
const HID = (uid: string) => sqlLocal(`select household_id from public.profiles where user_id = '${uid}'`)
const habilitar = (v: boolean) => sqlLocal(`update public.ajustes_privacidad set eliminacion_habilitada = ${v}`)
/** Huella de los datos de todas las cuentas que NO son la desechable: la eliminación no puede cambiarla. */
const huellaAjena = () => sqlLocal(`select count(*) || ':' || coalesce(md5(string_agg(to_jsonb(e)::text, '|' order by e.id)), '-') from public.expenses e where e.household_id is distinct from (select household_id from public.profiles where user_id = '${BAJA.uid}')`)
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n% comprobante exportado\n')

async function adjuntarComprobante(page: Page, uid: string) {
  const token = await tokenDe(page), h = HID(uid), ruta = `${h}/${crypto.randomUUID()}/${Date.now()}.pdf`
  const auth = { apikey: ANON, Authorization: `Bearer ${token}` }
  expect((await page.request.post(`${API}/storage/v1/object/comprobantes/${ruta}`, { headers: { ...auth, 'Content-Type': 'application/pdf' }, data: pdf })).status()).toBe(200)
  expect((await page.request.post(`${API}/functions/v1/validate-upload`, { headers: auth, data: { bucket: 'comprobantes', path: ruta } })).status()).toBe(200)
  sqlLocal(`update public.expenses set receipt_path = '${ruta}' where id = (select id from public.expenses where household_id = '${h}' and status = 'active' order by expense_date, id limit 1)`)
  return ruta
}

async function entrarComo(page: Page, correo: string, clave: string) {
  await page.goto('/acceso')
  await page.getByLabel('Correo').fill(correo)
  await page.getByLabel('Contraseña', { exact: true }).fill(clave)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
}

test.describe('Gate 3 · datos personales', () => {
  test.skip(!email || !password, 'Define E2E_USER_EMAIL y E2E_USER_PASSWORD en .env.local')

  test.afterEach(() => {
    habilitar(false)
    sqlLocal(`select public.dev_drop_user('${BAJA.uid}')`)
    sqlLocal(`delete from public.account_deletions where subject_hash = encode(sha256(convert_to('${BAJA.uid}', 'UTF8')), 'hex')`)
  })

  test('la exportación completa trae todos los registros propios, los archivos y nada ajeno', async ({ page }) => {
    sqlLocal(`select public.dev_seed_user('${BAJA.uid}', '${BAJA.correo}', '${BAJA.clave}', 'Hogar ajeno')`)
    const errores = vigilarConsola(page)
    await iniciarSesion(page)
    const ruta = await adjuntarComprobante(page, E2E_UID)
    await page.goto('/configuracion?seccion=exportar')
    const [descarga] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar todos mis datos' }).click()])
    expect(descarga.suggestedFilename()).toMatch(/^control-financiero-mis-datos-\d{4}-\d{2}-\d{2}\.zip$/)
    const zip = leerZip(new Uint8Array(readFileSync(await descarga.path())))
    const texto = new TextDecoder().decode(zip.get('datos.json'))
    const datos = JSON.parse(texto)
    const indice = JSON.parse(new TextDecoder().decode(zip.get('indice.json')))
    const h = HID(E2E_UID)
    expect(datos.cuenta.correo).toBe(email)
    for (const [tabla, filtro] of [['expenses', `household_id = '${h}'`], ['audit_logs', `household_id = '${h}'`], ['funds', `household_id = '${h}'`], ['categorias', `household_id = '${h}'`], ['user_consents', `user_id = '${E2E_UID}'`]] as const) {
      expect(datos.tablas[tabla].length, tabla).toBe(Number(sqlLocal(`select count(*) from public.${tabla} where ${filtro}`)))
    }
    expect(Buffer.from(zip.get(`archivos/comprobantes/${ruta}`)!)).toEqual(pdf)
    expect(indice.archivos_no_incluidos).toEqual([])
    for (const ajeno of [HID(BAJA.uid), BAJA.uid, BAJA.correo]) expect(texto).not.toContain(ajeno)
    expect(texto).not.toMatch(/encrypted_password|refresh_token|access_token/)
    await expect.poll(() => sqlLocal(`select count(*) from public.security_events where user_id = '${E2E_UID}' and event = 'exportacion_completa'`)).toBe('1')
    expect(errores).toEqual([])
  })

  test('solicitudes: crear, no duplicar, retirar y ver la respuesta; la eliminación aparece como no disponible', async ({ page }) => {
    const errores = vigilarConsola(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await iniciarSesion(page)
    await page.goto('/configuracion?seccion=privacidad')
    await expect(page.getByText('Todavía no se puede hacer desde la aplicación.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Eliminar mi cuenta' })).toHaveCount(0)
    const campo = page.getByLabel('Qué necesitas'), enviar = page.getByRole('button', { name: 'Enviar solicitud' })
    await expect(enviar).toBeDisabled()
    await campo.fill('Quiero saber qué datos guardan.')
    await enviar.click()
    const lista = page.getByRole('list', { name: 'Tus solicitudes' })
    await expect(lista).toContainText('Recibida')
    await campo.fill('Otra igual')
    await enviar.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Ya tienes una solicitud abierta de ese tipo.' })).toBeVisible()
    sqlLocal(`select public.atender_solicitud_datos((select id from public.data_requests where user_id = '${E2E_UID}'), 'atendida', 'Puedes descargarlos en Exportar datos.')`)
    await page.reload()
    await expect(lista).toContainText('Atendida')
    await expect(lista).toContainText('Puedes descargarlos en Exportar datos.')
    await campo.fill('Segunda solicitud')
    await enviar.click()
    await page.getByRole('button', { name: 'Retirar solicitud' }).click()
    await expect(lista).toContainText('Retirada')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const axe = await new AxeBuilder({ page }).include('#contenido').analyze()
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
    expect(errores).toEqual([])
  })

  test('eliminación: el servidor la niega si está deshabilitada o sin confirmación; habilitada, borra todo lo propio y nada ajeno', async ({ page }) => {
    sqlLocal(`select public.dev_seed_user('${BAJA.uid}', '${BAJA.correo}', '${BAJA.clave}', 'Cuenta a eliminar')`)
    await entrarComo(page, BAJA.correo, BAJA.clave)
    await expect(page.getByRole('link', { name: /^(Dashboard|Inicio)$/ }).first()).toBeVisible()
    await adjuntarComprobante(page, BAJA.uid)
    const hogar = HID(BAJA.uid), token = await tokenDe(page)
    const auth = { apikey: ANON, Authorization: `Bearer ${token}` }
    const llamar = (data: unknown) => page.request.post(`${API}/functions/v1/delete-account`, { headers: auth, data })
    const antes = huellaAjena()

    const deshabilitada = await llamar({ confirmacion: 'ELIMINAR' })
    expect([deshabilitada.status(), (await deshabilitada.json()).motivo]).toEqual([403, 'no_habilitada'])
    habilitar(true)
    expect((await llamar({ confirmacion: 'si' })).status()).toBe(400)
    expect((await page.request.post(`${API}/functions/v1/delete-account`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` }, data: { confirmacion: 'ELIMINAR' } })).status()).toBeGreaterThanOrEqual(401)
    expect(sqlLocal(`select count(*) from auth.users where id = '${BAJA.uid}'`)).toBe('1')

    await page.goto('/configuracion?seccion=privacidad')
    await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click()
    const d = page.getByRole('dialog', { name: 'Eliminar mi cuenta' })
    const boton = d.getByRole('button', { name: 'Eliminar definitivamente' })
    await d.getByLabel('Tu contraseña actual').fill('incorrecta-123A')
    await d.getByLabel('Escribe ELIMINAR para confirmar').fill('eliminar')
    await expect(boton).toBeDisabled()
    await d.getByLabel('Escribe ELIMINAR para confirmar').fill('ELIMINAR')
    await boton.click()
    await expect(d.getByRole('alert')).toContainText('La contraseña no es correcta.')
    await d.getByLabel('Tu contraseña actual').fill(BAJA.clave)
    await boton.click()
    await expect(page).toHaveURL(/\/acceso/)
    await expect(page.getByText('Tu cuenta y tus datos se eliminaron.')).toBeVisible()

    expect(sqlLocal(`select (select count(*) from auth.users where id = '${BAJA.uid}') + (select count(*) from public.households where id = '${hogar}') + (select count(*) from public.expenses where household_id = '${hogar}') + (select count(*) from public.audit_logs where household_id = '${hogar}') + (select count(*) from storage.objects where name like '${hogar}/%') + (select count(*) from public.path_reservations where path like '${hogar}/%')`)).toBe('0')
    expect(sqlLocal(`select status || '|' || (user_id is null) || '|' || cardinality(household_ids) from public.account_deletions where subject_hash = encode(sha256(convert_to('${BAJA.uid}', 'UTF8')), 'hex')`)).toBe('completada|true|0')
    expect(huellaAjena()).toBe(antes)
    // El token anterior (aún no vencido) ya no sirve para nada: ni leer, ni subir, ni repetir.
    expect(await (await page.request.get(`${API}/rest/v1/expenses?select=id`, { headers: auth })).json()).toEqual([])
    expect((await page.request.post(`${API}/storage/v1/object/avatares/${BAJA.uid}/avatar-1.webp`, { headers: { ...auth, 'Content-Type': 'image/webp' }, data: Buffer.from('RIFF0000WEBP') })).status()).toBeGreaterThanOrEqual(400)
    expect((await llamar({ confirmacion: 'ELIMINAR' })).status()).toBe(401)
    await entrarComo(page, BAJA.correo, BAJA.clave)
    await expect(page.getByRole('alert')).toContainText('Correo o contraseña incorrectos.')
  })
})
