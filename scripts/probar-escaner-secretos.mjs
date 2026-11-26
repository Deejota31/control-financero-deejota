// Pruebas del escáner de secretos (reglas de `npm run verify:security`). Uso: npm run test:escaner
// Las muestras de claves se ARMAN en tiempo de ejecución: este archivo también lo revisa el escáner y no debe contener valores incrustados.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { archivosARevisar, escanear } from './lib/escaner-secretos.mjs'

let n = 0
const prueba = (nombre, fn) => { fn(); n++; console.log(`✔ ${nombre}`) }
const unir = (...p) => p.join('')
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwtFalso = (rol) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: rol, iss: 'supabase-demo', exp: 1983812996 })}.firmaDePruebaFirmaDePrueba12`
const JWT = unir('ey', jwtFalso('service_role').slice(2)) // el encabezado ya empieza con eyJ
const SECRETA = unir('sb_', 'secret_', 'AbCdEfGhIjKlMnOpQrSt')
// «¤» se inserta dentro de las muestras para que el escáner no las vea al revisar este archivo; se retira antes de probarlas.
const quitar = (t) => t.replaceAll('¤', '')
const limpio = (t, ruta = 'scripts/x.mjs') => escanear(quitar(t), ruta).length === 0
const marca = (t, ruta = 'scripts/x.mjs') => escanear(quitar(t), ruta).length > 0

// 1. Referencias legítimas al rol (no deben marcarse)
prueba('permite GRANT/REVOKE al rol service_role en migraciones', () => {
  assert.ok(limpio('grant execute on function public.purgar() to service_role;\nrevoke all on public.t from anon, authenticated, service_role;', 'supabase/migrations/1.sql'))
})
prueba('permite políticas y comentarios que nombran service_role', () => {
  assert.ok(limpio("create policy p on public.t for all to service_role using (true);\n-- solo service_role puede escribir", 'supabase/migrations/2.sql'))
  assert.ok(limpio("if (rol === 'service_role') throw new Error('rechazado')", 'src/lib/env.ts'))
})
prueba('permite leer la clave de servicio desde el entorno del proceso (scripts y funciones)', () => {
  assert.ok(limpio("const clave = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''", 'scripts/y.mjs'))
  assert.ok(limpio("const clave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')", 'supabase/functions/f/index.ts'))
})

// 2. Claves incrustadas
prueba('detecta un JWT de clave de servicio incrustado', () => { assert.ok(marca(`const k = '${JWT}'`)) })
prueba('detecta una clave sb_secret incrustada', () => { assert.ok(marca(`const k = "${SECRETA}"`)) })
prueba('detecta un JWT dentro de una migración SQL', () => { assert.ok(marca(`select '${JWT}';`, 'supabase/migrations/9.sql')) })

// 3. Asignaciones inseguras de credenciales
prueba('detecta un valor literal asignado a service_role o a SERVICE_ROLE_KEY', () => {
  assert.ok(marca("const service¤_role = 'valorLiteralDeLaClave1234'"))
  assert.ok(marca('SUPABASE_SERVICE¤_ROLE_KEY="valorLiteralDeLaClave1234"'))
  assert.ok(marca("headers: { apikey: '" + JWT + "' }"))
  assert.ok(marca(`headers: { Authorization: 'Bearer ${SECRETA}' }`))
})
prueba('detecta secretos de proveedores y contraseñas con valor literal', () => {
  assert.ok(marca("client¤_secret: 'GOCSPX-valorLiteral123456'"))
  assert.ok(marca('SMTP¤_PASSWORD = "contrasenaLarga12345"'))
  assert.ok(marca('DATABASE_URL=postgresql¤://postgres:contrasenaReal99@db.proyectoremoto.supabase.co:5432/postgres', 'netlify.toml'))
})
prueba('no marca la cadena de conexión local de desarrollo', () => {
  assert.ok(limpio('postgresql://postgres:postgres@127.0.0.1:54322/postgres'))
})

prueba('una cadena armada con variables es una plantilla; con contraseña literal sí se marca; se revisan los .ps1', () => {
  assert.ok(limpio('$u = "postgresql¤://postgres.$($ref):$([uri]::EscapeDataString($p))@$($h):5432/postgres"', 'scripts/x.ps1'))
  assert.ok(limpio('const u = `postgresql¤://postgres:${clave}@host.remoto.co:5432/db`'))
  assert.ok(marca('$u = "postgresql¤://postgres.abc:ContrasenaLiteral9@aws-0.pooler.supabase.com:5432/postgres"', 'scripts/x.ps1'))
  const lista = ['scripts/staging/con-credenciales.ps1', 'e2e-staging/recorrido.spec.ts']
  assert.deepEqual(archivosARevisar(lista), lista)
})

// 4. Secretos en variables VITE_* (se publican en el navegador)
prueba('detecta secretos colocados en variables VITE_*', () => {
  for (const nombre of ['VITE_SUPABASE_SERV¤ICE_ROLE_KEY', 'VITE_GOOGLE_CLIENT_SEC¤RET', 'VITE_SM¤TP_PASSWORD', 'VITE_PRIV¤ATE_KEY', 'VITE_API_TO¤KEN']) {
    assert.ok(marca(`${nombre}=lo-que-sea`, '.env.example'), nombre)
    assert.ok(marca(`${nombre} = "x"`, 'netlify.toml'), nombre)
  }
})
prueba('permite las variables VITE_* públicas', () => {
  assert.ok(limpio('VITE_APP_ENV=staging\nVITE_SUPABASE_URL=https://x.supabase.co\nVITE_SUPABASE_ANON_KEY=\nVITE_EXPECTED_SUPABASE_REF=\nVITE_OAUTH_PROVIDERS=', '.env.example'))
})

// 5. Exposición accidental en el código del navegador
prueba('detecta que el código de src/ lea una clave privilegiada', () => {
  assert.ok(marca("const k = import.meta.env.SUPABASE_SERVICE_ROLE_KEY", 'src/lib/supabase.ts'))
  assert.ok(marca('const k = process.env.ALGO', 'src/lib/x.ts'))
})
prueba('esas reglas de src/ no se aplican a scripts ni a las pruebas del front', () => {
  assert.ok(limpio('const k = process.env.SUPABASE_SERVICE_ROLE_KEY', 'scripts/z.mjs'))
  assert.ok(limpio('const k = process.env.X', 'src/lib/env.test.ts'))
})

// 6. El escáner no ignora archivos arbitrariamente
prueba('la lista de archivos revisados incluye migraciones, funciones, scripts, pruebas y configuración', () => {
  const lista = [
    'supabase/migrations/20261120000002_validacion_archivos.sql', 'supabase/functions/validate-upload/index.ts', 'supabase/config.toml',
    'scripts/verificar-seguridad.mjs', 'scripts/verificar-instalacion.mjs', 'scripts/auditar-aislamiento.mjs', 'scripts/lib/escaner-secretos.mjs',
    'scripts/staging/lib/guardia.mjs', 'e2e/configuracion.spec.ts', 'src/lib/env.ts', 'netlify.toml', '.env.example', 'docs/gate2.5/env.staging.example',
  ]
  assert.deepEqual(archivosARevisar(lista), lista)
})
prueba('no se excluye ningún archivo por nombre (ni el propio escáner ni sus pruebas)', () => {
  const lista = ['scripts/verificar-seguridad.mjs', 'scripts/probar-escaner-secretos.mjs', 'scripts/verificar-publicacion.mjs', 'e2e/configuracion.spec.ts']
  assert.equal(archivosARevisar(lista).length, lista.length)
})
prueba('el escáner de verdad revisa el repositorio versionado y no halla secretos', () => {
  if (!existsSync('.git')) return
  const versionados = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(f))
  assert.ok(archivosARevisar(versionados).some((f) => f.startsWith('supabase/migrations/')))
  assert.ok(archivosARevisar(versionados).some((f) => f.startsWith('scripts/')))
})
prueba('un secreto en cualquiera de esas rutas se detecta (migración, script, función, prueba)', () => {
  for (const ruta of ['supabase/migrations/x.sql', 'scripts/x.mjs', 'supabase/functions/f/index.ts', 'e2e/x.spec.ts', 'scripts/verificar-seguridad.mjs']) {
    assert.ok(marca(`const k = '${JWT}'`, ruta), ruta)
  }
})

console.log(`\n${n} pruebas del escáner de secretos superadas.`)
