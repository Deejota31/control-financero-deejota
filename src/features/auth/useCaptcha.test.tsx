import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { claveCaptcha, registroDisponible, type Turnstile } from './captcha'
import { useCaptcha } from './useCaptcha'

afterEach(() => { vi.unstubAllEnvs(); delete (window as unknown as { turnstile?: Turnstile }).turnstile })

function Prueba() {
  const c = useCaptcha()
  return <div>{c.widget}<p>{c.listo ? `listo:${c.token ?? '-'}` : 'esperando'}</p><button onClick={c.reiniciar}>reiniciar</button></div>
}

describe('captcha', () => {
  it('sin clave no muestra nada ni bloquea', () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
    render(<Prueba />)
    expect(screen.queryByTestId('captcha')).not.toBeInTheDocument()
    expect(screen.getByText('listo:-')).toBeInTheDocument()
  })
  it('con clave bloquea hasta recibir el token y lo descarta al reiniciar, vencer o fallar', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'clave-publica')
    let opciones: Record<string, (t?: string) => void> = {}
    const api: Turnstile = { render: vi.fn((_el, o) => { opciones = o as typeof opciones; return 'w1' }), reset: vi.fn(), remove: vi.fn() }
    ;(window as unknown as { turnstile: Turnstile }).turnstile = api
    render(<Prueba />)
    expect(screen.getByText('esperando')).toBeInTheDocument()
    await act(async () => {})
    act(() => opciones.callback('abc'))
    expect(screen.getByText('listo:abc')).toBeInTheDocument()
    act(() => opciones['expired-callback']())
    expect(screen.getByText('esperando')).toBeInTheDocument()
    act(() => opciones.callback('def'))
    act(() => screen.getByRole('button', { name: 'reiniciar' }).click())
    expect(api.reset).toHaveBeenCalledWith('w1')
    expect(screen.getByText('esperando')).toBeInTheDocument()
    act(() => opciones['error-callback']())
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo completar la verificación')
  })
  it('el registro solo se ofrece si se habilita expresamente y, fuera de local, con CAPTCHA', () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
    vi.stubEnv('VITE_SIGNUP_ENABLED', '')
    expect(registroDisponible('production')).toBe(false)
    expect(registroDisponible('local')).toBe(false)
    vi.stubEnv('VITE_SIGNUP_ENABLED', 'true')
    expect(registroDisponible('local')).toBe(true)
    expect(registroDisponible('production')).toBe(false)
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '  k  ')
    expect(claveCaptcha()).toBe('k')
    expect(registroDisponible('production')).toBe(true)
    vi.stubEnv('VITE_SIGNUP_ENABLED', '1')
    expect(registroDisponible('production')).toBe(false)
  })
})
