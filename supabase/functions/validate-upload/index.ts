import { validarArchivo, type TipoArchivo } from '../_shared/archivos.ts'
import { moverACuarentena } from '../_shared/cuarentena.ts'
import { md5Hex } from '../_shared/md5.ts'
import { MAX_POR_VENTANA, VENTANA_SEG, interpretarDecision, tipoDeAccion } from '../_shared/limites.ts'

// Valida por contenido un archivo ya subido a Storage y, solo si es válido, registra la identidad EXACTA del objeto aprobado
// (id, versión, eTag, tamaño, SHA-256 calculado aquí) en `validated_uploads`. Fail-closed: cualquier error, tiempo de espera, cambio del objeto
// durante la validación o fallo al registrar deja el archivo SIN aprobar (no se puede descargar ni adjuntar). Es idempotente.
//   comprobantes → {hogar}/…  (el usuario debe pertenecer al hogar) · avatares → {usuario}/…
// Un archivo inválido se ELIMINA y deja un registro de rechazo; un comprobante histórico (legacy_receipts) inválido NO se elimina: se pone en cuarentena
// (se bloquea en la base y se mueve a otra ruta, para que tampoco lo sirva ninguna copia en caché).
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })

const IMAGENES: TipoArchivo[] = ['image/jpeg', 'image/png', 'image/webp']
const BUCKETS: Record<string, { max: number; tipos: TipoArchivo[]; carpeta: 'hogar' | 'usuario' }> = {
  comprobantes: { max: 5 * 1048576, tipos: [...IMAGENES, 'application/pdf'], carpeta: 'hogar' },
  avatares: { max: 2 * 1048576, tipos: IMAGENES, carpeta: 'usuario' },
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RUTA = /^[0-9a-f-]{36}\/[A-Za-z0-9._\/-]{1,200}$/i

interface Identidad { id: string; version: string; etag: string; size: number }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405)
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authorization = req.headers.get('authorization') ?? ''
  if (!/^Bearer \S+$/.test(authorization)) return reply({ error: 'Inicia sesión.' }, 401)
  try {
    const auth = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, authorization }, signal: AbortSignal.timeout(10000) })
    if (!auth.ok) return reply({ error: 'Sesión no válida.' }, 401)
    const usuario = (await auth.json()).id as string
    const { bucket, path, accion } = await req.json()
    // Límite por persona, decidido por la BASE DE DATOS (atómico por usuario). La identidad es la que Auth devolvió para este JWT: nada del cuerpo la altera.
    // Se registra ANTES de hacer el trabajo (los intentos fallidos también consumen cupo) y es fail-closed: si no se puede decidir, no se hace nada.
    const tipo = tipoDeAccion(accion)
    const decision = await fetch(`${url}/rest/v1/rpc/registrar_intento_validacion`, {
      method: 'POST', headers: { apikey: secret, authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user: usuario, p_kind: tipo, p_max: MAX_POR_VENTANA[tipo], p_ventana_seg: VENTANA_SEG }), signal: AbortSignal.timeout(10000),
    }).then(async (r) => (r.ok ? interpretarDecision(await r.json().catch(() => null)) : null)).catch(() => null)
    if (!decision) return reply({ error: 'No se pudo comprobar el límite de uso. Inténtalo de nuevo.' }, 503)
    if (!decision.permitido) return new Response(JSON.stringify({ error: 'Demasiadas solicitudes en poco tiempo. Inténtalo más tarde.', motivo: 'limite' }), { status: 429, headers: { ...headers, 'Retry-After': String(decision.reintentarSeg) } })
    const cfg = typeof bucket === 'string' ? BUCKETS[bucket] : undefined
    if (!cfg || typeof path !== 'string' || !RUTA.test(path) || path.includes('..') || path.includes('//')) return reply({ error: 'Solicitud no válida.' }, 400)
    const carpeta = path.split('/')[0]
    if (!UUID.test(carpeta)) return reply({ error: 'Solicitud no válida.' }, 400)
    const servicio = { apikey: secret, authorization: `Bearer ${secret}` }
    const rest = (ruta: string, init: RequestInit = {}) => fetch(`${url}/rest/v1/${ruta}`, { ...init, headers: { ...servicio, 'Content-Type': 'application/json', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(10000) })
    const codificada = path.split('/').map(encodeURIComponent).join('/')

    let hogar: string | null = null
    if (cfg.carpeta === 'usuario') {
      if (carpeta !== usuario) return reply({ error: 'No permitido.' }, 403)
    } else {
      const m = await rest(`household_members?select=household_id&user_id=eq.${usuario}&household_id=eq.${carpeta}`)
      if (!m.ok || (await m.json()).length === 0) return reply({ error: 'No permitido.' }, 403)
      hogar = carpeta
    }

    // Identidad del objeto ANTES y DESPUÉS de leerlo: si cambió (borrado/reemplazado durante la validación) no se aprueba nada.
    const identidad = async (): Promise<Identidad | null> => {
      const r = await fetch(`${url}/storage/v1/object/info/${bucket}/${codificada}`, { headers: servicio, signal: AbortSignal.timeout(10000) })
      if (!r.ok) return null
      const j = await r.json()
      const etag = String(j.etag ?? j.metadata?.eTag ?? '')
      return j.id && etag ? { id: String(j.id), version: String(j.version ?? ''), etag, size: Number(j.size ?? j.metadata?.size ?? 0) } : null
    }
    const antes = await identidad()

    // Descartar: la persona elimina una subida PENDIENTE (Storage oculta los archivos sin validar, así que no puede borrarlos ella misma).
    // Idempotente; nunca elimina un archivo validado ni un comprobante histórico. La ruta sigue reservada.
    if (accion === 'descartar') {
      if (!antes) return reply({ ok: true, descartado: false })
      const validado = await (await rest(`validated_uploads?select=id&bucket=eq.${bucket}&path=eq.${encodeURIComponent(path)}&object_id=eq.${antes.id}`)).json().catch(() => [{}])
      const historico = bucket === 'comprobantes' ? await (await rest(`legacy_receipts?select=object_id&object_id=eq.${antes.id}`)).json().catch(() => [{}]) : []
      if ((Array.isArray(validado) && validado.length > 0) || (Array.isArray(historico) && historico.length > 0)) return reply({ ok: false, motivo: 'protegido', mensaje: 'Este archivo ya está validado.' }, 409)
      const d = await fetch(`${url}/storage/v1/object/${bucket}/${codificada}`, { method: 'DELETE', headers: servicio, signal: AbortSignal.timeout(10000) })
      return d.ok ? reply({ ok: true, descartado: true }) : reply({ error: 'No se pudo descartar.' }, 500)
    }
    if (!antes) return reply({ error: 'No se encontró el archivo.' }, 404)

    const objeto = await fetch(`${url}/storage/v1/object/${bucket}/${codificada}`, { headers: servicio, signal: AbortSignal.timeout(20000) })
    if (!objeto.ok) return reply({ error: 'No se encontró el archivo.' }, 404)
    const bytes = new Uint8Array(await objeto.arrayBuffer())
    const declarado = objeto.headers.get('content-type') ?? ''
    const despues = await identidad()
    if (!despues || despues.id !== antes.id || despues.version !== antes.version || despues.etag !== antes.etag || bytes.length !== antes.size) {
      return reply({ ok: false, motivo: 'cambio_durante_validacion', mensaje: 'El archivo cambió durante la validación. Vuelve a subirlo.' }, 409)
    }

    // ¿Es un comprobante histórico (anterior a la validación)? Entonces nunca se borra: si es inválido queda en cuarentena.
    const hist = bucket === 'comprobantes'
      ? await (await rest(`legacy_receipts?select=object_id&object_id=eq.${antes.id}`)).json().catch(() => [])
      : []
    const esHistorico = Array.isArray(hist) && hist.length > 0

    // Une el eTag registrado con los bytes realmente leídos (subida simple: eTag = MD5). Un eTag de varias partes (con «-») no se puede comprobar así:
    // se rechaza (fail-closed), el límite de 5 MiB hace que nunca se use en la práctica.
    const etagLimpio = antes.etag.replace(/"/g, '')
    if (etagLimpio.includes('-') || etagLimpio !== md5Hex(bytes)) {
      return reply({ ok: false, motivo: 'integridad', mensaje: 'No se pudo verificar la integridad del archivo. Vuelve a subirlo.' }, 409)
    }
    const veredicto = validarArchivo(bytes, declarado, path, cfg.max, cfg.tipos)
    if (!veredicto.ok) {
      if (esHistorico) {
        const marcado = await rest(`legacy_receipts?object_id=eq.${antes.id}`, { method: 'PATCH', body: JSON.stringify({ review_status: 'rejected', reviewed_at: new Date().toISOString() }), headers: { Prefer: 'return=minimal' } })
        if (!marcado.ok) return reply({ error: 'No se pudo validar el archivo.' }, 500)
        // Si el movimiento falla, el archivo ya está bloqueado en la base y el mantenimiento programado reintenta moverlo.
        await moverACuarentena(url, secret, bucket, path)
      } else {
        await rest('upload_rejections', { method: 'POST', body: JSON.stringify({ bucket, path, user_id: usuario, household_id: hogar, reason: veredicto.motivo, size_bytes: bytes.length }), headers: { Prefer: 'return=minimal' } })
        await fetch(`${url}/storage/v1/object/${bucket}/${codificada}`, { method: 'DELETE', headers: servicio, signal: AbortSignal.timeout(10000) })
      }
      await rest(`path_reservations?bucket=eq.${bucket}&path=eq.${encodeURIComponent(path)}`, { method: 'PATCH', body: JSON.stringify({ reason: esHistorico ? 'legacy' : 'rejected', updated_at: new Date().toISOString() }), headers: { Prefer: 'return=minimal' } })
      return reply({ ok: false, motivo: veredicto.motivo, mensaje: veredicto.mensaje }, 422)
    }

    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const sha256 = Array.from(new Uint8Array(digest)).map((x) => x.toString(16).padStart(2, '0')).join('')
    const guardar = await rest('validated_uploads?on_conflict=bucket,path,object_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ bucket, path, object_id: antes.id, object_version: antes.version, etag: antes.etag, size_bytes: bytes.length, sha256, mime: veredicto.mime, user_id: usuario, household_id: hogar }),
    })
    if (!guardar.ok) return reply({ error: 'No se pudo registrar la validación.' }, 500)
    if (!esHistorico) await rest(`path_reservations?bucket=eq.${bucket}&path=eq.${encodeURIComponent(path)}`, { method: 'PATCH', body: JSON.stringify({ reason: 'validated', updated_at: new Date().toISOString() }), headers: { Prefer: 'return=minimal' } })
    if (esHistorico) await rest(`legacy_receipts?object_id=eq.${antes.id}`, { method: 'PATCH', body: JSON.stringify({ review_status: 'validated', reviewed_at: new Date().toISOString() }), headers: { Prefer: 'return=minimal' } })
    return reply({ ok: true, mime: veredicto.mime, sha256 })
  } catch {
    // Tiempo de espera o error inesperado: no se registra nada, el archivo sigue sin aprobar.
    return reply({ error: 'No se pudo validar el archivo.' }, 500)
  }
})
