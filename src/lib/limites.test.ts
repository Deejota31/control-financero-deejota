import { describe, expect, it } from 'vitest'
import { MAX_POR_VENTANA, VENTANA_MS, inicioVentana, reintentarEnSegundos, superaLimite, totalDeContentRange } from '../../supabase/functions/_shared/limites'

describe('límite de validaciones por persona', () => {
  it('permite hasta el máximo menos uno y bloquea al alcanzarlo', () => {
    expect(superaLimite(0)).toBe(false)
    expect(superaLimite(MAX_POR_VENTANA - 1)).toBe(false)
    expect(superaLimite(MAX_POR_VENTANA)).toBe(true)
    expect(superaLimite(MAX_POR_VENTANA + 500)).toBe(true)
  })
  it('es fail-closed ante un total ilegible', () => {
    expect(superaLimite(Number.NaN)).toBe(true)
    expect(superaLimite(-1)).toBe(true)
    expect(superaLimite(Number.POSITIVE_INFINITY)).toBe(true)
  })
  it('lee el total de content-range y devuelve NaN si no puede', () => {
    expect(totalDeContentRange('0-0/17')).toBe(17)
    expect(totalDeContentRange('*/0')).toBe(0)
    expect(Number.isNaN(totalDeContentRange(null))).toBe(true)
    expect(Number.isNaN(totalDeContentRange('0-0/*'))).toBe(true)
    expect(Number.isNaN(totalDeContentRange('basura'))).toBe(true)
  })
  it('la ventana empieza exactamente una hora antes', () => {
    const ahora = new Date('2026-11-20T12:00:00.000Z')
    expect(inicioVentana(ahora)).toBe('2026-11-20T11:00:00.000Z')
    expect(inicioVentana(ahora, 1000)).toBe('2026-11-20T11:59:59.000Z')
  })
  it('Retry-After cubre la ventana completa', () => {
    expect(reintentarEnSegundos()).toBe(VENTANA_MS / 1000)
  })
})
