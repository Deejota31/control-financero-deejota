// Ejecución real de SQL y lectura del estado local para scripts de auditoría/siembra. La cadena de conexión remota viaja por variable de entorno
// (PGURL), nunca como argumento de proceso. Estas funciones SÍ ejecutan comandos: solo se importan desde scripts protegidos por `resolverDestino`.
import { execFileSync } from 'node:child_process'

const CONTENEDOR = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_control-financero-deejota'

export const psqlLocal = (consulta) =>
  execFileSync('docker', ['exec', CONTENEDOR, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', consulta], { encoding: 'utf8' }).trim()

// Remoto: psql del equipo si existe; si no, el cliente del contenedor local.
export const psqlRemoto = (urlBd, consulta) => {
  const entorno = { ...process.env, PGURL: urlBd }
  try {
    execFileSync('psql', ['--version'], { stdio: 'ignore' })
    return execFileSync('psql', [urlBd, '-v', 'ON_ERROR_STOP=1', '-At', '-c', consulta], { encoding: 'utf8', env: entorno }).trim()
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return execFileSync('docker', ['exec', '-e', 'PGURL', CONTENEDOR, 'sh', '-c', 'psql "$PGURL" -v ON_ERROR_STOP=1 -At -c "$0"', consulta], { encoding: 'utf8', env: entorno }).trim()
}

export const estadoLocal = () => Object.fromEntries(
  execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'ignore'] })
    .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]),
)
