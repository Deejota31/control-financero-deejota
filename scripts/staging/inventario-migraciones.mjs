// Inventario de migraciones SOLO LOCAL (lee supabase/migrations; no se conecta a nada). Para cada archivo: huella SHA-256, tamaño, objetos que crea/altera y
// señales de riesgo (sentencias destructivas, dependencias de plataforma). Sirve para comparar, en staging, el historial REAL contra lo que hay en el repositorio.
// Uso: node scripts/staging/inventario-migraciones.mjs [--json]      (con --json imprime solo el JSON)
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const DIR = 'supabase/migrations'
// Última migración que consta como aplicada en PRODUCCIÓN por confirmación de la persona responsable (el resto NO se asume aplicado).
const ULTIMA_CONFIRMADA_EN_PRODUCCION = '20261118000001'
const GRUPOS = [
  ['base', (v) => v <= '20261118000001'],
  ['fondos multimoneda (PR #6)', (v) => v >= '20261119000001' && v <= '20261119000005'],
  ['Gate 1', (v) => v === '20261120000001'],
  ['Gate 2', (v) => v >= '20261120000002'],
]
// Dependencias que el repositorio no puede deducir solo (plataforma o funciones externas)
const NOTAS = {
  '20261120000001': 'Solo recorta privilegios. Ajusta privilegios por defecto del rol postgres en public. No depende de otras migraciones nuevas.',
  '20261120000002': 'Requiere la Edge Function validate-upload desplegada ANTES de usar comprobantes nuevos. Crea disparador sobre storage.objects (verificar permiso en staging). Toma una instantánea de los comprobantes históricos al aplicarse. Depende de la política/función de Storage de 20261026000006.',
  '20261120000003': 'Depende de 20261120000002 (objeto_validado y ruta_reservada). Crea disparador sobre auth.identities y función de gancho (verificar permisos y configuración del gancho en staging). Marca las cuentas existentes con onboarding completado.',
  '20261119000001': 'Altera tablas financieras (moneda en fondos). Requiere 20261118000001 aplicada.',
}

const archivos = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()
const filas = archivos.map((f) => {
  const sql = readFileSync(`${DIR}/${f}`, 'utf8')
  const v = f.slice(0, 14)
  const crea = [...sql.matchAll(/create\s+(?:or\s+replace\s+)?(table|function|trigger|policy|view|index|type|extension)\s+(?:if\s+not\s+exists\s+)?([\w."]+)/gi)].map((m) => `${m[1].toLowerCase()} ${m[2]}`)
  const destructivo = [...sql.matchAll(/\b(drop\s+table|drop\s+column|truncate|delete\s+from|alter\s+column\s+[\w"]+\s+type|drop\s+policy|drop\s+trigger|drop\s+function)\b/gi)].map((m) => m[1].toLowerCase().replace(/\s+/g, ' '))
  const plataforma = [...sql.matchAll(/\b(storage\.objects|storage\.buckets|auth\.identities|auth\.users|supabase_auth_admin)\b/g)].map((m) => m[1])
  return {
    version: v,
    archivo: f,
    sha256: createHash('sha256').update(sql).digest('hex'),
    bytes: Buffer.byteLength(sql),
    grupo: GRUPOS.find(([, fn]) => fn(v))?.[0] ?? '?',
    confirmadaEnProduccion: v <= ULTIMA_CONFIRMADA_EN_PRODUCCION,
    crea: [...new Set(crea)].slice(0, 12),
    sentenciasDestructivas: [...new Set(destructivo)],
    tocaPlataforma: [...new Set(plataforma)],
    nota: NOTAS[v] ?? '',
  }
})

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ultimaConfirmadaEnProduccion: ULTIMA_CONFIRMADA_EN_PRODUCCION, total: filas.length, migraciones: filas }, null, 2))
} else {
  console.log(`Migraciones en el repositorio: ${filas.length}. Confirmadas en producción por el responsable: hasta ${ULTIMA_CONFIRMADA_EN_PRODUCCION} (las demás NO se asumen aplicadas).\n`)
  for (const g of ['base', 'fondos multimoneda (PR #6)', 'Gate 1', 'Gate 2']) {
    const del = filas.filter((x) => x.grupo === g)
    console.log(`== ${g} (${del.length}) ==`)
    for (const x of del) {
      console.log(`${x.version} ${x.archivo.slice(15)}  sha256=${x.sha256.slice(0, 12)}${x.confirmadaEnProduccion ? '' : '  [PENDIENTE]'}`)
      if (x.sentenciasDestructivas.length) console.log(`   ⚠ sentencias a revisar: ${x.sentenciasDestructivas.join(', ')}`)
      if (x.tocaPlataforma.length) console.log(`   ⚙ toca plataforma: ${x.tocaPlataforma.join(', ')}`)
      if (x.nota) console.log(`   ℹ ${x.nota}`)
    }
    console.log('')
  }
  const pend = filas.filter((x) => !x.confirmadaEnProduccion)
  console.log(`Pendientes de aplicar en producción: ${pend.length} → ${pend.map((x) => x.version).join(', ')}`)
}
