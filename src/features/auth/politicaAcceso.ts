import type { IdProveedor } from './oauth'

export interface IdentidadLite { provider: string; correo?: string | null }
export const VENTANA_REAUTENTICACION_MS = 10 * 60_000

export interface EstadoMetodos {
  /** Métodos de acceso válidos hoy (identidades + contraseña local sin identidad de correo). */
  total: number
  tieneContrasena: boolean
  vinculados: ReadonlySet<IdProveedor>
  /** Proveedores que se pueden vincular ahora (habilitados y aún no vinculados). */
  vinculables: IdProveedor[]
  /** Una identidad solo se puede desvincular si queda al menos otra: nunca el último método de acceso. */
  puedeDesvincular: (provider: string) => boolean
  /** Vincular o desvincular exige un inicio de sesión reciente (si no, se pide confirmar). */
  requiereConfirmar: boolean
  /** Con contraseña local se confirma con ella; sin ella (cuenta solo social) hay que volver a entrar con el proveedor. */
  confirmaConContrasena: boolean
}

export function evaluarMetodos(p: { identidades: IdentidadLite[]; passwordSet: boolean; habilitados: ReadonlySet<IdProveedor>; ultimoInicio?: string | null; ahora?: number }): EstadoMetodos {
  const tieneEmail = p.identidades.some((i) => i.provider === 'email')
  const total = p.identidades.length + (!tieneEmail && p.passwordSet ? 1 : 0)
  const vinculados = new Set<IdProveedor>(p.identidades.filter((i): i is IdentidadLite & { provider: IdProveedor } => i.provider === 'google' || i.provider === 'facebook').map((i) => i.provider))
  const ahora = p.ahora ?? Date.now()
  const inicio = p.ultimoInicio ? Date.parse(p.ultimoInicio) : Number.NaN
  return {
    total,
    tieneContrasena: tieneEmail || p.passwordSet,
    vinculados,
    vinculables: (['google', 'facebook'] as const).filter((id) => p.habilitados.has(id) && !vinculados.has(id)),
    // La API de Supabase también exige conservar al menos una identidad; se aplica la misma regla en la interfaz.
    puedeDesvincular: (provider) => p.identidades.length > 1 && p.identidades.some((i) => i.provider === provider),
    requiereConfirmar: !(Number.isFinite(inicio) && ahora - inicio < VENTANA_REAUTENTICACION_MS),
    confirmaConContrasena: p.passwordSet || tieneEmail,
  }
}
