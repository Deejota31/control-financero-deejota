import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { leerZip } from '../src/lib/zip'

// Recorrido real contra staging: sin fixtures SQL ni intercepciones. Las comprobaciones de estado usan la API con la sesión del propio navegador.
const API = process.env.VITE_SUPABASE_URL!
const CLAVE = process.env.VITE_SUPABASE_ANON_KEY!
const A = { correo: process.env.E2ES_A_EMAIL!, clave: process.env.E2ES_PASSWORD! }
const B = { correo: process.env.E2ES_B_EMAIL!, clave: process.env.E2ES_PASSWORD! }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')

test.describe.configure({ mode: 'serial' })

let page: Page
const errores: string[] = []
let rutaComprobante = ''

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (e) => errores.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errores.push(m.text()) })
})
test.afterAll(async () => { await page.close() })

const token = (p: Page) => p.evaluate(() => {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!
    if (/^sb-.*-auth-token$/.test(k)) return JSON.parse(localStorage.getItem(k)!).access_token as string
  }
  throw new Error('sin sesión')
})
async function api<T = unknown>(p: Page, ruta: string, init: { metodo?: string; cuerpo?: unknown } = {}): Promise<{ estado: number; json: T }> {
  const r = await p.request.fetch(`${API}${ruta}`, { method: init.metodo ?? 'GET', headers: { apikey: CLAVE, Authorization: `Bearer ${await token(p)}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, data: init.cuerpo === undefined ? undefined : JSON.stringify(init.cuerpo) })
  return { estado: r.status(), json: (await r.json().catch(() => null)) as T }
}
async function entrar(p: Page, u: { correo: string; clave: string }) {
  await p.goto('/acceso')
  await p.getByLabel('Correo').fill(u.correo)
  await p.getByLabel('Contraseña', { exact: true }).fill(u.clave)
  await p.getByRole('button', { name: 'Iniciar sesión' }).click()
}

test('una cuenta nueva completa el onboarding con foto y recorrido', async () => {
  await entrar(page, A)
  await expect(page).toHaveURL(/\/bienvenida$/)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('alert')).toContainText('18 años o más')
  await page.getByLabel(/Declaro que tengo/).check()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('heading', { name: 'Tu perfil' })).toBeVisible()
  await page.getByLabel('Alias').fill('Persona SINT')
  await page.getByLabel('Foto de perfil').setInputFiles({ name: 'yo.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByRole('button', { name: 'Cambiar foto' })).toBeVisible()
  await expect.poll(() => page.getByRole('main').locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('heading', { name: 'Preferencias' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Preferencias' })).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Nombre del hogar').fill('Hogar SINT')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'Lo haré después' }).click()
  await expect(page.getByRole('dialog', { name: 'Recorrido por el Dashboard' })).toBeVisible()
  await page.getByRole('button', { name: 'Omitir' }).click()
  const perfil = await api<{ onboarding_status: string; avatar_path: string | null }[]>(page, '/rest/v1/profiles?select=onboarding_status,avatar_path')
  expect(perfil.json).toHaveLength(1)
  expect(perfil.json[0].onboarding_status).toBe('completed')
  expect(perfil.json[0].avatar_path).toBeTruthy()
})

test('catálogo propio y fondos en soles y en dólares', async () => {
  const hogar = (await api<{ household_id: string }[]>(page, '/rest/v1/profiles?select=household_id')).json[0].household_id
  const ambito = await api<{ id: string }[]>(page, '/rest/v1/ambitos', { metodo: 'POST', cuerpo: { household_id: hogar, name: 'Personal' } })
  expect(ambito.estado).toBe(201)
  expect((await api(page, '/rest/v1/categorias', { metodo: 'POST', cuerpo: { household_id: hogar, ambito_id: ambito.json[0].id, name: 'Ocio' } })).estado).toBe(201)
  expect((await api(page, '/rest/v1/medios_pago', { metodo: 'POST', cuerpo: { household_id: hogar, name: 'Yape' } })).estado).toBe(201)

  await page.goto('/fondos')
  for (const [nombre, moneda, importe] of [['Fondo soles SINT', 'S/ PEN', '800'], ['Fondo dolares SINT', 'US$ USD', '50']] as const) {
    await page.getByRole('button', { name: 'Nuevo fondo' }).first().click()
    const d = page.getByRole('dialog')
    await d.getByLabel('Nombre').fill(nombre)
    await d.getByRole('radiogroup', { name: 'Regla para Personal' }).getByRole('radio', { name: 'Incluir' }).click()
    await d.getByRole('radio', { name: moneda }).click()
    await d.getByLabel('Importe de este mes').fill(importe)
    await d.getByRole('button', { name: 'Guardar fondo' }).click()
    const confirmacion = page.getByRole('alertdialog')
    await expect.poll(async () => ((await confirmacion.isVisible()) ? 'confirmar' : (await page.getByRole('dialog').count()) === 0 ? 'cerrado' : 'pendiente')).not.toBe('pendiente')
    if (await confirmacion.isVisible()) await confirmacion.getByRole('button', { name: 'Aplicar cambios' }).click()
    await expect(page.getByRole('heading', { name: nombre, exact: true })).toBeVisible()
  }
  const fondos = await api<{ name: string; currency: string }[]>(page, '/rest/v1/funds?select=name,currency&order=name')
  expect(fondos.json).toEqual([{ name: 'Fondo dolares SINT', currency: 'USD' }, { name: 'Fondo soles SINT', currency: 'PEN' }])
  await expect(page.getByLabel('Resumen del período')).toContainText(/S\/ [\d,.]+ \+ US\$ 50\.00/)
})

async function nuevoGasto(descripcion: string, importe: string) {
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Nuevo gasto' }).first().click()
  const d = page.getByRole('dialog', { name: 'Nuevo gasto' })
  await d.getByLabel('Importe', { exact: true }).fill(importe)
  for (const [grupo, opcion] of [['Ámbito', 'Personal'], ['Categoría', 'Ocio'], ['Medio de pago', 'Yape']] as const) {
    await d.getByRole('radiogroup', { name: grupo, exact: true }).getByRole('radio', { name: opcion, exact: true }).click()
  }
  await d.getByLabel('Descripción', { exact: true }).fill(descripcion)
  return d
}

test('gasto en soles con comprobante: se valida en el servidor, se guarda y se puede abrir', async () => {
  const d = await nuevoGasto('SINT compra con comprobante', '12.50')
  await d.getByText('Detalles adicionales').click()
  await d.getByLabel('Comprobante').setInputFiles({ name: 'recibo.pdf', mimeType: 'application/pdf', buffer: PDF })
  await d.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(d).toHaveCount(0)
  const g = await api<{ receipt_path: string; amount: number }[]>(page, '/rest/v1/expenses?select=receipt_path,amount&description=eq.SINT%20compra%20con%20comprobante')
  expect(g.json).toHaveLength(1)
  expect(Number(g.json[0].amount)).toBe(12.5)
  rutaComprobante = g.json[0].receipt_path
  const firma = await api<{ signedURL: string }>(page, `/storage/v1/object/sign/comprobantes/${rutaComprobante}`, { metodo: 'POST', cuerpo: { expiresIn: 60 } })
  expect(firma.estado).toBe(200)
  expect((await page.request.get(`${API}/storage/v1${firma.json.signedURL}`)).status()).toBe(200)
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Ver detalle de SINT compra con comprobante' }).click()
  // La aplicación pide un enlace firmado nuevo y lo abre en otra pestaña.
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/storage/v1/object/sign/comprobantes/') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Ver comprobante' }).click(),
  ])
  expect(respuesta.status()).toBe(200)
  await page.keyboard.press('Escape')
  for (const otra of page.context().pages()) if (otra !== page) await otra.close()
})

test('un comprobante falso se rechaza en el navegador y también en el servidor', async () => {
  const falso = Buffer.from('<html><script>alert(1)</script></html>')
  const d = await nuevoGasto('SINT comprobante falso', '9')
  await d.getByText('Detalles adicionales').click()
  await d.getByLabel('Comprobante').setInputFiles({ name: 'falso.pdf', mimeType: 'application/pdf', buffer: falso })
  await expect(d.getByRole('alert')).toContainText('contenido no coincide')
  await page.goto('/gastos')
  // Saltándose el navegador: subir directo a Storage y pedir la validación. El servidor lo rechaza, lo elimina y no se puede adjuntar.
  const hogar = (await api<{ household_id: string }[]>(page, '/rest/v1/profiles?select=household_id')).json[0].household_id
  const ruta = `${hogar}/${crypto.randomUUID()}/directo.pdf`
  const subida = await page.request.post(`${API}/storage/v1/object/comprobantes/${ruta}`, { headers: { apikey: CLAVE, Authorization: `Bearer ${await token(page)}`, 'Content-Type': 'application/pdf' }, data: falso })
  expect(subida.status()).toBe(200)
  const veredicto = await api(page, '/functions/v1/validate-upload', { metodo: 'POST', cuerpo: { bucket: 'comprobantes', path: ruta } })
  expect(veredicto.estado).toBe(422)
  const gasto = (await api<{ id: string }[]>(page, '/rest/v1/expenses?select=id&description=eq.SINT%20compra%20con%20comprobante')).json[0]
  const adjuntar = await api(page, `/rest/v1/expenses?id=eq.${gasto.id}`, { metodo: 'PATCH', cuerpo: { receipt_path: ruta } })
  expect(adjuntar.estado).toBeGreaterThanOrEqual(400)
  expect((await api(page, `/storage/v1/object/sign/comprobantes/${ruta}`, { metodo: 'POST', cuerpo: { expiresIn: 60 } })).estado).toBeGreaterThanOrEqual(400)
})

test('gasto en dólares con la cotización oficial real del BCRP', async () => {
  const d = await nuevoGasto('SINT suscripcion en dolares', '10')
  await d.getByRole('radiogroup', { name: 'Moneda del importe' }).getByRole('radio', { name: 'US$ USD' }).click()
  await expect(d.getByRole('status').filter({ hasText: /1 USD = S\// })).toBeVisible({ timeout: 70_000 })
  await d.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(d).toHaveCount(0)
  const g = await api<{ original_currency: string; original_amount: number; exchange_rate: number; amount: number }[]>(page, '/rest/v1/expenses?select=original_currency,original_amount,exchange_rate,amount&description=eq.SINT%20suscripcion%20en%20dolares')
  expect(g.json[0].original_currency).toBe('USD')
  expect(Number(g.json[0].original_amount)).toBe(10)
  expect(Number(g.json[0].exchange_rate)).toBeGreaterThan(2)
  expect(Number(g.json[0].amount)).toBeCloseTo(10 * Number(g.json[0].exchange_rate), 1)
})

test('dashboard, exportación y vista móvil sin desbordamiento horizontal', async () => {
  await page.goto('/')
  await expect(page.getByRole('main')).toContainText('S/')
  await page.goto('/configuracion?seccion=exportar')
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()])
  expect(descarga.suggestedFilename()).toMatch(/\.csv$/)
  for (const [ancho, alto] of [[390, 844], [412, 915], [820, 1180]]) {
    await page.setViewportSize({ width: ancho, height: alto })
    for (const ruta of ['/', '/gastos', '/fondos', '/catalogo', '/configuracion']) {
      await page.goto(ruta)
      await expect(page.getByRole('main')).toBeVisible()
      await page.waitForLoadState('networkidle')
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(sobra, `${ruta} a ${ancho}px`).toBeLessThanOrEqual(0)
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
})

test('otra cuenta no ve ni puede abrir nada de la primera', async ({ browser }) => {
  const otra = await browser.newPage()
  await entrar(otra, B)
  await expect(otra).toHaveURL(/\/bienvenida$/)
  for (const tabla of ['expenses', 'funds', 'ambitos', 'medios_pago']) expect((await api<unknown[]>(otra, `/rest/v1/${tabla}?select=id`)).json, tabla).toHaveLength(0)
  const firma = await api(otra, `/storage/v1/object/sign/comprobantes/${rutaComprobante}`, { metodo: 'POST', cuerpo: { expiresIn: 60 } })
  expect(firma.estado).toBeGreaterThanOrEqual(400)
  await otra.close()
})

test('Gate 3: exportación completa con el comprobante y solicitud de datos', async () => {
  await page.goto('/configuracion?seccion=exportar')
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByRole('button', { name: 'Descargar todos mis datos' }).click()])
  const zip = leerZip(new Uint8Array(readFileSync(await descarga.path())))
  const datos = JSON.parse(new TextDecoder().decode(zip.get('datos.json')))
  expect(datos.cuenta.correo).toBe(A.correo)
  expect(datos.tablas.expenses.length).toBe((await api<unknown[]>(page, '/rest/v1/expenses?select=id')).json.length)
  expect(Buffer.from(zip.get(`archivos/comprobantes/${rutaComprobante}`)!)).toEqual(PDF)
  await page.goto('/configuracion?seccion=privacidad')
  await page.getByLabel('Qué necesitas').fill('SINT quiero saber qué datos guardan')
  await page.getByRole('button', { name: 'Enviar solicitud' }).click()
  await expect(page.getByRole('list', { name: 'Tus solicitudes' })).toContainText('Recibida')
})

test('sin errores de consola en todo el recorrido', async () => {
  expect(errores).toEqual([])
})

test('Gate 3: la persona elimina su cuenta y deja de tener acceso', async () => {
  await page.goto('/configuracion?seccion=privacidad')
  await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click()
  const d = page.getByRole('dialog', { name: 'Eliminar mi cuenta' })
  await d.getByLabel('Tu contraseña actual').fill(A.clave)
  await d.getByLabel('Escribe ELIMINAR para confirmar').fill('ELIMINAR')
  const anterior = await token(page)
  await d.getByRole('button', { name: 'Eliminar definitivamente' }).click()
  await expect(page).toHaveURL(/\/acceso/, { timeout: 60_000 })
  await expect(page.getByText('Tu cuenta y tus datos se eliminaron.')).toBeVisible()
  const auth = { apikey: CLAVE, Authorization: `Bearer ${anterior}` }
  expect(await (await page.request.get(`${API}/rest/v1/expenses?select=id`, { headers: auth })).json()).toEqual([])
  expect((await page.request.post(`${API}/storage/v1/object/sign/comprobantes/${rutaComprobante}`, { headers: auth, data: { expiresIn: 60 } })).status()).toBeGreaterThanOrEqual(400)
  await entrar(page, A)
  await expect(page.getByRole('alert')).toContainText('Correo o contraseña incorrectos.')
})
