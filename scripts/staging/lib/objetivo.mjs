// Destino de los scripts que MODIFICAN staging. Fail-closed:
//  · staging real: variables del proceso (las pone con-credenciales.ps1), referencia fija autorizada, nunca producción, confirmación explícita;
//  · ensayo: solo una base desechable local cuyo nombre empiece por «gd_» (nunca la base de desarrollo `postgres`).
import { spawnSync } from 'node:child_process'
import { exigirCliSoloLectura, entornoSinTokens } from './solo-lectura.mjs'
import { resolverDestino } from '../../lib/destino-auditoria.mjs'
import { estadoLocal, psqlRemoto, psqlRemotoSoloLectura, sanear } from '../../lib/io-destino.mjs'
import { ErrorDeGuardia } from './guardia.mjs'

/** Único proyecto remoto que estos scripts pueden modificar (deejota-staging). No es un secreto. */
export const REF_STAGING = 'livyghtwnlnbjbupxjrg'

export function resolverObjetivo(argv, env = process.env) {
  const ensayo = argv.find((a) => a.startsWith('--ensayo='))?.slice('--ensayo='.length)
  if (ensayo !== undefined) {
    if (!/^gd_[a-z0-9_]{1,40}$/.test(ensayo)) throw new ErrorDeGuardia('El ensayo solo admite una base desechable local con nombre «gd_…».')
    return crear({ ensayo: true, ref: null, urlSql: `postgresql://postgres:postgres@127.0.0.1:5432/${ensayo}`, urlCli: `postgresql://postgres:postgres@127.0.0.1:54322/${ensayo}` })
  }
  const D = resolverDestino('staging', env, { estadoLocal, psqlLocal: null, psqlRemoto })
  if (D.ref !== REF_STAGING) throw new ErrorDeGuardia(`Solo se permite modificar el proyecto ${REF_STAGING}.`)
  return crear({ ensayo: false, ref: D.ref, urlSql: env.STAGING_DB_URL, urlCli: env.STAGING_DB_URL, base: D.base, anon: D.anon, servicio: D.servicio })
}

function crear(o) {
  return {
    ...o,
    leer: (consulta) => psqlRemotoSoloLectura(o.urlSql, consulta),
    escribir: (consulta) => psqlRemoto(o.urlSql, consulta),
    sanear: (t) => sanear(t, o.urlSql),
  }
}

/** Invocaciones de la CLI permitidas para aplicar migraciones: `db push` con destino y directorio explícitos, en seco o aplicando. Nada más. */
export function exigirCliAplicar(args) {
  const [a, b, ...resto] = args
  const permitidas = new Set(['--db-url', '--workdir', '--skip-vault', '--output-format', '--dry-run', '--yes'])
  const opciones = resto.filter((x) => x.startsWith('--'))
  if (a !== 'db' || b !== 'push' || opciones.some((x) => !permitidas.has(x))) throw new ErrorDeGuardia('Invocación de la CLI no permitida.')
  if (!args.includes('--db-url') || !args.includes('--workdir')) throw new ErrorDeGuardia('La CLI exige destino explícito (--db-url) y directorio temporal (--workdir).')
  if (args.includes('--dry-run') === args.includes('--yes')) throw new ErrorDeGuardia('Exactamente una de --dry-run o --yes.')
  return args
}

export function cli(args) {
  const validar = args[0] === 'migration' ? exigirCliSoloLectura : exigirCliAplicar
  return spawnSync(process.execPath, ['node_modules/supabase/dist/supabase.js', ...validar(args)], { encoding: 'utf8', maxBuffer: 1 << 26, env: entornoSinTokens(process.env) })
}
