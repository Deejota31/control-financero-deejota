// Audita el HISTORIAL de Git (todas las ramas) en busca de secretos que alguna vez se hayan versionado, aunque ya no estén en el árbol actual.
// Solo lectura. Nunca imprime el valor encontrado: solo commit, archivo y regla. Uso: npm run audit:historial
// Es una primera barrera con las mismas reglas del escáner; NO sustituye a herramientas especializadas (gitleaks, trufflehog): ver docs/gate2.5/10_….
import { spawn, execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { PATRONES } from './lib/escaner-secretos.mjs'

const hallazgos = new Map()
let commit = '', archivo = '', lineas = 0, commits = 0
const alta = (regla) => { const k = `${commit.slice(0, 10)} ${archivo} (${regla})`; hallazgos.set(k, (hallazgos.get(k) ?? 0) + 1) }

// 1. Archivos sensibles que alguna vez se añadieron al repositorio
const sensibles = execFileSync('git', ['log', '--all', '--diff-filter=A', '--name-only', '--pretty=format:', '--', '.env', '.env.*', '*.pem', '*.key', '*.p12', 'service-account*.json'], { encoding: 'utf8' })
  .split('\n').filter((f) => f && f !== '.env.example')

// 2. Líneas añadidas en cualquier commit
const git = spawn('git', ['log', '--all', '-p', '--no-color', '--no-ext-diff', '--pretty=format:@@commit %H'], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: Infinity })
const rl = createInterface({ input: git.stdout, crlfDelay: Infinity })
for await (const l of rl) {
  if (l.startsWith('@@commit ')) { commit = l.slice(9); commits++; continue }
  if (l.startsWith('diff --git ')) { archivo = l.split(' b/').pop() ?? ''; continue }
  if (!l.startsWith('+') || l.startsWith('+++')) continue
  if (l.length > 4000) continue // binarios/minificados: fuera del alcance de un escáner de patrones
  lineas++
  for (const [re, nombre] of PATRONES) if (re.test(l)) alta(nombre)
}
await new Promise((r) => git.on('close', r))

console.log(`Historial revisado: ${commits} commits, ${lineas} líneas añadidas.`)
console.log(`${sensibles.length === 0 ? '✔' : '✘'} archivos sensibles añadidos alguna vez: ${sensibles.length}${sensibles.length ? ' → ' + [...new Set(sensibles)].join(', ') : ''}`)
console.log(`${hallazgos.size === 0 ? '✔' : '✘'} coincidencias de patrones de secretos en líneas añadidas: ${hallazgos.size}`)
for (const [k, n] of hallazgos) console.log(`   · ${k}${n > 1 ? ` ×${n}` : ''}`)
if (hallazgos.size || sensibles.length) {
  console.log('\nSi alguno es un secreto real: ROTARLO primero (reescribir el historial no basta: pudo copiarse), después limpiar con git filter-repo o BFG.')
  process.exit(1)
}
console.log('\nSin hallazgos con estas reglas. Complemente con gitleaks/trufflehog (docs/gate2.5/10_AUDITORIA_SECRETOS_Y_CONTROLES.md).')
