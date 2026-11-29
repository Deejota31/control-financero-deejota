import { describe, expect, it } from 'vitest'
import { crc32, crearZip, leerZip } from './zip'

const t = (s: string) => new TextEncoder().encode(s)

describe('zip', () => {
  it('calcula el CRC-32 estándar', () => {
    expect(crc32(t('123456789'))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array())).toBe(0)
  })
  it('conserva nombres (con acentos y carpetas), contenido binario y archivos vacíos', () => {
    const binario = new Uint8Array(70000).map((_, i) => i % 251)
    const leidas = leerZip(crearZip([{ nombre: 'datos.json', datos: t('{"a":1}') }, { nombre: 'comprobantes/año 1.pdf', datos: binario }, { nombre: 'vacío.txt', datos: new Uint8Array() }]))
    expect([...leidas.keys()]).toEqual(['datos.json', 'comprobantes/año 1.pdf', 'vacío.txt'])
    expect(new TextDecoder().decode(leidas.get('datos.json'))).toBe('{"a":1}')
    expect(leidas.get('comprobantes/año 1.pdf')).toEqual(binario)
    expect(leidas.get('vacío.txt')).toHaveLength(0)
  })
  it('rechaza rutas peligrosas y nombres repetidos', () => {
    for (const nombre of ['', '/etc/x', '../x', 'a/../b', 'a\\b']) expect(() => crearZip([{ nombre, datos: t('x') }])).toThrow()
    expect(() => crearZip([{ nombre: 'a', datos: t('1') }, { nombre: 'a', datos: t('2') }])).toThrow()
  })
  it('detecta un archivo dañado', () => {
    const zip = crearZip([{ nombre: 'a.txt', datos: t('hola') }])
    zip[30 + 'a.txt'.length] ^= 0xff
    expect(() => leerZip(zip)).toThrow(/CRC/)
  })
})
