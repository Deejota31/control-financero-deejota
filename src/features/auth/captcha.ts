/** Clave PÚBLICA de Cloudflare Turnstile. Vacía = sin CAPTCHA (la clave secreta vive solo en el panel de Supabase, nunca en la app). */
export const claveCaptcha = (): string => import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? ''

/**
 * El registro público solo se ofrece si se habilita expresamente Y hay CAPTCHA (en local no se exige, para poder probarlo).
 * Que la pantalla exista no abre el registro: lo decide el servidor (Supabase Auth, «Allow new users to sign up»).
 */
export function registroDisponible(appEnv: string): boolean {
  return import.meta.env.VITE_SIGNUP_ENABLED === 'true' && (appEnv === 'local' || claveCaptcha() !== '')
}

export const URL_TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

export interface Turnstile {
  render: (el: HTMLElement, o: Record<string, unknown>) => string
  reset: (id: string) => void
  remove: (id: string) => void
}

let carga: Promise<Turnstile> | null = null

/** Carga el script una sola vez. Si falla, permite reintentar. */
export function cargarTurnstile(): Promise<Turnstile> {
  const ventana = window as unknown as { turnstile?: Turnstile }
  if (ventana.turnstile) return Promise.resolve(ventana.turnstile)
  carga ??= new Promise<Turnstile>((ok, mal) => {
    const s = document.createElement('script')
    s.src = URL_TURNSTILE
    s.async = true
    const fallar = () => { carga = null; s.remove(); mal(new Error('No se pudo cargar la verificación.')) }
    s.onload = () => (ventana.turnstile ? ok(ventana.turnstile) : fallar())
    s.onerror = fallar
    document.head.appendChild(s)
  })
  return carga
}
