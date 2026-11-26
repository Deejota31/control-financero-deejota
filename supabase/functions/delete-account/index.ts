import { autenticacionReciente } from '../_shared/sesion.ts'

// Elimina la cuenta de QUIEN LLAMA y sus datos. Fail-closed y reanudable:
//   1) la base comprueba que la eliminación esté habilitada y que el hogar no sea compartido, y corta el acceso;
//   2) se borran los archivos por la API de Storage; 3) solo sin archivos, se borran los datos del hogar;
//   4) se elimina la cuenta de acceso; 5) la constancia queda sin identificadores directos.
// Si algo falla, volver a llamar continúa desde donde quedó. Exige confirmación escrita y haber iniciado sesión hace menos de 10 minutos.
// La identidad sale SIEMPRE del token verificado por Auth: el cuerpo no puede indicar otra cuenta.
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
const FRASE = 'ELIMINAR'
const VENTANA_SEG = 600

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
    const cuerpo = await req.json().catch(() => null)
    if (cuerpo?.confirmacion !== FRASE) return reply({ motivo: 'confirmacion', error: `Escribe ${FRASE} para confirmar.` }, 400)
    if (!autenticacionReciente(authorization.slice(7), Math.floor(Date.now() / 1000), VENTANA_SEG)) {
      return reply({ motivo: 'reautenticacion', error: 'Vuelve a iniciar sesión para confirmar que eres tú.' }, 401)
    }

    const servicio = { apikey: secret, authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }
    const rpc = async (nombre: string, args: Record<string, unknown>) => {
      const r = await fetch(`${url}/rest/v1/rpc/${nombre}`, { method: 'POST', headers: servicio, body: JSON.stringify(args), signal: AbortSignal.timeout(30000) })
      const j = await r.json().catch(() => null)
      return { ok: r.ok, j, codigo: (j as { code?: string } | null)?.code ?? '' }
    }

    const inicio = await rpc('iniciar_eliminacion_cuenta', { p_user: usuario })
    if (!inicio.ok) {
      if (inicio.codigo === 'GD020') return reply({ motivo: 'no_habilitada', error: 'La eliminación de cuenta todavía no está habilitada. Puedes enviar una solicitud de cancelación.' }, 403)
      if (inicio.codigo === 'GD021') return reply({ motivo: 'hogar_compartido', error: 'Tu hogar está compartido: envía una solicitud de cancelación para atenderla.' }, 409)
      return reply({ error: 'No se pudo iniciar la eliminación.' }, 500)
    }
    const id = inicio.j as string
    const pendiente = (mensaje: string) => reply({ motivo: 'incompleta', error: `${mensaje} Vuelve a intentarlo para completarla.` }, 502)

    // Hasta 50 tandas de 100 archivos; si quedan más, la siguiente llamada continúa.
    for (let tanda = 0; tanda < 50; tanda++) {
      const r = await fetch(`${url}/rest/v1/rpc/archivos_de_eliminacion?limit=100`, { method: 'POST', headers: servicio, body: JSON.stringify({ p_id: id }), signal: AbortSignal.timeout(20000) })
      if (!r.ok) return pendiente('No se pudo listar tus archivos.')
      const archivos = (await r.json()) as { bucket: string; path: string }[]
      if (archivos.length === 0) break
      for (const bucket of new Set(archivos.map((a) => a.bucket))) {
        const d = await fetch(`${url}/storage/v1/object/${bucket}`, { method: 'DELETE', headers: servicio, body: JSON.stringify({ prefixes: archivos.filter((a) => a.bucket === bucket).map((a) => a.path) }), signal: AbortSignal.timeout(30000) })
        if (!d.ok) return pendiente('No se pudieron borrar tus archivos.')
      }
    }

    if (!(await rpc('purgar_datos_cuenta', { p_id: id })).ok) return pendiente('No se pudieron borrar todos tus datos.')
    const baja = await fetch(`${url}/auth/v1/admin/users/${usuario}`, { method: 'DELETE', headers: servicio, signal: AbortSignal.timeout(20000) })
    if (!baja.ok) return pendiente('No se pudo eliminar la cuenta de acceso.')
    // La cuenta ya no existe: si solo falla el cierre de la constancia, se resuelve por mantenimiento, no por la persona.
    const fin = await rpc('finalizar_eliminacion_cuenta', { p_id: id })
    return reply({ ok: true, constancia: id, constanciaCerrada: fin.ok })
  } catch {
    return reply({ motivo: 'incompleta', error: 'No se pudo completar la eliminación. Vuelve a intentarlo.' }, 500)
  }
})
