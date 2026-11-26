// Un comprobante en cuarentena se MUEVE (se conservan sus bytes). La CDN de Storage solo descarta sus copias cuando el objeto cambia: si se quedara en
// la misma ruta, la sesión que ya lo descargó podría seguir recibiéndolo aunque la base lo haya bloqueado. Al moverlo, la copia deja de servirse.
export const SUFIJO_CUARENTENA = '.cuarentena'

export async function moverACuarentena(url: string, secret: string, bucket: string, path: string): Promise<boolean> {
  try {
    const r = await fetch(`${url}/storage/v1/object/move`, {
      method: 'POST', headers: { apikey: secret, authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucketId: bucket, sourceKey: path, destinationKey: `${path}${SUFIJO_CUARENTENA}` }), signal: AbortSignal.timeout(10000),
    })
    return r.ok
  } catch {
    return false
  }
}
