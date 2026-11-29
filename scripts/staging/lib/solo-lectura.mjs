// Defensa en profundidad para los pasos de SOLO LECTURA (P0): toda consulta SQL pasa por aquí antes de enviarse. Niega por defecto.
// Acepta únicamente UNA sentencia que empiece por SELECT o WITH y que no contenga verbos de escritura, de definición, de permisos ni de control.
const PROHIBIDAS = /\b(insert|update|delete|drop|create|alter|truncate|grant|revoke|copy|call|do|vacuum|reindex|cluster|comment|set|reset|execute|perform|lock|listen|notify|refresh|merge|import|security|reassign|discard|prepare|deallocate|begin|commit|rollback|savepoint)\b/i

export class ErrorSoloLectura extends Error {}

export function exigirSoloLectura(consulta) {
  const limpia = String(consulta).replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/'(?:[^']|'')*'/g, "''").trim().replace(/;\s*$/, '')
  if (!/^(select|with)\b/i.test(limpia)) throw new ErrorSoloLectura('Solo se permiten consultas SELECT/WITH.')
  if (limpia.includes(';')) throw new ErrorSoloLectura('Solo se permite una sentencia por consulta.')
  const m = PROHIBIDAS.exec(limpia)
  if (m) throw new ErrorSoloLectura(`Palabra no permitida en una consulta de solo lectura: ${m[1].toLowerCase()}.`)
  return consulta
}

/**
 * Lista blanca de invocaciones de la CLI de Supabase permitidas en P0: SOLO `migration list` y `db push --dry-run`, siempre con destino explícito
 * (`--db-url`) y directorio de trabajo temporal (`--workdir`); nunca el enlace del repositorio ni opciones que apliquen, reparen o siembren.
 */
export function exigirCliSoloLectura(args) {
  const [a, b] = args
  const lista = a === 'migration' && b === 'list'
  const seco = a === 'db' && b === 'push' && args.includes('--dry-run')
  if (!lista && !seco) throw new ErrorSoloLectura('Comando de la CLI no permitido en P0 (solo «migration list» y «db push --dry-run»).')
  for (const p of ['--linked', '--local', '--project-ref', '--include-all', '--include-seed', '--include-roles', 'repair', 'up', 'down', 'reset', 'squash', 'fetch']) {
    if (args.includes(p)) throw new ErrorSoloLectura(`Opción no permitida en P0: ${p}.`)
  }
  if (!args.includes('--db-url') || !args.includes('--workdir')) throw new ErrorSoloLectura('La CLI exige destino explícito (--db-url) y directorio temporal (--workdir).')
  return args
}

/** Entorno mínimo para procesos secundarios: sin tokens de administración ni contraseñas de CLI heredadas. */
export function entornoSinTokens(env) {
  const { SUPABASE_ACCESS_TOKEN: _t, SUPABASE_DB_PASSWORD: _p, SUPABASE_SERVICE_ROLE_KEY: _s, STAGING_SERVICE_KEY: _k, ...resto } = env
  return resto
}

/** Falla si un texto destinado a un informe contiene alguno de los secretos o una cadena de conexión con credenciales. */
export function exigirSinSecretos(texto, secretos = []) {
  if (/postgres(?:ql)?:\/\/[^\s'"]*:[^\s'"@]+@/i.test(texto)) throw new ErrorSoloLectura('El informe contendría una cadena de conexión con credenciales.')
  for (const s of secretos) if (s && String(s).length >= 6 && texto.includes(String(s))) throw new ErrorSoloLectura('El informe contendría un valor secreto.')
  return texto
}

/**
 * Lista de migraciones que devolvió `db push --dry-run --output-format json`. `null` si la salida no se puede interpretar (quien llama debe fallar,
 * nunca suponer «0 migraciones»). El formato se pide SIEMPRE explícitamente: sin él, la CLI responde texto en una terminal normal y JSON a un agente.
 */
export function migracionesDelDryRun(stdout) {
  const linea = String(stdout ?? '').split('\n').map((l) => l.trim()).find((l) => l.startsWith('{') && l.includes('"migrations"'))
  if (!linea) return null
  try { const m = JSON.parse(linea).migrations; return Array.isArray(m) ? m : null } catch { return null }
}
