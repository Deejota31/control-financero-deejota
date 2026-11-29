import { useCallback, useEffect, useRef, useState } from 'react'
import { cargarTurnstile, claveCaptcha, type Turnstile } from './captcha'

/**
 * Verificación anti-bots para los formularios que hablan con Auth. Sin clave configurada no muestra nada y `listo` es siempre verdadero.
 * El token sirve una sola vez: llama a `reiniciar` después de cada intento.
 */
export function useCaptcha() {
  const clave = claveCaptcha()
  const activo = clave !== ''
  const [token, setToken] = useState<string | undefined>(undefined)
  const [fallo, setFallo] = useState(false)
  const [nodo, setNodo] = useState<HTMLDivElement | null>(null)
  const control = useRef<{ api: Turnstile; id: string } | null>(null)

  useEffect(() => {
    if (!activo || !nodo) return
    let vigente = true
    cargarTurnstile().then((api) => {
      if (!vigente) return
      const id = api.render(nodo, {
        sitekey: clave, language: 'es', size: 'flexible',
        callback: (t: string) => { setToken(t); setFallo(false) },
        'expired-callback': () => setToken(undefined),
        'error-callback': () => { setToken(undefined); setFallo(true) },
      })
      control.current = { api, id }
    }, () => { if (vigente) setFallo(true) })
    return () => {
      vigente = false
      if (control.current) control.current.api.remove(control.current.id)
      control.current = null
      setToken(undefined)
    }
  }, [activo, clave, nodo])

  const reiniciar = useCallback(() => {
    setToken(undefined)
    if (control.current) control.current.api.reset(control.current.id)
  }, [])

  const widget = activo ? (
    <div className="flex flex-col gap-1">
      <div ref={setNodo} data-testid="captcha" className="min-h-[65px]" />
      {fallo && <p role="alert" className="text-sm text-bad">No se pudo completar la verificación. Revisa tu conexión y recarga la página.</p>}
    </div>
  ) : null

  return { widget, token, listo: !activo || token !== undefined, reiniciar }
}
