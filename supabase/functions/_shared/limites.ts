// Límite de validaciones por persona (anti-abuso de Storage y de la tabla de rechazos). Sin tablas nuevas: se cuentan los registros que la propia
// función ya deja (validated_uploads.validated_at y upload_rejections.created_at) dentro de una ventana deslizante.
export const VENTANA_MS = 60 * 60 * 1000
export const MAX_POR_VENTANA = 60

/** Instante (ISO) desde el que se cuentan las validaciones de la ventana. */
export function inicioVentana(ahora: Date, ventanaMs = VENTANA_MS): string {
  return new Date(ahora.getTime() - ventanaMs).toISOString()
}

/** `true` si la persona ya consumió el cupo de la ventana. Valores no numéricos se tratan como excedido (fail-closed). */
export function superaLimite(total: number, max = MAX_POR_VENTANA): boolean {
  return !Number.isFinite(total) || total < 0 || total >= max
}

/** Total exacto de una respuesta de PostgREST con `Prefer: count=exact` (cabecera `content-range` terminada en `/17`). Devuelve NaN si no se puede leer. */
export function totalDeContentRange(contentRange: string | null): number {
  const m = /\/(\d+)$/.exec(contentRange ?? '')
  return m ? Number(m[1]) : Number.NaN
}

/** Valor del encabezado Retry-After (segundos) para una ventana completa: cota segura, sin calcular el instante exacto de liberación. */
export function reintentarEnSegundos(ventanaMs = VENTANA_MS): number {
  return Math.ceil(ventanaMs / 1000)
}
