// Lee del token (YA verificado por Auth) cuándo se autenticó la persona. `amr` solo registra autenticaciones reales (contraseña, proveedor…):
// renovar el token no la actualiza.
export function autenticacionReciente(jwt: string, ahoraSeg: number, ventanaSeg: number): boolean {
  try {
    const parte = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const datos = JSON.parse(atob(parte + '='.repeat((4 - (parte.length % 4)) % 4))) as { amr?: { method?: string; timestamp?: number }[] }
    return (datos.amr ?? []).some((a) => a.method !== 'token_refresh' && typeof a.timestamp === 'number' && ahoraSeg - a.timestamp <= ventanaSeg && a.timestamp - ahoraSeg <= 60)
  } catch {
    return false
  }
}
