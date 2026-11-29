import { describe, expect, it } from 'vitest'
import { MAX_POR_VENTANA, VENTANA_SEG, interpretarDecision, tipoDeAccion } from '../../supabase/functions/_shared/limites'

describe('límite de intentos de validación (interpretación de la decisión de la base)', () => {
  it('permite cuando la base responde permitido=true', () => {
    expect(interpretarDecision([{ permitido: true, usados: 3, reintentar_seg: 0 }])).toEqual({ permitido: true, reintentarSeg: 0 })
  })
  it('deniega con la espera indicada, acotada a la ventana', () => {
    expect(interpretarDecision([{ permitido: false, usados: 60, reintentar_seg: 125 }])).toEqual({ permitido: false, reintentarSeg: 125 })
    expect(interpretarDecision([{ permitido: false, usados: 60, reintentar_seg: 999999 }])?.reintentarSeg).toBe(VENTANA_SEG)
    expect(interpretarDecision([{ permitido: false, usados: 60, reintentar_seg: 1.2 }])?.reintentarSeg).toBe(2)
  })
  it('es fail-closed: cualquier forma inesperada devuelve null (quien llama debe negar)', () => {
    for (const x of [null, undefined, {}, [], [{}], [{ permitido: 'true' }], [{ permitido: 1 }], [{ permitido: true }, { permitido: true }], 'permitido', [null]]) {
      expect(interpretarDecision(x)).toBeNull()
    }
  })
  it('una denegación sin espera legible sigue siendo denegación (ventana completa), nunca permiso ni error', () => {
    for (const f of [{ permitido: false }, { permitido: false, reintentar_seg: 'x' }, { permitido: false, reintentar_seg: -5 }, { permitido: false, reintentar_seg: 0 }]) {
      expect(interpretarDecision([f])).toEqual({ permitido: false, reintentarSeg: VENTANA_SEG })
    }
  })
  it('los topes y el tipo de acción son los esperados; lo desconocido cuenta como validar', () => {
    expect(MAX_POR_VENTANA).toEqual({ validar: 60, descartar: 120 })
    expect(VENTANA_SEG).toBe(3600)
    expect(tipoDeAccion('descartar')).toBe('descartar')
    for (const a of [undefined, null, 'validar', 'Descartar', 'descartar ', 5, {}]) expect(tipoDeAccion(a)).toBe('validar')
  })
})
