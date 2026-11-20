import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AccesoSocial } from './AccesoSocial'

describe('AccesoSocial', () => {
  it('sin proveedores habilitados no muestra nada (no hay botones sin función)', () => {
    const { container } = render(<AccesoSocial disponibles={new Set()} alElegir={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('muestra solo los proveedores habilitados y responde al pulsarlos', async () => {
    const alElegir = vi.fn()
    render(<AccesoSocial disponibles={new Set(['google'])} alElegir={alElegir} />)
    expect(screen.getByText('o continúa con')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Facebook/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
    expect(alElegir).toHaveBeenCalledWith('google')
  })

  it('con Google y Facebook comparten fila y altura, y se apilan solo si no caben', () => {
    const { container } = render(<AccesoSocial disponibles={new Set(['google', 'facebook'])} alElegir={vi.fn()} />)
    const rejilla = container.querySelector('.grid') as HTMLElement
    expect(rejilla.className).toContain('@min-[17rem]:grid-cols-2')
    for (const b of container.querySelectorAll('button')) expect(b.className).toContain('h-[3.25rem]')
    for (const l of container.querySelectorAll('button svg')) {
      expect(l).toHaveAttribute('aria-hidden', 'true')
      expect(l.getAttribute('class')).toContain('size-[1.4rem]')
    }
  })

  it('mientras redirige, deshabilita los botones y lo comunica', () => {
    render(<AccesoSocial disponibles={new Set(['google', 'facebook'])} alElegir={vi.fn()} ocupado="google" />)
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeDisabled()
    expect(screen.getByText('Redirigiendo…')).toBeInTheDocument()
  })
})
