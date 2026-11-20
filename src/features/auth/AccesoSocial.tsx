import { FacebookLogo, GoogleLogo } from '@/components/brand/LogosSociales'
import { cn } from '@/lib/cn'
import { NOMBRES_PROVEEDOR, type IdProveedor } from './oauth'

export type { IdProveedor } from './oauth'
const LOGOS = { google: GoogleLogo, facebook: FacebookLogo } as const
const ORDEN: readonly IdProveedor[] = ['google', 'facebook']

interface Props {
  /** Proveedores habilitados en este despliegue. Sin ninguno, la sección no se muestra (no hay botones sin función). */
  disponibles: ReadonlySet<IdProveedor>
  alElegir: (id: IdProveedor) => void
  /** Proveedor con una redirección en curso. */
  ocupado?: IdProveedor | null
  className?: string
}

/** «o continúa con» + un botón por proveedor habilitado (Google, Facebook). Secundarios: no compiten con «Iniciar sesión». */
export function AccesoSocial({ disponibles, alElegir, ocupado = null, className }: Props) {
  const proveedores = ORDEN.filter((id) => disponibles.has(id))
  if (proveedores.length === 0) return null
  return (
    <section aria-label="Otros métodos de acceso" className={cn('@container flex flex-col gap-4', className)}>
      <div className="flex items-center gap-3 text-xs font-medium text-[var(--esc-suave,var(--muted))]" role="separator" aria-label="o continúa con">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[var(--esc-campo-borde,var(--line))]" aria-hidden="true" />
        <span aria-hidden="true">o continúa con</span>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[var(--esc-campo-borde,var(--line))]" aria-hidden="true" />
      </div>
      <div className={cn('grid grid-cols-1 gap-3', proveedores.length > 1 && '@min-[17rem]:grid-cols-2')}>
        {proveedores.map((id) => {
          const Logo = LOGOS[id]
          const nombre = NOMBRES_PROVEEDOR[id]
          return (
            <button key={id} type="button" data-proveedor={id} disabled={ocupado !== null} aria-label={`Continuar con ${nombre}`} onClick={() => alElegir(id)}
              className="esc-social flex h-[3.25rem] w-full min-w-0 items-center justify-center gap-3 px-3 text-[0.95rem] font-semibold transition-colors hover:border-[var(--esc-linea)] disabled:cursor-wait disabled:opacity-70">
              <Logo className="size-[1.4rem] shrink-0" />
              <span className="truncate">{ocupado === id ? 'Redirigiendo…' : nombre}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
