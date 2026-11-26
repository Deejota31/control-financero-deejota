import { moverACuarentena } from '../_shared/cuarentena.ts'

// Mantenimiento de subidas abandonadas. SOLO con la clave de servicio (no la usa ninguna persona ni el navegador): se invoca desde un trabajo
// programado (Supabase Cron / pg_net) o a mano. 1) Elimina de Storage los archivos subidos que nunca se validaron tras N horas;
// 2) libera las reservas de ruta de esas subidas cuando el objeto ya no existe tras N días; 3) mueve los comprobantes en cuarentena que sigan en su
// ruta original. Nunca elimina validados, históricos ni rechazados.
const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405)
  const url = Deno.env.get('SUPABASE_URL')!, secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const enviado = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '')
  if (!enviado) return reply({ error: 'No permitido.' }, 403)
  try {
    const { horas = 24, dias = 7 } = await req.json().catch(() => ({}))
    const h = { apikey: secret, authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }
    // La autorización la decide la BASE: solo quien puede ejecutar esta función reservada a service_role (clave secreta nueva o service_role clásica)
    // puede lanzar el mantenimiento. No se comparan cadenas, así que funciona con ambos formatos de clave y no admite la clave pública ni sesiones.
    const lista = await fetch(`${url}/rest/v1/rpc/listar_subidas_abandonadas`, { method: 'POST', headers: { apikey: enviado, authorization: `Bearer ${enviado}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_horas: Number(horas) }), signal: AbortSignal.timeout(15000) })
    if ([401, 403, 404].includes(lista.status)) return reply({ error: 'No permitido.' }, 403)
    if (!lista.ok) return reply({ error: 'No se pudo listar.' }, 500)
    let eliminadas = 0
    for (const o of (await lista.json()) as { bucket: string; path: string }[]) {
      const d = await fetch(`${url}/storage/v1/object/${o.bucket}/${o.path.split('/').map(encodeURIComponent).join('/')}`, { method: 'DELETE', headers: { apikey: secret, authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10000) })
      if (d.ok) eliminadas++
    }
    const lib = await fetch(`${url}/rest/v1/rpc/liberar_reservas_huerfanas`, { method: 'POST', headers: h, body: JSON.stringify({ p_dias: Number(dias) }), signal: AbortSignal.timeout(15000) })
    const intentos = await fetch(`${url}/rest/v1/rpc/purgar_intentos_validacion`, { method: 'POST', headers: h, body: JSON.stringify({ p_horas: 24 }), signal: AbortSignal.timeout(15000) })
    const cuarentena = await fetch(`${url}/rest/v1/rpc/listar_cuarentena_pendiente`, { method: 'POST', headers: h, body: '{}', signal: AbortSignal.timeout(15000) })
    let cuarentena_movida = 0
    if (cuarentena.ok) for (const o of (await cuarentena.json()) as { bucket: string; path: string }[]) if (await moverACuarentena(url, secret, o.bucket, o.path)) cuarentena_movida++
    return reply({ ok: true, cuarentena_movida: cuarentena.ok ? cuarentena_movida : null, eliminadas, reservas_liberadas: lib.ok ? await lib.json() : null, intentos_purgados: intentos.ok ? await intentos.json() : null })
  } catch {
    return reply({ error: 'No se pudo completar el mantenimiento.' }, 500)
  }
})
