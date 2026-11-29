import { Loader2 } from 'lucide-react'
import { Skeleton } from './States'

/**
 * Carga a pantalla completa (sesión, perfil, enlaces de acceso). Muestra la forma de lo que viene —la aplicación o una tarjeta de acceso— con el
 * mensaje visible. `role="status"` lo anuncia a los lectores de pantalla.
 */
export function FullScreenLoader({ label = 'Cargando…', variante = 'acceso' }: { label?: string; variante?: 'app' | 'acceso' }) {
  const aviso = (
    <p className="flex items-center gap-2 text-sm text-muted">
      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      <span>{label}</span>
    </p>
  )
  if (variante === 'app') {
    return (
      <div role="status" aria-busy="true" className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="hidden flex-col gap-3 border-r border-line bg-surface p-4 lg:flex"><Skeleton className="h-9 w-40" />{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        <div className="flex min-w-0 flex-col">
          <div className="flex h-14 items-center justify-between border-b border-line bg-surface px-4 lg:px-8"><Skeleton className="h-6 w-32" /><Skeleton className="h-8 w-24" /></div>
          <div className="flex flex-col gap-4 px-4 pt-4 sm:px-6 lg:px-8 lg:pt-6">
            {aviso}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      </div>
    )
  }
  return (
    <div role="status" aria-busy="true" className="flex min-h-dvh items-center justify-center px-4">
      <div className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-line bg-surface p-6">
        <Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-3/4" /><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-12" />
        {aviso}
      </div>
    </div>
  )
}
