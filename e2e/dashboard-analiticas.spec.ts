import AxeBuilder from '@axe-core/playwright'
import { type Page } from '@playwright/test'
import { E2E_UID, sqlLocal } from './db'
import { expect, test } from './fixtures'
import { email, iniciarSesion, password, vigilarConsola } from './helpers'

/** Tabla del día, proyección, Histórico y Análisis del Dashboard. Cada cifra se contrasta con SQL; nada de esto escribe en la base. */
const HID = `(select household_id from public.profiles where user_id = '${E2E_UID}')`
const [INI, FIN] = sqlLocal(`select to_char(date_trunc('month', current_date), 'YYYY-MM-DD') || '|' || to_char(date_trunc('month', current_date) + interval '1 month - 1 day', 'YYYY-MM-DD')`).split('|')
const sql = (campo: string, cond: string) => Number(sqlLocal(`select coalesce(${campo}, 0) from public.expenses e where household_id = ${HID} and status = 'active' ${cond}`))
const total = (cond: string) => sql('sum(amount)', cond)
const delMes = `and expense_date between '${INI}' and '${FIN}'`
/** Día del mes actual con más movimientos y un medio de pago con gasto. */
const diaCargado = () => sqlLocal(`select expense_date from public.expenses where household_id = ${HID} and status = 'active' and expense_date between '${INI}' and '${FIN}' group by 1 order by count(*) desc, 1 limit 1`)
const numero = (t: string) => Number(t.replace(/[^\d.-]/g, ''))
const totalTabla = async (page: Page, tabla: string) => numero(await page.locator(`[data-tabla="${tabla}"] [data-total]`).innerText())
const pestana = (page: Page, nombre: string) => page.getByRole('tab', { name: nombre }).click()
const seccion = (page: Page, nombre: string) => page.getByRole('region', { name: nombre, exact: true })
/** Elige un día en el selector de la tarjeta de gasto acumulado. */
async function elegirDia(page: Page, fecha: string) {
  await page.getByRole('combobox', { name: 'Elegir día' }).click()
  const [a, m, d] = fecha.split('-')
  await page.getByRole('option', { name: new RegExp(`^${d}/${m}/${a} `) }).click()
}
const sinDesborde = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const detalleDia = (page: Page) => page.getByRole('region', { name: /^Gastos del [a-záéíóúñ]+ \d/ })

/** Las analíticas solo leen: se registra cualquier petición que pudiera escribir (las funciones listadas son las consultas de lectura y la limpieza de archivos que la app ya ejecutaba). */
function vigilarEscrituras(page: Page) {
  const escrituras: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (!u.pathname.startsWith('/rest/v1/') || r.method() === 'GET' || r.method() === 'HEAD' || r.method() === 'OPTIONS') return
    if (!/\/rpc\/(dashboard_panel|dashboard_analisis|planning_summary|listar_limpieza)$/.test(u.pathname)) escrituras.push(`${r.method()} ${u.pathname}`)
  })
  return escrituras
}

test.describe('Dashboard: analíticas', () => {
  test.skip(!email || !password, 'Define E2E_USER_EMAIL y E2E_USER_PASSWORD en .env.local')

  test('Resumen: elegir un día muestra sus gastos, concilia y se limpia con el botón o Escape sin tocar otros filtros', async ({ page }) => {
    const errores = vigilarConsola(page)
    await iniciarSesion(page)
    const dia = diaCargado()
    await elegirDia(page, dia)
    await expect(detalleDia(page)).toBeVisible()
    await expect.poll(() => totalTabla(page, 'Gastos del día')).toBeCloseTo(total(`and expense_date = '${dia}'`), 2)
    await expect(detalleDia(page).locator('[data-fila]').first()).toBeVisible()
    await detalleDia(page).getByRole('button', { name: 'Limpiar día' }).click()
    await expect(detalleDia(page)).toHaveCount(0)
    await expect(page).not.toHaveURL(/dia=/)
    await page.getByLabel('Ámbitos').getByRole('button', { name: /^Hogar/ }).click()
    await elegirDia(page, dia)
    await expect(detalleDia(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(detalleDia(page)).toHaveCount(0)
    await expect(page).toHaveURL(/ambito=/)
    expect(errores).toEqual([])
  })

  const acumulado = (page: Page) => seccion(page, 'Gasto acumulado')
  const lineaLimite = (page: Page) => acumulado(page).locator('.linea-presupuesto line')
  /** Altura (px) del final de la línea de ritmo ideal, que termina exactamente en el presupuesto. */
  const finRitmoIdeal = (page: Page) => acumulado(page).locator('path.recharts-line-curve[stroke-dasharray="1 5"]').evaluate((p: SVGPathElement) => p.getPointAtLength(p.getTotalLength()).y)
  /** Cambia solo la respuesta que recibe el navegador: la base no se toca. */
  const simularPanel = (page: Page, cambio: Record<string, unknown>) => page.route('**/rest/v1/rpc/dashboard_panel', async (r) => {
    const respuesta = await r.fetch()
    await r.fulfill({ response: respuesta, json: { ...(await respuesta.json()), ...cambio } })
  })

  test('Gasto acumulado: una sola línea de presupuesto, en su importe, con tooltip y sin la tarjeta de proyección', async ({ page }) => {
    const errores = vigilarConsola(page), escrituras = vigilarEscrituras(page)
    await iniciarSesion(page)
    const asignado = (await page.getByText('Presupuesto asignado', { exact: true }).locator('xpath=ancestor::div[1]').innerText()).match(/S\/ [\d,]+\.\d{2}/)![0]
    await expect(page.getByRole('heading', { name: 'Proyección comparada' })).toHaveCount(0)
    await expect(page.getByText('Ritmo diario variable')).toHaveCount(0)
    await expect(lineaLimite(page)).toHaveCount(1)
    await expect(acumulado(page).locator('.etiqueta-presupuesto')).toHaveText(`Presupuesto: ${asignado}`)
    expect(Number(await lineaLimite(page).getAttribute('y1'))).toBeCloseTo(await finRitmoIdeal(page), 0)
    await acumulado(page).locator('.recharts-surface').first().hover({ position: { x: 90, y: 140 } })
    const globo = acumulado(page).locator('.recharts-tooltip-wrapper').first()
    for (const x of ['Acumulado', 'Presupuesto', asignado, 'Ritmo ideal']) await expect(globo).toContainText(x)
    await expect(globo).toContainText(/Presupuesto restante|Presupuesto superado/)
    // Con filtros la línea sigue siendo el total del período y se dice así.
    await page.getByLabel('Ámbitos').getByRole('button', { name: /^Hogar/ }).click()
    await expect(acumulado(page).locator('.etiqueta-presupuesto')).toHaveText(`Presupuesto total: ${asignado}`)
    await expect(acumulado(page).getByText('Ritmo ideal')).toHaveCount(0)
    await expect(lineaLimite(page)).toHaveCount(1)
    expect(escrituras).toEqual([])
    expect(errores).toEqual([])
  })

  test('Gasto acumulado con exceso: el límite sigue visible, el eje no recorta el gasto y se avisa con texto', async ({ page }) => {
    await simularPanel(page, { presupuesto: 100 })
    await iniciarSesion(page)
    await expect(acumulado(page).getByText(/^Presupuesto superado en S\//)).toBeVisible()
    await expect(acumulado(page).locator('.etiqueta-presupuesto')).toHaveText('Presupuesto: S/ 100.00')
    const lienzo = (await acumulado(page).locator('.recharts-surface').first().boundingBox())!
    const area = (await acumulado(page).locator('.recharts-area-curve').boundingBox())!
    expect(area.y).toBeGreaterThanOrEqual(lienzo.y)
    expect(area.y).toBeLessThan((await lineaLimite(page).boundingBox())!.y)
  })

  test('Gasto acumulado sin gastos ni presupuesto: el gráfico se mantiene y no inventa un límite', async ({ page }) => {
    await iniciarSesion(page)
    await page.goto('/?desde=2031-03-01&hasta=2031-03-31')
    await expect(acumulado(page).getByText('Sin presupuesto configurado')).toBeVisible()
    await expect(lineaLimite(page)).toHaveCount(0)
    await expect(acumulado(page).locator('.recharts-surface').first()).toBeVisible()
  })

  test('Gasto acumulado con presupuesto y sin gastos: línea del límite y gasto en cero', async ({ page }) => {
    await simularPanel(page, { presupuesto: 3680, serie: [] })
    await iniciarSesion(page)
    await expect(acumulado(page).locator('.etiqueta-presupuesto')).toHaveText('Presupuesto: S/ 3,680.00')
    await expect(lineaLimite(page)).toBeAttached()
    await expect(acumulado(page).getByText(/Presupuesto superado/)).toHaveCount(0)
  })

  test('ranking: permite ver hasta diez', async ({ page }) => {
    await iniciarSesion(page)
    const r = seccion(page, 'Ranking con tendencia')
    await r.getByRole('button', { name: 'Subcategoría' }).click()
    await expect(r.getByRole('list', { name: 'Ranking' }).getByRole('listitem')).toHaveCount(5)
    await r.getByRole('button', { name: 'Ver hasta 10' }).click()
    expect(await r.getByRole('list', { name: 'Ranking' }).getByRole('listitem').count()).toBeGreaterThan(5)
  })

  test('Histórico: evolución, presupuesto y ámbitos coinciden con la base y no escriben', async ({ page }) => {
    const errores = vigilarConsola(page), escrituras = vigilarEscrituras(page)
    await iniciarSesion(page)
    const consolidado = await page.getByText('Presupuesto asignado', { exact: true }).locator('xpath=ancestor::div[1]').innerText()
    await pestana(page, 'Histórico')
    await expect(page).toHaveURL(/vista=historico/)
    const mes = INI.slice(0, 7)
    // Los gráficos se dibujan de verdad (barras con altura), no solo sus ejes.
    await expect.poll(() => seccion(page, 'Evolución mensual').locator('.recharts-bar-rectangle path').evaluateAll((b) => b.filter((x) => x.getBoundingClientRect().height > 5).length)).toBeGreaterThan(0)
    const e = seccion(page, 'Evolución mensual')
    await e.locator(`[data-mes="${mes}"]`).click()
    await expect.poll(() => totalTabla(page, 'Gastos del mes')).toBeCloseTo(total(delMes), 2)
    await e.getByRole('button', { name: 'Líneas' }).click()
    await expect(e.locator('.recharts-line')).toHaveCount(1)

    const p = seccion(page, 'Presupuesto vs gasto real')
    await p.locator(`[data-mes="${mes}"]`).click()
    const asignado = numero(consolidado.match(/S\/ [\d,]+\.\d{2}/)![0])
    await expect(p.getByRole('region', { name: /^Presupuesto de / }).locator('dd').first()).toContainText(asignado.toLocaleString('en-US', { minimumFractionDigits: 2 }))

    const a = seccion(page, 'Evolución por ámbito')
    const hogar = sqlLocal(`select id from public.ambitos where household_id = ${HID} and name = 'Hogar'`)
    await a.getByRole('button', { name: /^Hogar, / }).last().click()
    await expect.poll(() => totalTabla(page, 'Gastos del ámbito')).toBeCloseTo(total(`${delMes} and ambito_id = '${hogar}'`), 2)
    for (const modo of ['Agrupadas', 'Líneas', 'Apiladas']) await a.getByRole('button', { name: modo, exact: true }).click()

    await e.getByRole('button', { name: 'Ver análisis del mes' }).click()
    await expect(page.getByRole('tab', { name: 'Resumen' })).toHaveAttribute('aria-selected', 'true')
    expect(escrituras).toEqual([])
    expect(errores).toEqual([])
  })

  test('Análisis: calendario, mapa, medios y fondos concilian y no escriben', async ({ page }) => {
    const errores = vigilarConsola(page), escrituras = vigilarEscrituras(page)
    await iniciarSesion(page)
    await pestana(page, 'Análisis')
    const dia = diaCargado()
    const c = seccion(page, 'Calendario de gastos')
    await c.locator(`[data-fecha="${dia}"]`).click()
    await expect.poll(() => totalTabla(page, 'Gastos del día')).toBeCloseTo(total(`and expense_date = '${dia}'`), 2)
    // El mismo día visto desde Resumen muestra los mismos movimientos
    const filas = await page.locator('[data-tabla="Gastos del día"] [data-fila]').evaluateAll((f) => f.map((x) => x.getAttribute('data-fila')))
    await pestana(page, 'Resumen')
    await expect.poll(() => page.locator('[data-tabla="Gastos del día"] [data-fila]').evaluateAll((f) => f.map((x) => x.getAttribute('data-fila')))).toEqual(filas)
    await pestana(page, 'Análisis')
    await detalleDia(page).getByRole('button', { name: 'Limpiar día' }).click()

    const m = seccion(page, 'Mapa de gastos')
    const ambito = sqlLocal(`select ambito_id from public.expenses where household_id = ${HID} and status = 'active' and expense_date between '${INI}' and '${FIN}' group by 1 order by sum(amount) desc limit 1`)
    await m.locator(`[data-bloque="${ambito}"]`).click()
    await m.locator('[data-bloque]').first().click()
    const bloque = m.locator('[data-bloque]').first()
    const sub = (await bloque.getAttribute('data-bloque'))!
    await bloque.click()
    await expect.poll(() => totalTabla(page, 'Gastos asociados')).toBeGreaterThan(0)
    if (sub) expect(await totalTabla(page, 'Gastos asociados')).toBeCloseTo(total(`${delMes} and subcategoria_id = '${sub}'`), 2)
    await m.getByRole('button', { name: 'Volver' }).click()
    await m.getByRole('button', { name: 'Todos los ámbitos' }).click()

    const medios = seccion(page, 'Medios de pago')
    const medio = sqlLocal(`select m.name from public.expenses e join public.medios_pago m on m.id = e.payment_method_id where e.household_id = ${HID} and e.status = 'active' and e.expense_date between '${INI}' and '${FIN}' group by 1 order by sum(e.amount) desc limit 1`)
    await medios.getByRole('button', { name: new RegExp(`^${medio}`) }).click()
    await expect.poll(() => totalTabla(page, 'Gastos del medio')).toBeCloseTo(total(`${delMes} and payment_method_id = (select id from public.medios_pago where household_id = ${HID} and name = '${medio}')`), 2)
    await medios.getByRole('button', { name: 'Dona' }).click()
    await expect(medios.locator('.recharts-sector').first()).toBeVisible()

    const fondos = seccion(page, 'Consumo por fondo')
    const tarjetas = fondos.getByRole('list', { name: 'Fondos' }).getByRole('button')
    const primero = tarjetas.first()
    const consumido = numero(await primero.locator('b').nth(1).innerText())
    await primero.click()
    await expect.poll(() => totalTabla(page, 'Gastos del fondo')).toBeCloseTo(consumido, 2)

    await c.getByRole('button', { name: 'Mes anterior' }).click()
    await expect(page).toHaveURL(/desde=/)
    expect(escrituras).toEqual([])
    expect(errores).toEqual([])
  })

  test('detalle de un movimiento, orden con selector propio y tooltips', async ({ page }) => {
    const errores = vigilarConsola(page)
    await iniciarSesion(page)
    const dia = diaCargado()
    await elegirDia(page, dia)
    const t = page.locator('[data-tabla="Gastos del día"]')
    await t.getByRole('combobox', { name: 'Ordenar movimientos' }).click()
    await page.getByRole('option', { name: 'Mayor importe' }).click()
    const fila = t.locator('li[data-fila] > button').first()
    await fila.click()
    await expect(fila).toHaveAttribute('aria-expanded', 'true')
    for (const campo of ['Descripción', 'Importe original', 'Estado', 'Fondo asociado']) await expect(t.locator('dt', { hasText: campo }).first()).toBeVisible()
    await detalleDia(page).getByRole('button', { name: 'Limpiar día' }).click()
    await pestana(page, 'Análisis')
    const celda = seccion(page, 'Calendario de gastos').locator(`[data-fecha="${dia}"]`)
    await celda.hover()
    for (const x of ['Total gastado', 'Mayor gasto', 'Ámbito predominante']) await expect(page.getByRole('tooltip')).toContainText(x)
    const bloque = seccion(page, 'Mapa de gastos').locator('[data-bloque]').first()
    // El tooltip se cierra si el mapa se desplaza justo al montarse: se repite el gesto, como haría una persona.
    await expect(async () => {
      await page.mouse.move(0, 0)
      await bloque.hover()
      await expect(page.getByRole('tooltip')).toContainText('Del total filtrado', { timeout: 2000 })
    }).toPass({ timeout: 15_000 })
    await pestana(page, 'Histórico')
    const e = seccion(page, 'Evolución mensual')
    await e.locator('.recharts-bar-rectangle').last().hover()
    await expect(e.locator('.recharts-tooltip-wrapper')).toContainText('Promedio por movimiento')
    expect(errores).toEqual([])
  })

  test('período sin gastos: Histórico y Análisis siguen visibles con estados vacíos', async ({ page }) => {
    const errores = vigilarConsola(page)
    await iniciarSesion(page)
    await page.goto('/?vista=analisis&desde=2031-03-01&hasta=2031-03-31')
    await expect(seccion(page, 'Calendario de gastos')).toBeVisible()
    await expect(seccion(page, 'Mapa de gastos')).toContainText('Sin gastos para mostrar')
    await expect(seccion(page, 'Consumo por fondo')).toContainText('Sin fondos en este período')
    await pestana(page, 'Histórico')
    await expect(page.getByText('Todavía no hay historial')).toBeVisible()
    // Los gráficos siguen visibles, en cero.
    for (const n of ['Evolución mensual', 'Presupuesto vs gasto real', 'Evolución por ámbito']) await expect(seccion(page, n).locator('.recharts-surface').first().getByText('S/0', { exact: true })).toBeVisible()
    await expect(seccion(page, 'Presupuesto vs gasto real')).toContainText('Sin presupuesto configurado')
    expect(errores).toEqual([])
  })

  test('error de carga en el análisis: se avisa y se puede reintentar', async ({ page }) => {
    await iniciarSesion(page)
    let fallar = true
    await page.route('**/rest/v1/expenses*', (r) => (fallar ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }) : r.continue()))
    await pestana(page, 'Análisis')
    await expect(page.getByRole('alert').filter({ hasText: 'No se pudo cargar el análisis.' })).toBeVisible({ timeout: 30_000 })
    fallar = false
    await page.getByRole('button', { name: 'Reintentar' }).click()
    await expect(seccion(page, 'Calendario de gastos')).toBeVisible()
  })

  for (const [ancho, alto] of [[390, 844], [412, 915], [768, 1024], [820, 1180], [1280, 800], [1440, 900], [1920, 1080]] as const) {
    test(`sin desplazamiento horizontal a ${ancho}×${alto}`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: alto })
      await iniciarSesion(page)
      await elegirDia(page, diaCargado())
      await expect(detalleDia(page).locator('[data-fila]').first()).toBeVisible()
      expect(await sinDesborde(page), 'resumen').toBeLessThanOrEqual(0)
      await pestana(page, 'Análisis')
      await expect(seccion(page, 'Consumo por fondo')).toBeVisible()
      await seccion(page, 'Consumo por fondo').getByRole('list', { name: 'Fondos' }).getByRole('button').first().click()
      expect(await sinDesborde(page), 'análisis').toBeLessThanOrEqual(0)
      await pestana(page, 'Histórico')
      await seccion(page, 'Evolución mensual').locator(`[data-mes="${INI.slice(0, 7)}"]`).click()
      await seccion(page, 'Evolución por ámbito').getByRole('button', { name: /^Hogar, / }).last().click()
      expect(await sinDesborde(page), 'histórico').toBeLessThanOrEqual(0)
    })
  }

  for (const ancho of [360, 390, 412]) {
    test(`el tooltip del gasto acumulado no se sale de la pantalla a ${ancho} px`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 844 })
      await iniciarSesion(page)
      await expect(lineaLimite(page)).toHaveCount(1)
      const lienzo = acumulado(page).locator('.recharts-surface').first()
      const w = (await lienzo.boundingBox())!.width
      for (const parte of [0.3, 0.5, 0.7, 0.95]) {
        await lienzo.hover({ position: { x: w * parte, y: 130 } })
        await expect(acumulado(page).locator('.recharts-tooltip-wrapper').first()).toContainText('Presupuesto')
        await expect.poll(() => sinDesborde(page)).toBeLessThanOrEqual(0)
      }
    })
  }

  for (const tema of ['light', 'dark'] as const) {
    test(`accesibilidad (${tema}) de las tres vistas`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
      await iniciarSesion(page)
      await page.evaluate((t) => { document.documentElement.dataset.theme = t }, tema)
      const auditar = async (vista: string) => {
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).include('main').analyze()
        expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), vista).toEqual([])
      }
      await elegirDia(page, diaCargado())
      await expect(detalleDia(page).locator('[data-fila]').first()).toBeVisible()
      await auditar('resumen')
      await pestana(page, 'Análisis')
      await expect(seccion(page, 'Consumo por fondo')).toBeVisible()
      await auditar('análisis')
      await pestana(page, 'Histórico')
      await expect(seccion(page, 'Evolución por ámbito')).toBeVisible()
      await auditar('histórico')
    })
  }

  test('en los campos de monto, soles va antes que dólares', async ({ page }) => {
    await iniciarSesion(page)
    await page.getByRole('region', { name: 'Gasto acumulado' }).waitFor()
    await page.getByRole('button', { name: 'Registrar gasto' }).first().click()
    const opciones = page.getByRole('dialog').getByRole('radiogroup', { name: 'Moneda del importe' }).getByRole('radio')
    await expect(opciones).toHaveText(['S/ PEN', 'US$ USD'])
    await expect(opciones.first()).toHaveAttribute('aria-checked', 'true')
    await page.goto('/fondos')
    await page.getByRole('button', { name: 'Nuevo fondo' }).click()
    await expect(page.getByRole('dialog').getByRole('radiogroup', { name: 'Moneda del presupuesto' }).getByRole('radio')).toHaveText(['S/ PEN', 'US$ USD'])
  })
})
