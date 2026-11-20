import { supabase } from '@/lib/supabase'
import { tipoRealDeArchivo } from '@/lib/tipoArchivo'
import { validarSubida } from '@/lib/validarSubida'

export const LADO_AVATAR = 256
export const MAX_ORIGEN = 8 * 1024 * 1024
const TIPOS = ['image/jpeg', 'image/png', 'image/webp']

export class AvatarInvalido extends Error {}

/**
 * Recorta al centro y reduce a 256×256 re-codificando como WebP: así se descartan los metadatos (EXIF, ubicación) y el archivo es pequeño.
 * Antes de decodificar se comprueba el contenido real (no la extensión).
 */
export async function prepararAvatar(archivo: File): Promise<Blob> {
  if (!TIPOS.includes(archivo.type)) throw new AvatarInvalido('Usa una imagen JPG, PNG o WebP.')
  if (archivo.size > MAX_ORIGEN) throw new AvatarInvalido('La imagen supera los 8 MB.')
  const real = await tipoRealDeArchivo(archivo)
  if (!real || real === 'application/pdf' || real !== archivo.type) throw new AvatarInvalido('El contenido no coincide con una imagen válida.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(archivo)
  } catch {
    throw new AvatarInvalido('No se pudo leer la imagen. Prueba con otra.')
  }
  const lado = Math.min(bitmap.width, bitmap.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = LADO_AVATAR
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new AvatarInvalido('Tu navegador no puede procesar la imagen.')
  ctx.drawImage(bitmap, (bitmap.width - lado) / 2, (bitmap.height - lado) / 2, lado, lado, 0, 0, LADO_AVATAR, LADO_AVATAR)
  bitmap.close()
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/webp', 0.85))
  if (!blob) throw new AvatarInvalido('No se pudo preparar la imagen.')
  return blob
}

/** Sube la foto, la hace validar por el servidor y la asocia al perfil. Devuelve la ruta nueva. La anterior se elimina al final. */
export async function guardarAvatar(userId: string, archivo: File): Promise<string> {
  const blob = await prepararAvatar(archivo)
  const ruta = `${userId}/avatar-${Date.now()}.webp`
  const { error } = await supabase.storage.from('avatares').upload(ruta, blob, { contentType: 'image/webp', upsert: false })
  if (error) throw error
  try {
    await validarSubida('avatares', ruta)
    const { data, error: e2 } = await supabase.rpc('set_avatar', { p_path: ruta })
    if (e2) throw e2
    if (data) await supabase.storage.from('avatares').remove([data]) // la foto anterior ya no se usa
  } catch (e) {
    await supabase.storage.from('avatares').remove([ruta])
    throw e
  }
  return ruta
}

export async function quitarAvatar(): Promise<void> {
  const { data, error } = await supabase.rpc('set_avatar', { p_path: null as unknown as string })
  if (error) throw error
  if (data) await supabase.storage.from('avatares').remove([data])
}
