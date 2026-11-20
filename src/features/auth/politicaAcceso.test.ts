import { describe, expect, it } from 'vitest'
import { evaluarMetodos } from './politicaAcceso'

const ambos = new Set(['google', 'facebook'] as const)
const ahora = Date.parse('2026-11-20T12:00:00Z')

describe('evaluarMetodos', () => {
  it('cuenta con correo y contraseña: puede vincular Google y Facebook', () => {
    const e = evaluarMetodos({ identidades: [{ provider: 'email' }], passwordSet: true, habilitados: ambos, ahora })
    expect(e.total).toBe(1)
    expect(e.vinculables).toEqual(['google', 'facebook'])
    expect(e.puedeDesvincular('email')).toBe(false)
  })
  it('nunca permite desvincular el último método de acceso', () => {
    const e = evaluarMetodos({ identidades: [{ provider: 'google' }], passwordSet: false, habilitados: ambos, ahora })
    expect(e.puedeDesvincular('google')).toBe(false)
  })
  it('con dos identidades se puede desvincular una, pero no una que no existe', () => {
    const e = evaluarMetodos({ identidades: [{ provider: 'google' }, { provider: 'facebook' }], passwordSet: false, habilitados: ambos, ahora })
    expect(e.puedeDesvincular('facebook')).toBe(true)
    expect(e.puedeDesvincular('email')).toBe(false)
    expect(e.vinculables).toEqual([])
  })
  it('una contraseña local sin identidad de correo cuenta como método, pero la API exige conservar una identidad', () => {
    const e = evaluarMetodos({ identidades: [{ provider: 'google' }], passwordSet: true, habilitados: ambos, ahora })
    expect(e.total).toBe(2)
    expect(e.puedeDesvincular('google')).toBe(false)
    expect(e.confirmaConContrasena).toBe(true)
  })
  it('solo ofrece vincular los proveedores habilitados', () => {
    const e = evaluarMetodos({ identidades: [{ provider: 'email' }], passwordSet: true, habilitados: new Set(['google']), ahora })
    expect(e.vinculables).toEqual(['google'])
    expect(evaluarMetodos({ identidades: [{ provider: 'email' }], passwordSet: true, habilitados: new Set(), ahora }).vinculables).toEqual([])
  })
  it('exige confirmar si el último inicio de sesión no es reciente', () => {
    const reciente = new Date(ahora - 2 * 60_000).toISOString()
    const viejo = new Date(ahora - 3 * 3600_000).toISOString()
    expect(evaluarMetodos({ identidades: [], passwordSet: true, habilitados: ambos, ultimoInicio: reciente, ahora }).requiereConfirmar).toBe(false)
    expect(evaluarMetodos({ identidades: [], passwordSet: true, habilitados: ambos, ultimoInicio: viejo, ahora }).requiereConfirmar).toBe(true)
    expect(evaluarMetodos({ identidades: [], passwordSet: true, habilitados: ambos, ahora }).requiereConfirmar).toBe(true)
  })
  it('una cuenta solo social sin contraseña no puede confirmar con contraseña', () => {
    expect(evaluarMetodos({ identidades: [{ provider: 'google' }], passwordSet: false, habilitados: ambos, ahora }).confirmaConContrasena).toBe(false)
  })
})
