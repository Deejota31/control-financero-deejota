import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { SkeletonModulo } from '@/app/SkeletonModulo'
import { FullScreenLoader } from './Spinner'
import { Cargando, SkFilas } from './Skeletons'
import { Skeleton } from './States'

describe('esqueletos de carga', () => {
  it('se anuncian a los lectores de pantalla y sus formas son decorativas', () => {
    const { container } = render(<Cargando etiqueta="Cargando gastos"><SkFilas n={3} /></Cargando>)
    const estado = screen.getByRole('status', { name: 'Cargando gastos' })
    expect(estado).toHaveAttribute('aria-busy', 'true')
    expect(estado).toHaveTextContent('Cargando gastos…')
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(5)
  })
  it('detienen la animación con «reducir movimiento»', () => {
    const { container } = render(<Skeleton className="h-4" />)
    expect(container.firstElementChild).toHaveClass('animate-pulse', 'motion-reduce:animate-none')
  })
  it('cada módulo muestra su propia forma mientras se descarga', () => {
    for (const [ruta, etiqueta] of [['/', 'Cargando dashboard'], ['/gastos', 'Cargando módulo'], ['/fondos', 'Cargando módulo'], ['/eventos/1', 'Cargando módulo'], ['/catalogo', 'Cargando módulo'], ['/configuracion', 'Cargando módulo']]) {
      const { unmount } = render(<MemoryRouter><SkeletonModulo ruta={ruta} /></MemoryRouter>)
      expect(screen.getByRole('status', { name: etiqueta })).toBeInTheDocument()
      unmount()
    }
  })
  it('la carga a pantalla completa conserva el mensaje visible en sus dos formas', () => {
    for (const variante of ['app', 'acceso'] as const) {
      const { unmount } = render(<FullScreenLoader variante={variante} label="Preparando tu espacio…" />)
      expect(screen.getByRole('status')).toHaveTextContent('Preparando tu espacio…')
      unmount()
    }
  })
})
