// Ejecución real de SQL y lectura del estado local para scripts de auditoría/siembra. Estas funciones SÍ ejecutan comandos: solo se importan desde
// scripts protegidos por `resolverDestino`.
// Credenciales remotas: la cadena de conexión se descompone en variables PG* del PROCESO HIJO (PGHOST, PGUSER, PGPASSWORD…). Nunca viaja como argumento
// de proceso (ni en `psql` ni en `docker exec`), así que no aparece en la línea de comandos, ni en los mensajes de error de Node, ni en los informes.
import { execFileSync } from 'node:child_process'

const CONTENEDOR = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_control-financero-deejota'

export const psqlLocal = (consulta) =>
  execFileSync('docker', ['exec', CONTENEDOR, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', consulta], { encoding: 'utf8' }).trim()

/** Variables PG* a partir de una cadena de conexión (la contraseña se decodifica; no se imprime nunca). */
export function variablesPg(urlBd) {
  const u = new URL(urlBd)
  return {
    PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, '')) || 'postgres', PGSSLMODE: /^(127\.0\.0\.1|localhost)$/.test(u.hostname) ? 'prefer' : 'require',
  }
}

/** Enmascara cualquier cadena de conexión y la contraseña conocida en un texto (mensajes de error, salidas). */
export function sanear(texto, urlBd = '') {
  let t = String(texto ?? '').replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://***')
    .replace(/(?:sb_secret_|sb_publishable_|sbp_)[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_.-]+/g, '***')
  try {
    const pw = decodeURIComponent(new URL(urlBd).password)
    if (pw.length >= 4) t = t.split(pw).join('***')
  } catch { /* sin contraseña que enmascarar */ }
  return t
}

function ejecutarPsql(urlBd, consultas, { soloLectura }) {
  const pg = variablesPg(urlBd)
  // Solo lectura impuesta por el SERVIDOR (no solo por el filtro del script): la sesión nace en modo de transacciones de solo lectura.
  const cs = soloLectura ? ['set default_transaction_read_only = on', ...consultas] : consultas
  const args = ['-q', '-At', '-v', 'ON_ERROR_STOP=1', ...cs.flatMap((c) => ['-c', c])]
  const entorno = { ...process.env, ...pg }
  let hayPsql = true
  try { execFileSync('psql', ['--version'], { stdio: 'ignore' }) } catch (e) { if (e.code === 'ENOENT') hayPsql = false; else throw e }
  try {
    return (hayPsql
      ? execFileSync('psql', args, { encoding: 'utf8', env: entorno, stdio: ['ignore', 'pipe', 'pipe'] })
      : execFileSync('docker', ['exec', ...Object.keys(pg).flatMap((k) => ['-e', k]), CONTENEDOR, 'psql', ...args], { encoding: 'utf8', env: entorno, stdio: ['ignore', 'pipe', 'pipe'] })).trim()
  } catch (e) {
    // El mensaje original de Node incluye la línea de comandos: se sustituye por uno saneado.
    throw new Error(`Falló la consulta SQL remota (código ${e.status ?? '?'}): ${sanear(e.stderr, urlBd).trim().split('\n')[0] || 'sin detalle'}`)
  }
}

/** Remoto con escritura permitida (siembra/auditoría de staging, tras la guardia). */
export const psqlRemoto = (urlBd, consulta) => ejecutarPsql(urlBd, [consulta], { soloLectura: false })
/** Remoto de SOLO LECTURA impuesto por el servidor (P0). Una sentencia de escritura falla aunque el filtro del script no la detectara. */
export const psqlRemotoSoloLectura = (urlBd, consulta) => ejecutarPsql(urlBd, [consulta], { soloLectura: true })

/** SQL remoto que contiene un secreto: viaja por la entrada estándar (no como argumento) y los errores se sanean. */
export function psqlRemotoPorEntrada(urlBd, sql) {
  const pg = variablesPg(urlBd)
  const args = ['-q', '-At', '-v', 'ON_ERROR_STOP=1']
  const opciones = { encoding: 'utf8', env: { ...process.env, ...pg }, input: sql, stdio: ['pipe', 'pipe', 'pipe'] }
  let hayPsql = true
  try { execFileSync('psql', ['--version'], { stdio: 'ignore' }) } catch (e) { if (e.code === 'ENOENT') hayPsql = false; else throw e }
  try {
    return (hayPsql ? execFileSync('psql', args, opciones) : execFileSync('docker', ['exec', '-i', ...Object.keys(pg).flatMap((k) => ['-e', k]), CONTENEDOR, 'psql', ...args], opciones)).trim()
  } catch (e) {
    throw new Error(`Falló el SQL remoto (código ${e.status ?? '?'}): ${sanear(e.stderr, urlBd).trim().split('\n')[0] || 'sin detalle'}`)
  }
}

export const estadoLocal = () => Object.fromEntries(
  execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'ignore'] })
    .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]),
)
