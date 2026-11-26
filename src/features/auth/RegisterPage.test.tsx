import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

const signUp = vi.fn()
vi.mock('@/lib/supabase', () => ({ env: { appEnv: 'local' }, supabase: { auth: { signUp: (...a: unknown[]) => signUp(...a) } } }))

import { ThemeProvider } from '@/features/tema/ThemeProvider'
import { AuthContext, type AuthContextValue } from './AuthProvider'
import { errorDeRegistro } from './errorDeRegistro'
import { RegisterPage } from './RegisterPage'

const montar = () => render(
  <ThemeProvider>
    <QueryClientProvider client={new QueryClient()}>
      <AuthContext.Provider value={{ status: 'unauthenticated', session: null, user: null } as unknown as AuthContextValue}>
        <MemoryRouter><RegisterPage /></MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  </ThemeProvider>,
)
async function llenar(clave: string) {
  await userEvent.type(screen.getByLabelText('Correo electrónico'), 'nueva@example.test')
  await userEvent.type(screen.getByLabelText('Contraseña', { exact: true }), clave)
  await userEvent.type(screen.getByLabelText('Repite la contraseña'), clave)
  await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
}

describe('RegisterPage', () => {
  it('exige una contraseña robusta antes de llamar al servidor', async () => {
    montar()
    await llenar('corta')
    expect(await screen.findByText('Usa al menos 10 caracteres.')).toBeInTheDocument()
    expect(signUp).not.toHaveBeenCalled()
  })
  it('responde igual si la cuenta es nueva o ya existía (no revela correos registrados)', async () => {
    signUp.mockResolvedValueOnce({ error: { code: 'user_already_exists', status: 422 } })
    montar()
    await llenar('Clave-Segura-2026')
    expect(await screen.findByText(/Revisa tu correo/)).toBeInTheDocument()
  })
  it('si el servidor tiene el registro cerrado, lo dice y no finge éxito', async () => {
    signUp.mockResolvedValueOnce({ error: { code: 'signup_disabled', status: 422 } })
    montar()
    await llenar('Clave-Segura-2026')
    expect(await screen.findByRole('alert')).toHaveTextContent('no está disponible')
    expect(screen.queryByText(/Revisa tu correo/)).not.toBeInTheDocument()
  })
  it('traduce los demás errores', () => {
    expect(errorDeRegistro({ status: 429 })).toMatch(/Demasiados intentos/)
    expect(errorDeRegistro({ code: 'captcha_failed' })).toMatch(/verificación/)
    expect(errorDeRegistro({})).toMatch(/No se pudo crear/)
  })
})
