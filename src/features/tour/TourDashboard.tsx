import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { useEstadoTour } from '@/features/onboarding/useOnboarding'
import { usePerfil } from '@/features/perfil/usePerfil'

export interface PasoTour { id: string; selectores: string[]; titulo: string; texto: string }

/** Cada paso apunta a la zona real de la pantalla; si no existe en este momento (p. ej. sin invitación de planificación), se muestra sin resaltar. */
export const PASOS_TOUR: PasoTour[] = [
  { id: 'indicadores', selectores: ['section[aria-label="Indicadores"]', 'main [class*="border-dashed"]'], titulo: 'Tu resumen del mes', texto: 'Aquí verás cuánto has gastado, cuánto te queda y cómo vas frente a lo planificado, en cuanto registres tus primeros datos.' },
  { id: 'filtros', selectores: ['#f-ambito'], titulo: 'Filtra lo que importa', texto: 'Combina ámbito, categoría, medio de pago y tipo para analizar solo una parte de tus gastos.' },
  { id: 'gasto', selectores: ['.fab-gasto'], titulo: 'Registra un gasto', texto: 'Con este botón anotas un gasto en segundos; la app lo imputa al fondo que corresponde.' },
  { id: 'navegacion', selectores: ['nav[aria-label="Módulos"]', 'aside'], titulo: 'Recorre la app', texto: 'Gastos, Fondos, Eventos, Catálogo y Configuración están siempre a un toque.' },
  { id: 'planificacion', selectores: ['section[aria-label="Planificación mensual"]'], titulo: 'Planifica cada mes', texto: 'Cuando falte preparar el mes verás aquí una invitación para repartir tu presupuesto entre los fondos.' },
]

const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
/** Primer elemento visible entre varios selectores (la barra lateral y la inferior se alternan según el ancho). */
export function buscarObjetivo(selectores: string[]): Element | null {
  for (const s of selectores) for (const el of document.querySelectorAll(s)) if (visible(el)) return el
  return null
}

/** Recorrido interactivo del Dashboard. Aparece una vez tras el onboarding (o a petición) y se puede omitir en cualquier momento. */
export function TourDashboard() {
  const perfil = usePerfil()
  const estado = useEstadoTour()
  const { pathname } = useLocation()
  const [indice, setIndice] = useState(0)
  const [caja, setCaja] = useState<DOMRect | null>(null)
  const [listo, setListo] = useState(false)
  const tarjeta = useRef<HTMLDivElement>(null)
  const pendiente = perfil.data?.tour_status === 'pending' && perfil.data.onboarding_status === 'completed' && pathname === '/'

  // Espera a que no haya otros diálogos abiertos (p. ej. el asistente de planificación) antes de empezar.
  useEffect(() => {
    if (!pendiente) return
    const t = window.setInterval(() => { if (!document.querySelector('[role="dialog"]:not([data-tour])')) { setListo(true); window.clearInterval(t) } }, 400)
    return () => window.clearInterval(t)
  }, [pendiente])

  const paso = PASOS_TOUR[indice]
  const activo = pendiente && listo

  useLayoutEffect(() => {
    if (!activo) return
    const medir = () => { const el = buscarObjetivo(paso.selectores); setCaja(el ? el.getBoundingClientRect() : null) }
    const objetivo = buscarObjetivo(paso.selectores)
    objetivo?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    medir()
    window.addEventListener('resize', medir)
    window.addEventListener('scroll', medir, true)
    return () => { window.removeEventListener('resize', medir); window.removeEventListener('scroll', medir, true) }
  }, [activo, paso])

  useEffect(() => { if (activo) tarjeta.current?.focus() }, [activo, indice])

  function cerrar(como: 'completed' | 'skipped') {
    estado.mutate(como, { onError: () => toast.error('No se pudo guardar tu avance en el recorrido.') })
    setListo(false)
    setIndice(0)
  }

  if (!activo) return null
  const ultimo = indice === PASOS_TOUR.length - 1
  const margen = 12
  const ancho = Math.min(320, window.innerWidth - 2 * margen)
  let estilo: React.CSSProperties = { width: ancho, left: Math.max(margen, (window.innerWidth - ancho) / 2), top: Math.max(margen, window.innerHeight / 2 - 90) }
  if (caja) {
    const debajo = caja.bottom + 180 < window.innerHeight
    const alto = caja.height > window.innerHeight * 0.5 // un objetivo muy alto (barra lateral) no se tapa: la tarjeta va a su lado
    estilo = alto && caja.right + ancho + 2 * margen <= window.innerWidth
      ? { width: ancho, left: caja.right + margen, top: Math.max(margen, Math.min(caja.top + 24, window.innerHeight - 220)) }
      : { width: ancho, left: Math.min(Math.max(margen, caja.left), window.innerWidth - ancho - margen), top: debajo ? caja.bottom + 10 : Math.max(margen, caja.top - 190) }
  }

  return (
    <div data-tour onKeyDown={(e) => { if (e.key === 'Escape') cerrar('skipped') }}>
      <div className="fixed inset-0 z-[60]" aria-hidden="true" />
      {caja && <div aria-hidden="true" className="pointer-events-none fixed z-[61] rounded-lg ring-2 ring-pri" style={{ top: caja.top - 4, left: caja.left - 4, width: caja.width + 8, height: caja.height + 8, boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.55)' }} />}
      {!caja && <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[61] bg-black/55" />}
      <div ref={tarjeta} role="dialog" aria-label="Recorrido por el Dashboard" aria-describedby="tour-texto" tabIndex={-1} data-tour
        className="fixed z-[62] flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-pop outline-none" style={estilo}>
        <p className="text-xs font-medium text-muted" aria-live="polite">Paso {indice + 1} de {PASOS_TOUR.length}</p>
        <h2 className="font-display text-lg font-bold">{paso.titulo}</h2>
        <p id="tour-texto" className="text-sm text-muted">{paso.texto}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" onClick={() => cerrar('skipped')}>Omitir</Button>
          <div className="flex gap-2">
            {indice > 0 && <Button variant="secondary" onClick={() => setIndice(indice - 1)}>Anterior</Button>}
            <Button loading={estado.isPending} onClick={() => (ultimo ? cerrar('completed') : setIndice(indice + 1))}>{ultimo ? 'Terminar' : 'Siguiente'}</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
