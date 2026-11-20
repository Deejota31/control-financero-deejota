// Plan DETERMINISTA de datos sintéticos para staging (sin red, sin efectos). La misma semilla produce siempre el mismo plan.
// Reglas: todo lleva el prefijo «SINT-»; los correos son del dominio de pruebas indicado (por defecto el reservado `example.test`, que nunca recibe
// correo real); no se usan datos de personas reales; los importes son pequeños y artificiales.

export const PREFIJO = 'SINT-'
export const DOMINIO_POR_DEFECTO = 'example.test'

/** Generador pseudoaleatorio determinista (mulberry32). */
export function aleatorio(semilla) {
  let a = semilla >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CONCEPTOS = ['Supermercado', 'Transporte', 'Farmacia', 'Servicio de internet', 'Almuerzo', 'Cine', 'Útiles', 'Lavandería', 'Taxi', 'Panadería']

/**
 * @param {{ semilla?: number, dominio?: string, usuarios?: number, gastosPorUsuario?: number, hoy?: string }} opciones
 */
export function generarPlan({ semilla = 20261120, dominio = DOMINIO_POR_DEFECTO, usuarios = 2, gastosPorUsuario = 12, hoy = new Date().toISOString().slice(0, 10) } = {}) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(dominio)) throw new Error('Dominio de pruebas no válido.')
  if (!Number.isInteger(usuarios) || usuarios < 1 || usuarios > 5) throw new Error('Entre 1 y 5 usuarios sintéticos.')
  if (!Number.isInteger(gastosPorUsuario) || gastosPorUsuario < 0 || gastosPorUsuario > 60) throw new Error('Entre 0 y 60 gastos por usuario.')
  const azar = aleatorio(semilla)
  const letras = 'abcde'
  return Array.from({ length: usuarios }, (_, i) => ({
    alias: letras[i],
    correo: `sint-${letras[i]}@${dominio}`.toLowerCase(),
    nombre: `${PREFIJO}Usuario ${letras[i].toUpperCase()}`,
    fondoGeneral: { name: `${PREFIJO}General`, importe: 1000 + Math.round(azar() * 500) },
    fondoEspecifico: { name: `${PREFIJO}Hogar`, importe: 300 },
    gastos: Array.from({ length: gastosPorUsuario }, (_, j) => ({
      descripcion: `${PREFIJO}${CONCEPTOS[Math.floor(azar() * CONCEPTOS.length)]} ${j + 1}`,
      importe: Math.round((5 + azar() * 295) * 100) / 100,
      fecha: hoy,
    })),
  }))
}

/** Comprueba que un plan solo contiene datos sintéticos (defensa para los scripts que lo ejecutan). */
export function verificarPlanSintetico(plan, dominio = DOMINIO_POR_DEFECTO) {
  const problemas = []
  for (const u of plan) {
    if (!u.correo.endsWith(`@${dominio}`) || !u.correo.startsWith('sint-')) problemas.push(`correo fuera del dominio de pruebas: ${u.alias}`)
    if (!u.nombre.startsWith(PREFIJO)) problemas.push(`nombre sin prefijo: ${u.alias}`)
    for (const g of u.gastos) if (!g.descripcion.startsWith(PREFIJO) || !(g.importe > 0 && g.importe < 1000)) problemas.push(`gasto no sintético: ${u.alias}`)
  }
  return problemas
}
