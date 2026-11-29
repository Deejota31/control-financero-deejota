import { type Page } from '@playwright/test'
import { E2E_UID, sqlLocal } from './db'
import { expect, test } from './fixtures'
import { email, iniciarSesion, password, vigilarConsola } from './helpers'

/** Dashboard siempre visible, tarjetas uniformes, un único color de cifras y estados de carga/error. Solo usa el usuario E2E, que se reinicia. */
const HID = `(select household_id from public.profiles where user_id = '${E2E_UID}')`
const indicadores = (page: Page) => page.getByRole('region', { name: 'Indicadores', exact: true })
const tarjeta = (page: Page, etiqueta: string) => indicadores(page).locator('> div').filter({ has: page.getByText(etiqueta, { exact: true }) })
const valor = (page: Page, etiqueta: string) => tarjeta(page, etiqueta).locator('> span').nth(1)
const sinDesborde = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const presupuesto = (page: Page) => page.getByRole('region', { name: 'Presupuesto consolidado' })
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const mes = (delta: number) => { const h = new Date(); return { desde: iso(new Date(h.getFullYear(), h.getMonth() + delta, 1)), hasta: iso(new Date(h.getFullYear(), h.getMonth() + delta + 1, 0)) } }
const ir = (page: Page, m: { desde: string; hasta: string }) => page.goto(`/?desde=${m.desde}&hasta=${m.hasta}`)

async function panelCompleto(page: Page) {
  await expect(indicadores(page).locator('> div')).toHaveCount(4)
  await expect(presupuesto(page)).toBeVisible()
  for (const n of ['Gasto acumulado', 'Distribución por ámbito', 'Ranking con tendencia']) await expect(page.getByRole('region', { name: n })).toBeVisible()
  await expect(page.locator('.recharts-surface').first()).toBeVisible()
}

test.describe('Dashboard sin registros y estados de carga', () => {
  test.skip(!email || !password, 'Define E2E_USER_EMAIL y E2E_USER_PASSWORD en .env.local')

  test('período futuro sin gastos ni presupuesto: todo visible en cero, sin porcentajes inventados', async ({ page }) => {
    const errores = vigilarConsola(page)
    await iniciarSesion(page)
    await ir(page, mes(14))
    await panelCompleto(page)
    await expect(valor(page, 'Gasto del período')).toHaveText('S/ 0.00')
    await expect(valor(page, 'Movimientos')).toHaveText('0')
    await expect(tarjeta(page, 'Movimientos')).toContainText('0 días con gasto')
    await expect(valor(page, 'Variación vs período anterior')).toHaveText('Sin datos comparables')
    await expect(valor(page, 'Mayor gasto')).toHaveText('S/ 0.00')
    await expect(tarjeta(page, 'Mayor gasto')).toContainText('Sin movimientos registrados')
    await expect(presupuesto(page)).toContainText('Sin presupuesto')
    await expect(presupuesto(page)).toContainText('No hay presupuesto asignado a fondos activos en este período.')
    await expect(presupuesto(page).getByRole('progressbar')).toHaveCount(0)
    await expect(presupuesto(page).getByRole('listitem').filter({ hasText: 'Consumo del presupuesto' })).toContainText('—')
    await expect(page.getByText('Todavía no hay movimientos en este período. Registra tu primer gasto para comenzar.')).toBeVisible()
    await expect(page.getByRole('img', { name: /Sin gasto que distribuir/ })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Ranking con tendencia' })).toContainText('Todavía no hay movimientos en este período.')
    for (const marca of ['S/0', 'S/100']) await expect(page.getByRole('region', { name: 'Gasto acumulado' }).locator('.recharts-surface').first().getByText(marca, { exact: true })).toBeVisible()
    await page.getByRole('region', { name: 'Gasto acumulado' }).getByRole('button', { name: 'Registrar gasto' }).click()
    await expect(page.getByRole('dialog', { name: 'Nuevo gasto' })).toBeVisible()
    expect(errores).toEqual([])
  })

  test('sin gastos pero con presupuesto: disponible igual a lo asignado y consumo 0 %', async ({ page }) => {
    await iniciarSesion(page)
    const m = mes(15)
    sqlLocal(`do $x$ declare p uuid; f uuid; begin
      p := public.ensure_period(${HID}, '${m.desde}'::date);
      insert into public.funds(household_id, period_id, name, description, is_general, default_amount, priority, icon_key, color_token)
        values (${HID}, p, 'General vacío', '', true, 1500, 1000, 'wallet', 'pri') returning id into f;
      insert into public.fund_period_budgets(household_id, fund_id, period_id, assigned_amount) values (${HID}, f, p, 1500)
        on conflict (fund_id, period_id) do update set assigned_amount = 1500;
    end $x$`)
    await ir(page, m)
    await panelCompleto(page)
    const metricas = presupuesto(page)
    for (const t of ['Presupuesto asignadoS/ 1,500.00', 'Gastado del períodoS/ 0.00', 'Disponible consolidadoS/ 1,500.00', 'Exceso sobre el presupuestoS/ 0.00']) await expect(metricas).toContainText(t)
    await expect(metricas.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
    await expect(metricas).toContainText('0.0 %')
    await expect(metricas).not.toContainText('Agotado')
  })

  test('mes vacío tras un mes con datos: −100 %; con los dos vacíos y período transcurrido: 0 %', async ({ page }) => {
    await iniciarSesion(page)
    sqlLocal(`insert into public.expenses(household_id, expense_date, amount, description, ambito_id, categoria_id, payment_method_id, created_by)
      select ${HID}, '2019-03-10', 90, 'Antiguo', a.id, c.id, (select id from public.medios_pago where household_id = ${HID} limit 1), '${E2E_UID}'
      from public.ambitos a join public.categorias c on c.ambito_id = a.id where a.household_id = ${HID} limit 1`)
    await ir(page, { desde: '2019-04-01', hasta: '2019-04-30' })
    await expect(valor(page, 'Variación vs período anterior')).toHaveText('-100.0%')
    await ir(page, { desde: '2018-06-01', hasta: '2018-06-30' })
    await expect(valor(page, 'Variación vs período anterior')).toHaveText('0%')
    await ir(page, { desde: '2019-03-01', hasta: '2019-03-31' })
    await expect(valor(page, 'Variación vs período anterior')).toHaveText('Sin base comparable')
    await expect(valor(page, 'Gasto del período')).toHaveText('S/ 90.00')
    await expect(presupuesto(page)).toContainText('Gastado del períodoS/ 90.00')
    await expect(presupuesto(page)).toContainText('Sin presupuesto')
  })

  for (const tema of ['claro', 'oscuro'] as const) {
    test(`tarjetas uniformes y un solo color de cifras (${tema}) de 390 a 1920 px`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('gd-tema', t), tema)
      await iniciarSesion(page)
      for (const [ancho, alto] of [[390, 844], [412, 915], [768, 1024], [820, 1180], [1280, 800], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width: ancho, height: alto })
        for (const m of [mes(0), mes(14)]) {
          await ir(page, m)
          await panelCompleto(page)
          const medidas = await indicadores(page).locator('> div').evaluateAll((els) => els.map((e) => {
            const c = e.getBoundingClientRect(), [etiqueta, cifra, nota] = [...e.querySelectorAll(':scope > span')].map((s) => ({ r: s.getBoundingClientRect(), estilo: getComputedStyle(s) }))
            return { x: c.x, y: c.y, ancho: Math.round(c.width), alto: Math.round(c.height), padding: getComputedStyle(e).padding, yEtiqueta: Math.round(etiqueta.r.y - c.y), yCifra: Math.round(cifra.r.y - c.y), xCifra: Math.round(cifra.r.x - c.x), letra: cifra.estilo.fontSize, peso: cifra.estilo.fontWeight, color: cifra.estilo.color, recorte: (e.querySelectorAll(':scope > span')[1] as HTMLElement).scrollWidth - Math.ceil(cifra.r.width), yNota: Math.round(nota.r.y - c.y) }
          }))
          const base = medidas[0]
          for (const k of ['ancho', 'padding', 'yEtiqueta', 'yCifra', 'xCifra', 'letra', 'peso', 'color'] as const) expect(new Set(medidas.map((x) => x[k])).size, `${k} a ${ancho}px`).toBe(1)
          // En la misma fila, las tarjetas miden lo mismo de alto.
          for (const fila of new Set(medidas.map((x) => Math.round(x.y)))) expect(new Set(medidas.filter((x) => Math.round(x.y) === fila).map((x) => x.alto)).size, `alto a ${ancho}px`).toBe(1)
          for (const x of medidas) expect(x.recorte, `cifra sin recortar a ${ancho}px`).toBeLessThanOrEqual(1)
          expect(new Set(medidas.map((x) => Math.round(x.y))).size, `filas a ${ancho}px`).toBe(ancho >= 1024 ? 1 : ancho >= 640 ? 2 : 4)
          const colores = await presupuesto(page).locator('.num.text-valor, .num .text-valor').evaluateAll((els) => els.map((e) => getComputedStyle(e).color))
          expect(colores.length).toBeGreaterThanOrEqual(12)
          expect(new Set([...colores, base.color]).size, `un solo color a ${ancho}px`).toBe(1)
          expect(await sinDesborde(page), `sin desplazamiento horizontal a ${ancho}px`).toBeLessThanOrEqual(0)
        }
      }
    })
  }

  test('con latencia muestra el esqueleto; con error ofrece reintentar y nunca ceros falsos; al recuperarse carga', async ({ page }) => {
    await iniciarSesion(page)
    let fallar = true
    await page.route('**/rest/v1/rpc/dashboard_panel', async (ruta) => {
      await new Promise((r) => setTimeout(r, 900)) // latencia de red simulada SOLO en la prueba
      if (fallar) await ruta.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"caído"}' })
      else await ruta.continue()
    })
    await ir(page, mes(-1))
    await expect(page.getByRole('status', { name: 'Cargando dashboard' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('No se pudieron cargar los datos del dashboard.')
    await expect(page.getByRole('status', { name: 'Cargando dashboard' })).toHaveCount(0)
    await expect(indicadores(page)).toHaveCount(0)
    fallar = false
    await page.getByRole('button', { name: 'Reintentar' }).click()
    await panelCompleto(page)
    // Cambiar de período conserva lo anterior mientras llega lo nuevo, con un aviso discreto.
    await page.getByRole('button', { name: /Mes siguiente|siguiente/i }).first().click()
    await expect(page.getByText('Actualizando…')).toBeVisible()
    await expect(indicadores(page).locator('> div')).toHaveCount(4)
    await expect(page.getByText('Actualizando…')).toHaveCount(0)
  })

  test('cada módulo muestra su esqueleto con la red lenta y lo sustituye; con movimiento reducido no anima', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await iniciarSesion(page)
    for (const [ruta, patron, etiqueta] of [['/gastos', '**/rest/v1/expenses**', 'Cargando gastos'], ['/fondos', '**/rest/v1/funds**', 'Cargando fondos'], ['/catalogo', '**/rest/v1/subcategorias**', 'Cargando catálogo'], ['/eventos', '**/rest/v1/event_metrics**', 'Cargando eventos'], ['/configuracion?seccion=actividad', '**/rest/v1/audit_logs**', 'Cargando actividad']]) {
      await page.route(patron, async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); await r.continue() })
      await page.goto(ruta)
      const esqueleto = page.getByRole('status', { name: etiqueta }).first()
      await expect(esqueleto, ruta).toBeVisible()
      expect(await esqueleto.locator('[aria-hidden="true"]').first().evaluate((e) => getComputedStyle(e).animationName), ruta).toBe('none')
      expect(await sinDesborde(page)).toBeLessThanOrEqual(0)
      await expect(page.getByRole('status', { name: etiqueta }), ruta).toHaveCount(0)
      await page.unroute(patron)
    }
  })
})
