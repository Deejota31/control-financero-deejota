import { describe, expect, it, vi } from 'vitest'
import { autenticacionReciente } from '../../../supabase/functions/_shared/sesion'

const invoke = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }))
const { eliminarCuenta, estaAbierta, mensajeSolicitud } = await import('./derechos')

const jwt = (carga: unknown) => `x.${btoa(JSON.stringify(carga)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.y`

describe('autenticación reciente (la decide el servidor a partir del token verificado)', () => {
  const ahora = 1_800_000_000
  const con = (amr: unknown) => autenticacionReciente(jwt({ amr }), ahora, 600)
  it('acepta un inicio de sesión dentro de la ventana', () => { expect(con([{ method: 'password', timestamp: ahora - 599 }])).toBe(true) })
  it('rechaza uno antiguo, la sola renovación del token, marcas futuras y tokens sin esa información', () => {
    expect(con([{ method: 'password', timestamp: ahora - 601 }])).toBe(false)
    expect(con([{ method: 'token_refresh', timestamp: ahora }])).toBe(false)
    expect(con([{ method: 'password', timestamp: ahora + 3600 }])).toBe(false)
    expect(con([{ method: 'password' }])).toBe(false)
    expect(autenticacionReciente(jwt({}), ahora, 600)).toBe(false)
    expect(autenticacionReciente('no-es-un-token', ahora, 600)).toBe(false)
  })
})

describe('solicitudes y eliminación', () => {
  it('distingue solicitudes abiertas', () => {
    expect(['recibida', 'en_revision', 'atendida', 'desistida'].map(estaAbierta)).toEqual([true, true, false, false])
  })
  it('muestra los mensajes propios y resume cualquier otro error', () => {
    expect(mensajeSolicitud({ code: 'GD023', message: 'Ya tienes una solicitud abierta de ese tipo.' })).toBe('Ya tienes una solicitud abierta de ese tipo.')
    expect(mensajeSolicitud({ code: '42501', message: 'permission denied for table x' })).toBe('No se pudo completar. Inténtalo de nuevo.')
  })
  it('informa el motivo que devuelve el servidor y nunca da por eliminada una cuenta si hubo error', async () => {
    invoke.mockResolvedValueOnce({ error: null })
    expect(await eliminarCuenta('ELIMINAR')).toEqual({ ok: true })
    invoke.mockResolvedValueOnce({ error: { context: new Response(JSON.stringify({ error: 'No está habilitada.' }), { status: 403 }) } })
    expect(await eliminarCuenta('ELIMINAR')).toEqual({ ok: false, mensaje: 'No está habilitada.' })
    invoke.mockResolvedValueOnce({ error: new Error('red') })
    expect((await eliminarCuenta('ELIMINAR')).ok).toBe(false)
    expect(invoke).toHaveBeenLastCalledWith('delete-account', { body: { confirmacion: 'ELIMINAR' } })
  })
})
