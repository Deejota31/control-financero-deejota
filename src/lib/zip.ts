/**
 * ZIP sin compresión (método «store»), suficiente para empaquetar la exportación de datos sin añadir dependencias: JSON de texto y archivos que ya
 * vienen comprimidos (imágenes, PDF). Nombres en UTF-8. No admite ZIP64: falla de forma explícita antes de generar un archivo dañado.
 */
export interface EntradaZip { nombre: string; datos: Uint8Array }

const TABLA = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export function crc32(datos: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < datos.length; i++) c = TABLA[(c ^ datos[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const MAX_BYTES = 0xffffffff
const MAX_ENTRADAS = 0xffff

export function crearZip(entradas: EntradaZip[], fecha = new Date()): Uint8Array<ArrayBuffer> {
  const nombres = new Set<string>()
  for (const e of entradas) {
    if (!e.nombre || e.nombre.startsWith('/') || e.nombre.split('/').includes('..') || e.nombre.includes('\\')) throw new Error('Nombre de archivo no válido en el ZIP.')
    if (nombres.has(e.nombre)) throw new Error('Nombre de archivo repetido en el ZIP.')
    nombres.add(e.nombre)
  }
  const codificador = new TextEncoder()
  const preparadas = entradas.map((e) => ({ nombre: codificador.encode(e.nombre), datos: e.datos, crc: crc32(e.datos) }))
  const local = preparadas.reduce((n, e) => n + 30 + e.nombre.length + e.datos.length, 0)
  const central = preparadas.reduce((n, e) => n + 46 + e.nombre.length, 0)
  const total = local + central + 22
  if (preparadas.length > MAX_ENTRADAS || total > MAX_BYTES) throw new Error('La exportación es demasiado grande para un solo archivo.')

  const salida = new Uint8Array(total)
  const vista = new DataView(salida.buffer)
  const hora = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | (fecha.getSeconds() >> 1)
  const dia = ((Math.max(fecha.getFullYear(), 1980) - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate()
  let p = 0
  const u16 = (v: number) => { vista.setUint16(p, v, true); p += 2 }
  const u32 = (v: number) => { vista.setUint32(p, v, true); p += 4 }
  const bytes = (b: Uint8Array) => { salida.set(b, p); p += b.length }
  /** Campos comunes a la cabecera local y a la central: versión, marca UTF-8, método, fecha, CRC, tamaños y longitud del nombre. */
  const comunes = (e: (typeof preparadas)[number]) => { u16(20); u16(0x0800); u16(0); u16(hora); u16(dia); u32(e.crc); u32(e.datos.length); u32(e.datos.length); u16(e.nombre.length); u16(0) }

  const posiciones: number[] = []
  for (const e of preparadas) { posiciones.push(p); u32(0x04034b50); comunes(e); bytes(e.nombre); bytes(e.datos) }
  const inicioCentral = p
  preparadas.forEach((e, i) => { u32(0x02014b50); u16(20); comunes(e); u16(0); u16(0); u16(0); u32(0); u32(posiciones[i]); bytes(e.nombre) })
  u32(0x06054b50); u16(0); u16(0); u16(preparadas.length); u16(preparadas.length); u32(central); u32(inicioCentral); u16(0)
  return salida
}

/** Lee un ZIP generado por `crearZip` y comprueba el CRC de cada entrada (usado por las pruebas). */
export function leerZip(zip: Uint8Array): Map<string, Uint8Array> {
  const vista = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const fin = zip.length - 22
  if (fin < 0 || vista.getUint32(fin, true) !== 0x06054b50) throw new Error('ZIP no válido.')
  const cuantas = vista.getUint16(fin + 10, true)
  let p = vista.getUint32(fin + 16, true)
  const decodificador = new TextDecoder()
  const salida = new Map<string, Uint8Array>()
  for (let i = 0; i < cuantas; i++) {
    if (vista.getUint32(p, true) !== 0x02014b50) throw new Error('Directorio central no válido.')
    const crc = vista.getUint32(p + 16, true), tam = vista.getUint32(p + 24, true), largo = vista.getUint16(p + 28, true), local = vista.getUint32(p + 42, true)
    const nombre = decodificador.decode(zip.subarray(p + 46, p + 46 + largo))
    const inicio = local + 30 + vista.getUint16(local + 26, true) + vista.getUint16(local + 28, true)
    const datos = zip.subarray(inicio, inicio + tam)
    if (crc32(datos) !== crc) throw new Error(`CRC incorrecto en ${nombre}.`)
    salida.set(nombre, datos)
    p += 46 + largo + vista.getUint16(p + 30, true) + vista.getUint16(p + 32, true)
  }
  return salida
}
