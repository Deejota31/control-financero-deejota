import { describe, expect, it } from 'vitest'
import { validarArchivo, type TipoArchivo } from '../../supabase/functions/_shared/archivos'

const MAX = 5 * 1048576
const TODOS: TipoArchivo[] = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const enc = (s: string) => new TextEncoder().encode(s)
const unir = (...p: number[][]) => Uint8Array.from(p.flat())

const pdf = enc('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')
const jpeg = unir([0xff, 0xd8, 0xff, 0xe0], [0, 16, 1, 2, 3], [0xff, 0xda], [9, 9, 9, 9], [0xff, 0xd9])
const png = unir([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])
function webp(): Uint8Array {
  const cuerpo = [...enc('WEBPVP8L'), 0, 0, 0, 0]
  const b = new Uint8Array(8 + cuerpo.length)
  b.set(enc('RIFF'), 0)
  new DataView(b.buffer).setUint32(4, cuerpo.length, true)
  b.set(cuerpo, 8)
  return b
}

describe('validarArchivo (servidor)', () => {
  it('acepta un PDF y una imagen válidos', () => {
    expect(validarArchivo(pdf, 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toEqual({ ok: true, mime: 'application/pdf' })
    expect(validarArchivo(jpeg, 'image/jpeg', 'a/b/1.jpg', MAX, TODOS)).toEqual({ ok: true, mime: 'image/jpeg' })
    expect(validarArchivo(png, 'image/png', 'a/b/1.png', MAX, TODOS)).toEqual({ ok: true, mime: 'image/png' })
    expect(validarArchivo(webp(), 'image/webp', 'a/b/1.webp', MAX, TODOS)).toEqual({ ok: true, mime: 'image/webp' })
  })
  it('acepta PDF e imágenes grandes (hasta el máximo) y sigue detectando contenido activo al final', () => {
    const grande = (cola: string, bytes = MAX) => {
      const b = new Uint8Array(bytes).fill(0x41)
      b.set(enc('%PDF-1.4\n'), 0)
      b.set(enc(cola), b.length - cola.length)
      return b
    }
    for (const tam of [300 * 1024, 1048576, MAX]) expect(validarArchivo(grande('\n%%EOF', tam), 'application/pdf', 'a/b/1.pdf', MAX, TODOS), String(tam)).toEqual({ ok: true, mime: 'application/pdf' })
    expect(validarArchivo(grande('/JavaScript\n%%EOF'), 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'contenido_activo' })
    // La marca partida justo entre dos tramos de lectura también se detecta
    const partido = grande('\n%%EOF')
    partido.set(enc('/JavaScript '), 0x8000 - 4)
    expect(validarArchivo(partido, 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'contenido_activo' })
    const foto = new Uint8Array(2 * 1048576).fill(9)
    foto.set(jpeg.subarray(0, jpeg.length - 2), 0)
    foto.set([0xff, 0xd9], foto.length - 2)
    expect(validarArchivo(foto, 'image/jpeg', 'a/b/1.jpg', MAX, TODOS)).toEqual({ ok: true, mime: 'image/jpeg' })
  })
  it('rechaza HTML y SVG disfrazados de PDF o imagen', () => {
    expect(validarArchivo(enc('<html><script>alert(1)</script></html>'), 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'tipo' })
    expect(validarArchivo(enc('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'image/png', 'a/b/1.png', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'tipo' })
  })
  it('rechaza una extensión que no corresponde al contenido', () => {
    expect(validarArchivo(pdf, 'application/pdf', 'a/b/1.png', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'extension' })
    expect(validarArchivo(pdf, 'application/pdf', 'a/b/1', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'extension' })
  })
  it('rechaza un tipo MIME falsificado', () => {
    expect(validarArchivo(pdf, 'image/png', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'mime' })
    expect(validarArchivo(jpeg, 'application/pdf', 'a/b/1.jpg', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'mime' })
  })
  it('rechaza archivos vacíos y excesivamente grandes', () => {
    expect(validarArchivo(new Uint8Array(), 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'vacio' })
    const grande = new Uint8Array(MAX + 1)
    grande.set(pdf, 0)
    expect(validarArchivo(grande, 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'tamano' })
  })
  it('rechaza archivos corruptos o truncados', () => {
    expect(validarArchivo(jpeg.subarray(0, jpeg.length - 2), 'image/jpeg', 'a/b/1.jpg', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'corrupto' })
    expect(validarArchivo(png.subarray(0, 20), 'image/png', 'a/b/1.png', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'corrupto' })
    expect(validarArchivo(webp().subarray(0, 14), 'image/webp', 'a/b/1.webp', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'corrupto' })
    expect(validarArchivo(enc('%PDF-1.4\n1 0 obj<<>>'), 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'corrupto' })
  })
  it('rechaza un PDF con JavaScript y un PDF donde solo se permiten imágenes', () => {
    expect(validarArchivo(enc('%PDF-1.4\n<</S/JavaScript/JS(app.alert(1))>>\n%%EOF'), 'application/pdf', 'a/b/1.pdf', MAX, TODOS)).toMatchObject({ ok: false, motivo: 'contenido_activo' })
    expect(validarArchivo(pdf, 'application/pdf', 'a/b/1.pdf', MAX, ['image/png'])).toMatchObject({ ok: false, motivo: 'tipo' })
  })
})
