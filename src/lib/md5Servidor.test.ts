import { createHash, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { md5Hex } from '../../supabase/functions/_shared/md5'

describe('md5Hex (comprobación del eTag en la Edge Function)', () => {
  it('coincide con los vectores de la RFC 1321', () => {
    const enc = (s: string) => new TextEncoder().encode(s)
    expect(md5Hex(enc(''))).toBe('d41d8cd98f00b204e9800998ecf8427e')
    expect(md5Hex(enc('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(md5Hex(enc('message digest'))).toBe('f96b697d7cb7938d525a2f31aaf161d0')
  })
  it('coincide con la implementación de Node para tamaños en los bordes de bloque y archivos grandes', () => {
    for (const n of [1, 55, 56, 63, 64, 65, 119, 120, 1000, 5 * 1024 * 1024]) {
      const datos = new Uint8Array(randomBytes(n))
      expect(md5Hex(datos), `${n} bytes`).toBe(createHash('md5').update(datos).digest('hex'))
    }
  })
})
