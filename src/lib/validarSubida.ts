import { supabase } from '@/lib/supabase'

/** El servidor examinó el contenido real del archivo y lo rechazó (ya lo eliminó de Storage). */
export class ArchivoRechazado extends Error {
  constructor(
    mensaje: string,
    readonly motivo: string,
  ) {
    super(mensaje)
    this.name = 'ArchivoRechazado'
  }
}

/**
 * Pide al servidor que valide por contenido un archivo ya subido. Sin esta validación el archivo no puede descargarse ni adjuntarse.
 * Lanza `ArchivoRechazado` si el contenido no es válido; otros errores (red, servidor) se propagan tal cual para poder reintentar.
 */
export async function validarSubida(bucket: 'comprobantes' | 'avatares', path: string): Promise<void> {
  const { error } = await supabase.functions.invoke('validate-upload', { body: { bucket, path } })
  if (!error) return
  const respuesta = (error as { context?: Response }).context
  if (respuesta && typeof respuesta.json === 'function' && respuesta.status === 422) {
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { mensaje?: string; motivo?: string }
    throw new ArchivoRechazado(cuerpo.mensaje ?? 'El archivo no es válido.', cuerpo.motivo ?? 'desconocido')
  }
  if (respuesta && respuesta.status === 429) throw new Error('Subiste muchos archivos en poco tiempo. Espera un rato e inténtalo de nuevo.')
  throw error
}
