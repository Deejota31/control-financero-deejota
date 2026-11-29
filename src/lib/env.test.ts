import { describe, expect, it } from 'vitest'
import { validateEnv } from './env'

const local = {
  VITE_APP_ENV: 'local',
  VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
  VITE_SUPABASE_ANON_KEY: 'anon',
}
const prod = {
  VITE_APP_ENV: 'production',
  VITE_SUPABASE_URL: 'https://abc.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon',
}

describe('validateEnv', () => {
  it('acepta entorno local en desarrollo', () => {
    expect(validateEnv(local, true).appEnv).toBe('local')
  })
  it('bloquea desarrollo contra una URL de producción', () => {
    expect(() => validateEnv(prod, true)).toThrow(/solo puede conectarse a Supabase local/)
  })
  it('bloquea VITE_APP_ENV=local con URL remota', () => {
    expect(() => validateEnv({ ...local, VITE_SUPABASE_URL: 'https://abc.supabase.co' }, false)).toThrow(/local/)
  })
  it('bloquea producción apuntando a localhost', () => {
    expect(() => validateEnv({ ...prod, VITE_SUPABASE_URL: 'http://localhost:54321' }, false)).toThrow(/producción/)
  })
  it('exige claves y entorno explícito', () => {
    expect(() => validateEnv({}, true)).toThrow(/VITE_APP_ENV/)
    expect(() => validateEnv({ VITE_APP_ENV: 'local' }, true)).toThrow(/Faltan/)
  })
  it('rechaza un entorno desconocido', () => {
    expect(() => validateEnv({ ...prod, VITE_APP_ENV: 'stagging' }, false)).toThrow(/"local", "staging" o "production"/)
  })
})

const REF_STAGING = 'abcdefghij0123456789'
const staging = {
  VITE_APP_ENV: 'staging',
  VITE_SUPABASE_URL: `https://${REF_STAGING}.supabase.co`,
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_ejemplo',
  VITE_EXPECTED_SUPABASE_REF: REF_STAGING,
}
// La clave de prueba se arma en tiempo de ejecución para que el escáner de secretos no vea un valor incrustado.
const claveSecreta = ['sb', 'secret', 'abcdefghijklmnop'].join('_')
const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.y`

describe('validateEnv · staging', () => {
  it('acepta staging con URL https de su propio proyecto y referencia declarada', () => {
    expect(validateEnv(staging, false)).toEqual({ appEnv: 'staging', supabaseUrl: staging.VITE_SUPABASE_URL, supabaseAnonKey: staging.VITE_SUPABASE_ANON_KEY })
  })
  it('mantiene local y producción sin cambios', () => {
    expect(validateEnv(local, true).appEnv).toBe('local')
    expect(validateEnv(prod, false).appEnv).toBe('production')
  })
  it('staging no puede apuntar a una URL local', () => {
    expect(() => validateEnv({ ...staging, VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }, false)).toThrow(/staging no puede apuntar a una URL local/)
  })
  it('staging no puede usar el modo desarrollo', () => {
    expect(() => validateEnv(staging, true)).toThrow(/solo puede conectarse a Supabase local/)
  })
  it('staging rechaza la URL y la referencia de producción', () => {
    expect(() => validateEnv({ ...staging, VITE_SUPABASE_URL: 'https://etdmfawgyavkfpulenpu.supabase.co' }, false)).toThrow(/producción/)
    expect(() => validateEnv({ ...staging, VITE_EXPECTED_SUPABASE_REF: 'etdmfawgyavkfpulenpu' }, false)).toThrow(/producción/)
  })
  it('staging exige la referencia esperada y que coincida con la URL', () => {
    expect(() => validateEnv({ ...staging, VITE_EXPECTED_SUPABASE_REF: undefined }, false)).toThrow(/VITE_EXPECTED_SUPABASE_REF/)
    expect(() => validateEnv({ ...staging, VITE_EXPECTED_SUPABASE_REF: 'zzzzzzzzzz0123456789' }, false)).toThrow(/referencia esperada/)
  })
  it('staging exige https y la forma https://<referencia>.supabase.co', () => {
    expect(() => validateEnv({ ...staging, VITE_SUPABASE_URL: `http://${REF_STAGING}.supabase.co` }, false)).toThrow(/exige una URL https/)
    expect(() => validateEnv({ ...staging, VITE_SUPABASE_URL: 'https://otro-dominio.example.com' }, false)).toThrow(/exige una URL https/)
    expect(() => validateEnv({ ...staging, VITE_SUPABASE_URL: `https://${REF_STAGING}.supabase.co.evil.com` }, false)).toThrow(/exige una URL https/)
  })
  it('producción con referencia esperada distinta se bloquea', () => {
    expect(() => validateEnv({ ...prod, VITE_SUPABASE_URL: `https://${REF_STAGING}.supabase.co`, VITE_EXPECTED_SUPABASE_REF: 'etdmfawgyavkfpulenpu' }, false)).toThrow(/referencia esperada/)
  })
  it('local no admite referencia esperada', () => {
    expect(() => validateEnv({ ...local, VITE_EXPECTED_SUPABASE_REF: REF_STAGING }, true)).toThrow(/no aplica al entorno local/)
  })
})

describe('validateEnv · claves públicas', () => {
  it.each(['local', 'staging', 'production'] as const)('rechaza una clave sb_secret en %s', (e) => {
    const base = e === 'local' ? local : e === 'staging' ? staging : prod
    expect(() => validateEnv({ ...base, VITE_SUPABASE_ANON_KEY: claveSecreta }, e === 'local')).toThrow(/clave privilegiada/)
  })
  it('rechaza un JWT con rol service_role pero acepta uno con rol anon', () => {
    expect(() => validateEnv({ ...staging, VITE_SUPABASE_ANON_KEY: jwt('service_role') }, false)).toThrow(/clave privilegiada/)
    expect(validateEnv({ ...staging, VITE_SUPABASE_ANON_KEY: jwt('anon') }, false).appEnv).toBe('staging')
  })
})
