// Validación de archivos subidos por sus BYTES REALES (no por el tipo que declara el cliente). TypeScript puro: lo usa la Edge Function
// `validate-upload` (Deno) y las pruebas unitarias (Vitest).

export type TipoArchivo = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'
export type MotivoRechazo = 'vacio' | 'tamano' | 'tipo' | 'mime' | 'extension' | 'corrupto' | 'contenido_activo'
export type Veredicto = { ok: true; mime: TipoArchivo } | { ok: false; motivo: MotivoRechazo; mensaje: string }

const EXTENSIONES: Record<TipoArchivo, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf'],
}

const empieza = (b: Uint8Array, desde: number, ...v: number[]) => v.every((x, i) => b[desde + i] === x)
/** Un carácter por byte, por tramos: pasar el archivo entero como argumentos desborda la pila (un PDF de ~300 KB ya bastaba). */
function texto(b: Uint8Array, desde: number, hasta: number): string {
  const parte = b.subarray(desde, hasta)
  let salida = ''
  for (let i = 0; i < parte.length; i += 0x8000) salida += String.fromCharCode(...parte.subarray(i, i + 0x8000))
  return salida
}

export function detectarTipo(b: Uint8Array): TipoArchivo | null {
  if (empieza(b, 0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (empieza(b, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (texto(b, 0, 4) === 'RIFF' && texto(b, 8, 12) === 'WEBP') return 'image/webp'
  if (texto(b, 0, 5) === '%PDF-') return 'application/pdf'
  return null
}

/** Quita ceros de relleno al final (algunos escáneres y cámaras los añaden). */
function sinRelleno(b: Uint8Array): number {
  let fin = b.length
  while (fin > 0 && b[fin - 1] === 0) fin--
  return fin
}

function estructuraValida(b: Uint8Array, tipo: TipoArchivo): boolean {
  switch (tipo) {
    case 'image/jpeg': {
      const fin = sinRelleno(b)
      if (fin < 4 || b[fin - 2] !== 0xff || b[fin - 1] !== 0xd9) return false
      for (let i = 2; i < fin - 1; i++) if (b[i] === 0xff && b[i + 1] === 0xda) return true // comienzo de datos de imagen (SOS)
      return false
    }
    case 'image/png': {
      if (b.length < 33 || texto(b, 12, 16) !== 'IHDR') return false
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
      if (v.getUint32(16) === 0 || v.getUint32(20) === 0) return false
      const iend = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]
      return iend.every((x, i) => b[b.length - 12 + i] === x)
    }
    case 'image/webp': {
      if (b.length < 20) return false
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
      const declarado = v.getUint32(4, true) + 8
      return ['VP8 ', 'VP8L', 'VP8X'].includes(texto(b, 12, 16)) && declarado <= b.length && b.length - declarado < 2
    }
    case 'application/pdf': {
      const cola = texto(b, Math.max(0, b.length - 1024), b.length)
      return /^%PDF-\d\.\d/.test(texto(b, 0, 8)) && cola.includes('%%EOF')
    }
  }
}

/** Un PDF con JavaScript o acciones de lanzamiento no es un comprobante. */
function pdfConContenidoActivo(b: Uint8Array): boolean {
  const t = texto(b, 0, b.length)
  return /\/(JavaScript|JS|Launch)\b/.test(t)
}

export function validarArchivo(b: Uint8Array, declarado: string, nombre: string, maxBytes: number, permitidos: TipoArchivo[]): Veredicto {
  const no = (motivo: MotivoRechazo, mensaje: string): Veredicto => ({ ok: false, motivo, mensaje })
  if (b.length === 0) return no('vacio', 'El archivo está vacío.')
  if (b.length > maxBytes) return no('tamano', `El archivo supera el máximo de ${Math.round(maxBytes / 1048576)} MB.`)
  const tipo = detectarTipo(b)
  if (!tipo || !permitidos.includes(tipo)) return no('tipo', 'El contenido no es un archivo permitido.')
  if (declarado.split(';')[0].trim().toLowerCase() !== tipo) return no('mime', 'El tipo declarado no coincide con el contenido.')
  const ext = nombre.includes('.') ? nombre.split('.').pop()!.toLowerCase() : ''
  if (!EXTENSIONES[tipo].includes(ext)) return no('extension', 'La extensión no corresponde al contenido.')
  if (!estructuraValida(b, tipo)) return no('corrupto', 'El archivo está incompleto o dañado.')
  if (tipo === 'application/pdf' && pdfConContenidoActivo(b)) return no('contenido_activo', 'El PDF contiene contenido activo.')
  return { ok: true, mime: tipo }
}
