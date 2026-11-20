import { describe, expect, it } from 'vitest'
import { errorDeUrl, mensajeErrorOAuth, proveedoresHabilitados } from './oauth'

describe('proveedoresHabilitados', () => {
  it('sin configuración no hay ninguno', () => {
    expect(proveedoresHabilitados(undefined).size).toBe(0)
    expect(proveedoresHabilitados('').size).toBe(0)
  })
  it('solo acepta google y facebook, sin importar mayúsculas ni espacios', () => {
    expect([...proveedoresHabilitados(' Google , facebook,twitter,')]).toEqual(['google', 'facebook'])
  })
})

describe('mensajeErrorOAuth', () => {
  it('acceso cancelado', () => {
    expect(mensajeErrorOAuth({ error: 'access_denied', error_description: 'The user denied access' }, 'google')).toMatch(/Cancelaste el acceso con Google/)
  })
  it('registro cerrado', () => {
    expect(mensajeErrorOAuth({ error_code: 'signup_disabled' }, 'facebook')).toMatch(/registro no está abierto/)
  })
  it('registro cerrado aunque el proveedor lo señale como acceso denegado', () => {
    expect(mensajeErrorOAuth({ error: 'access_denied', error_code: 'signup_disabled' }, 'google')).toMatch(/registro no está abierto/)
  })
  it('correo ausente o no verificado', () => {
    expect(mensajeErrorOAuth({ error_description: 'Error getting user email from external provider' }, 'facebook')).toMatch(/no compartió un correo verificado/)
  })
  it('identidad ya vinculada a otra cuenta', () => {
    expect(mensajeErrorOAuth({ error_code: 'identity_already_exists' }, 'google')).toMatch(/ya está vinculada a otro usuario/)
  })
  it('error desconocido: mensaje genérico, sin filtrar el texto del proveedor', () => {
    const m = mensajeErrorOAuth({ error: 'server_error', error_description: 'stacktrace interno xyz' }, 'google')
    expect(m).not.toMatch(/xyz/)
    expect(m).toMatch(/No se pudo completar el acceso con Google/)
  })
})

describe('errorDeUrl', () => {
  it('lee el error de la consulta o del fragmento', () => {
    expect(errorDeUrl('?error=access_denied&error_code=x', '')).toMatchObject({ error: 'access_denied' })
    expect(errorDeUrl('', '#error=server_error&error_description=boom')).toMatchObject({ error: 'server_error' })
  })
  it('sin error devuelve null', () => {
    expect(errorDeUrl('?code=abc', '')).toBeNull()
  })
})
