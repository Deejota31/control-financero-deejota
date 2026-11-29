// Reglas del escáner de secretos de `npm run verify:security`, separadas para poder probarlas (scripts/probar-escaner-secretos.mjs).
// Principio: se busca el SECRETO (un valor incrustado, una asignación, una exposición), no el NOMBRE del rol.
// Nombrar `service_role` en un GRANT/REVOKE, en una política o en un texto es legítimo y no se marca.
// No hay lista de archivos excluidos: el escáner se revisa a sí mismo, a las migraciones y a todos los scripts.

/** Valor literal entre comillas con aspecto de clave (≥16 caracteres sin espacios). */
const LITERAL = String.raw`['"\`][A-Za-z0-9._~+/=-]{16,}['"\`]`

export const PATRONES = [
  // Un valor concreto asignado al rol/clave privilegiada: service_role: 'eyJ…', SERVICE_ROLE_KEY = "…", secret_key: '…'
  [new RegExp(String.raw`service_role['"]?\s*[:=]\s*${LITERAL}`, 'i'), 'valor literal asignado a service_role'],
  [new RegExp(String.raw`(?:SERVICE_ROLE|SECRET|PRIVATE)_?KEY['"]?\s*[:=]\s*${LITERAL}`, 'i'), 'clave privilegiada incrustada'],
  [new RegExp(String.raw`(?:apikey|authorization)['"]?\s*[:=]\s*['"\`]?(?:bearer\s+)?(?:eyJ|sb_secret_)`, 'i'), 'credencial incrustada en una cabecera'],
  // Claves reales
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'clave sb_secret'],
  [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'token JWT'],
  // Contraseñas y secretos de proveedores con valor literal
  [new RegExp(String.raw`(?:client_secret|app_secret|smtp_pass(?:word)?|db_password|database_password)['"]?\s*[:=]\s*${LITERAL}`, 'i'), 'secreto de proveedor o contraseña con valor literal'],
  // Una contraseña armada con variables («…:$(...)@» o «…:${...}@») es una plantilla, no un secreto incrustado.
  [/postgres(?:ql)?:\/\/[^:\s/@]+:(?![^@\s]*\$[({])[^@\s]{6,}@(?!(?:127\.0\.0\.1|localhost)\b)[^\s'"]+/i, 'cadena de conexión con contraseña'],
  // Variables VITE_* con nombre de secreto: se publican en el navegador
  [/VITE_[A-Z0-9_]*(?:SERVICE|SECRET|PRIVATE|PASSWORD|SMTP|TOKEN)[A-Z0-9_]*/, 'variable VITE_* con nombre de secreto (se publica en el navegador)'],
]

/** Exposición accidental en código del navegador (src/): leer una clave privilegiada desde el entorno. */
export const PATRONES_FRONT = [
  [/(?:SERVICE_ROLE|SECRET)_?KEY|SUPABASE_SECRET/i, 'el código del navegador referencia una clave privilegiada'],
  [/process\.env\./, 'el código del navegador lee process.env (use import.meta.env con variables públicas)'],
]

/** Qué archivos versionados se revisan. Sin excepciones por nombre. */
export function archivosARevisar(versionados) {
  return versionados.filter((f) =>
    /^(src|supabase\/(migrations|functions|staging)|scripts|e2e|docs\/gate2\.5\/env\.)/.test(f) ||
    /^(index\.html|vite\.config\.ts|netlify\.toml|\.env\.example|supabase\/config\.toml)$/.test(f)
  ).filter((f) => /\.(ts|tsx|js|mjs|cjs|sql|html|json|toml|example|ps1|sh)$/.test(f))
}

/** Devuelve la lista de hallazgos (nombre de la regla) de un texto. Nunca devuelve el valor encontrado. */
export function escanear(texto, ruta = '') {
  const hallazgos = []
  for (const [re, nombre] of PATRONES) if (re.test(texto)) hallazgos.push(nombre)
  if (/^src\//.test(ruta) && !/\.test\.tsx?$/.test(ruta)) {
    for (const [re, nombre] of PATRONES_FRONT) if (re.test(texto)) hallazgos.push(nombre)
  }
  return hallazgos
}
