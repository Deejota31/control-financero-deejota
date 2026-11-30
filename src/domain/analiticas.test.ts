import { describe, expect, it } from 'vitest'
import { agruparMovimientos, filtrarMovimientos, finDeMes, mesesConHistorial, movimientosDeFondo, moverMes, nivelPorCuartil, resumenMovimientos, porcentaje, rejillaMes, totalActivo, treemap, ultimosMeses, type Movimiento } from './analiticas'

const g = (id: string, expense_date: string, amount: number, extra: Partial<Movimiento> = {}): Movimiento => ({ id, expense_date, amount, status: 'active', expense_type: 'variable', ambito_id: 'a1', categoria_id: 'c1', subcategoria_id: 's1', payment_method_id: 'm1', ...extra })
const filas = [g('1', '2026-10-01', 0.1), g('2', '2026-10-01', 0.2, { ambito_id: 'a2', categoria_id: 'c2', subcategoria_id: null }), g('3', '2026-10-02', 50, { status: 'annulled' }), g('4', '2026-11-03', 10, { payment_method_id: 'm2', expense_type: 'fixed' })]
const sin = { ambito: '', categoria: '', subcategoria: '', medio: '', tipo: '', dia: '' }

describe('analíticas del dashboard', () => {
  it('suma en céntimos y excluye anulados', () => {
    expect(totalActivo(filas)).toBe(10.3)
    expect(totalActivo(filas.slice(0, 2))).toBe(0.3)
  })
  it('filtra como el panel: varios ids de categoría, día y exclusión de la propia dimensión', () => {
    expect(filtrarMovimientos(filas, { ...sin, categoria: 'c1,c2' })).toHaveLength(4)
    expect(filtrarMovimientos(filas, { ...sin, subcategoria: 's1' }).map((x) => x.id)).toEqual(['1', '3', '4'])
    expect(filtrarMovimientos(filas, { ...sin, dia: '2026-10-01', ambito: 'a2' }).map((x) => x.id)).toEqual(['2'])
    expect(filtrarMovimientos(filas, { ...sin, medio: 'm2' }, ['medio'])).toHaveLength(4)
    expect(filtrarMovimientos(filas, { ...sin, tipo: 'fixed' }).map((x) => x.id)).toEqual(['4'])
  })
  it.each(['ambito_id', 'categoria_id', 'subcategoria_id', 'payment_method_id'] as const)('los grupos por %s suman el total', (clave) => {
    const grupos = agruparMovimientos(filas, clave)
    expect(grupos.reduce((s, x) => s + Math.round(x.total * 100), 0)).toBe(1030)
    expect(grupos.reduce((s, x) => s + x.cantidad, 0)).toBe(3)
  })
  it('no inventa porcentajes sin base', () => {
    expect(porcentaje(0, 0)).toBeNull()
    expect(porcentaje(1, 4)).toBe(25)
  })
  it('maneja meses, calendario e intensidad', () => {
    expect(ultimosMeses('2027-01', 3)).toEqual(['2026-11', '2026-12', '2027-01'])
    expect([moverMes('2026-12', 1), moverMes('2026-01', -1), finDeMes('2028-02')]).toEqual(['2027-01', '2025-12', '2028-02-29'])
    expect(mesesConHistorial(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], filas)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(mesesConHistorial(['2026-01'], filas)).toEqual([])
    expect(rejillaMes('2026-11')).toMatchObject({ huecos: 6 })
    expect(rejillaMes('2026-11').dias).toHaveLength(30)
  })
  it('la intensidad por cuartiles no se aplasta con un gasto extraordinario', () => {
    const dias = [10, 20, 30, 40, 50, 60, 70, 100000]
    expect(dias.map((v) => nivelPorCuartil(v, dias))).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
    expect([nivelPorCuartil(0, dias), nivelPorCuartil(5, [])]).toEqual([0, 0])
  })
  it('resume un conjunto sin contar anulados y deja en cero uno vacío', () => {
    expect(resumenMovimientos(filas)).toMatchObject({ total: 10.3, cantidad: 3, promedio: 3.43, mayor: { id: '4' } })
    expect(resumenMovimientos([])).toEqual({ total: 0, cantidad: 0, promedio: 0, mayor: null })
  })
  it('el treemap reparte el área en proporción, sin salirse', () => {
    const r = treemap([60, 25, 10, 5, 0].map((total) => ({ total })), 600, 300)
    expect(r).toHaveLength(4)
    for (const x of r) {
      expect(x.w * x.h).toBeCloseTo((x.total / 100) * 180000, 3)
      expect(x.x >= -1e-6 && x.y >= -1e-6 && x.x + x.w <= 600.001 && x.y + x.h <= 300.001).toBe(true)
    }
    expect(treemap([], 600, 300)).toEqual([])
  })
  it('los movimientos de un fondo unen instancias del mismo nombre y solo cuentan lo imputado', () => {
    const fondos = [{ id: 'f1', name: 'Sodexo', is_general: false }, { id: 'f2', name: 'sodexo ', is_general: false }, { id: 'g', name: 'General', is_general: true }]
    const imputaciones = [{ expense_id: '1', fund_id: 'f1', amount: 0.04 }, { expense_id: '1', fund_id: 'g', amount: 0.06 }, { expense_id: '4', fund_id: 'f2', amount: 10, fund_amount: 3 }, { expense_id: '3', fund_id: 'f1', amount: 50 }]
    expect(movimientosDeFondo('f1', fondos, imputaciones, filas).map((x) => [x.gasto.id, x.imputado])).toEqual([['1', 0.04], ['4', 3]])
    expect(movimientosDeFondo('nada', fondos, imputaciones, filas)).toEqual([])
  })
})
