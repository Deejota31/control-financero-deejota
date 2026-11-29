// Pruebas de la guardia de staging (sin red). Uso: node scripts/staging/probar-guardia.mjs
import assert from 'node:assert/strict'
import { ErrorDeGuardia, REF_PRODUCCION, exigirConfirmacion, exigirStaging, referenciaDeUrl } from './lib/guardia.mjs'

const REF = 'abcdefghijklmnopqrst'
const lanza = (fn) => { try { fn(); return false } catch (e) { return e instanceof ErrorDeGuardia } }
assert.equal(referenciaDeUrl(`https://${REF}.supabase.co`), REF)
assert.equal(referenciaDeUrl('https://ejemplo.com'), null)
assert.equal(exigirStaging(`https://${REF}.supabase.co`, { referenciasAutorizadas: [REF] }), REF)
assert.ok(lanza(() => exigirStaging(`https://${REF_PRODUCCION}.supabase.co`, { referenciasAutorizadas: [REF_PRODUCCION] })), 'producción siempre bloqueada, aunque esté en la lista')
assert.ok(lanza(() => exigirStaging(`https://${REF}.supabase.co`, { referenciasAutorizadas: [] })), 'sin lista blanca se niega')
assert.ok(lanza(() => exigirStaging(`https://zzzzzzzzzzzzzzzzzzzz.supabase.co`, { referenciasAutorizadas: [REF] })), 'otra referencia se niega')
assert.ok(lanza(() => exigirStaging('http://127.0.0.1:54321', { referenciasAutorizadas: [REF] })), 'local se niega')
assert.ok(lanza(() => exigirStaging('no es una url', { referenciasAutorizadas: [REF] })))
assert.ok(lanza(() => exigirConfirmacion({})), 'sin confirmación se niega')
assert.doesNotThrow(() => exigirConfirmacion({ CONFIRMO_STAGING: 'si-es-staging' }))
console.log('✔ guardia de staging: 10 comprobaciones superadas')
