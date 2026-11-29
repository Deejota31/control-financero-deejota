// Límite de intentos de validación por persona. La decisión la toma la BASE DE DATOS (public.registrar_intento_validacion, atómica por usuario);
// aquí solo se fijan los topes y se interpreta la respuesta de forma fail-closed.
export type TipoIntento = 'validar' | 'descartar'

export const VENTANA_SEG = 3600
/** Tope por persona y por ventana. «descartar» solo borra subidas propias pendientes, por eso admite más. */
export const MAX_POR_VENTANA: Record<TipoIntento, number> = { validar: 60, descartar: 120 }

export interface Decision {
  permitido: boolean
  reintentarSeg: number
}

/**
 * Interpreta la respuesta de PostgREST de `registrar_intento_validacion` (un arreglo con una fila).
 * Cualquier forma inesperada devuelve `null`: quien llama debe negar (fail-closed), nunca permitir.
 */
export function interpretarDecision(cuerpo: unknown): Decision | null {
  if (!Array.isArray(cuerpo) || cuerpo.length !== 1) return null
  const fila = cuerpo[0] as { permitido?: unknown; reintentar_seg?: unknown } | null
  if (!fila || typeof fila.permitido !== 'boolean') return null
  if (fila.permitido) return { permitido: true, reintentarSeg: 0 }
  // Una denegación siempre es denegación: si la espera no es legible se usa la ventana completa.
  const espera = Number(fila.reintentar_seg)
  return { permitido: false, reintentarSeg: Number.isFinite(espera) && espera >= 1 ? Math.min(Math.ceil(espera), VENTANA_SEG) : VENTANA_SEG }
}

export function tipoDeAccion(accion: unknown): TipoIntento {
  return accion === 'descartar' ? 'descartar' : 'validar'
}
