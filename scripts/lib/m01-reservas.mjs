// M-01 · reservas de ruta, mantenimiento de huérfanos, cuarentena e integridad del objeto descargable (solo Supabase local).
import { createHash } from 'node:crypto'
import { SNAPSHOT_HISTORICO } from './m01-bypass.mjs'

export async function pruebasReservasIntegridad(c) {
  const { api, sql, comprobar, A, B, hidA, hidB, rpc, rutasSubidas, BASE, ANON, SERVICIO } = c
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n% integridad\n')
  const html = Buffer.from('<html><script>alert(1)</script></html>')
  const nueva = (hid, ext = 'pdf') => hid + '/' + crypto.randomUUID() + '/' + Date.now() + '.' + ext
  const sube = async (user, ruta, bytes, mime = 'application/pdf') => {
    const r = await api('/storage/v1/object/comprobantes/' + ruta, { metodo: 'POST', token: user.token, crudo: bytes, cabeceras: { 'Content-Type': mime } })
    if (r.estado < 400) rutasSubidas.push(ruta)
    return r
  }
  const valida = (user, ruta) => api('/functions/v1/validate-upload', { metodo: 'POST', token: user.token, cuerpo: { bucket: 'comprobantes', path: ruta } })
  const existe = (ruta) => sql("select count(*) from storage.objects where bucket_id='comprobantes' and name='" + ruta + "'") === '1'
  const reserva = (ruta) => sql("select coalesce((select reason from public.path_reservations where bucket='comprobantes' and path='" + ruta + "'),'-')")
  const dl = async (user, ruta) => {
    // Storage alojado guarda en su CDN la respuesta por sesión: para comprobar la AUTORIZACIÓN del servidor se descarga sin caché (cacheNonce).
    // La aplicación abre archivos con enlaces firmados nuevos, que sí se autorizan en cada firma.
    const d = await fetch(BASE + '/storage/v1/object/authenticated/comprobantes/' + ruta + '?cacheNonce=' + crypto.randomUUID(), { headers: { apikey: ANON, Authorization: 'Bearer ' + user.token } })
    return { estado: d.status, buf: d.status === 200 ? Buffer.from(await d.arrayBuffer()) : null }
  }
  // Con las claves nuevas, apikey y Authorization deben coincidir cuando se usa la clave de servicio.
  const purga = (token, cuerpo) => api('/functions/v1/purge-uploads', { metodo: 'POST', token, cuerpo, cabeceras: token === SERVICIO ? { apikey: SERVICIO } : {} })
  const sha256 = (b) => createHash('sha256').update(b).digest('hex')

  // ---- Reservas: unicidad por clave primaria, subidas concurrentes y borrado
  const rConc = nueva(hidB)
  const subidas = await Promise.all(Array.from({ length: 6 }, () => sube(B, rConc, pdf)))
  comprobar('RES1-concurrentes', 'seis subidas simultáneas a la misma ruta: solo una prospera y hay una sola reserva', subidas.filter((x) => x.estado === 200).length === 1 && sql("select count(*) from public.path_reservations where bucket='comprobantes' and path='" + rConc + "'") === '1', subidas.map((x) => x.estado).join(','))
  const delDirecto = await api('/storage/v1/object/comprobantes/' + rConc, { metodo: 'DELETE', token: B.token, crudo: '' })
  comprobar('RES1-pendiente-oculto', 'un archivo pendiente no se puede borrar directamente en Storage (está oculto, también para su dueño)', existe(rConc), String(delDirecto.estado))
  const descartar = await api('/functions/v1/validate-upload', { metodo: 'POST', token: B.token, cuerpo: { bucket: 'comprobantes', path: rConc, accion: 'descartar' } })
  const reSube = await sube(B, rConc, pdf)
  comprobar('RES1-borrar-no-libera', 'descartar una subida pendiente la elimina, pero NO libera su ruta', descartar.estado === 200 && !existe(rConc) && reSube.estado >= 400 && reserva(rConc) === 'upload', 'descartar ' + descartar.estado + ' ' + descartar.texto.slice(0, 80) + ' resubir ' + reSube.estado + ' reserva ' + reserva(rConc))
  const descAjeno = await api('/functions/v1/validate-upload', { metodo: 'POST', token: B.token, cuerpo: { bucket: 'comprobantes', path: c.rutaProtegidaA, accion: 'descartar' } })
  comprobar('RES1-descartar-ajeno', 'B no puede descartar archivos de A (403) ni un archivo ya validado/histórico', descAjeno.estado === 403)
  const rValDesc = nueva(hidB)
  await sube(B, rValDesc, pdf)
  await valida(B, rValDesc)
  const descVal = await api('/functions/v1/validate-upload', { metodo: 'POST', token: B.token, cuerpo: { bucket: 'comprobantes', path: rValDesc, accion: 'descartar' } })
  comprobar('RES1-descartar-validado', 'descartar nunca elimina un archivo validado', descVal.estado === 409 && existe(rValDesc), String(descVal.estado))
  const rRech = nueva(hidB)
  await sube(B, rRech, html)
  const vRech = await valida(B, rRech)
  comprobar('RES1-rechazada', 'una ruta rechazada queda reservada y no se puede reutilizar', vRech.estado === 422 && reserva(rRech) === 'rejected' && (await sube(B, rRech, pdf)).estado >= 400, vRech.estado + ' ' + reserva(rRech))
  const rVal = nueva(hidB)
  await sube(B, rVal, pdf)
  await valida(B, rVal)
  comprobar('RES1-validada', 'una ruta validada queda reservada como «validated»', reserva(rVal) === 'validated')
  comprobar('RES1-historica', 'toda ruta histórica identificada tiene su reserva «legacy»', sql("select count(*) from public.legacy_receipts l left join public.path_reservations r on r.bucket=l.bucket and r.path=l.path where r.path is null") === '0')
  for (const [metodo, ruta, cuerpo] of [['GET', '/rest/v1/path_reservations?select=*', undefined], ['POST', '/rest/v1/path_reservations', { bucket: 'comprobantes', path: 'x', reason: 'upload' }], ['DELETE', '/rest/v1/path_reservations?bucket=eq.comprobantes', undefined], ['PATCH', '/rest/v1/path_reservations?bucket=eq.comprobantes', { reason: 'upload' }]]) {
    const r = await api(ruta, { metodo, token: B.token, cuerpo, cabeceras: { Prefer: 'return=representation' } })
    comprobar('RES1-cliente-' + metodo, 'un usuario no puede hacer ' + metodo + ' sobre las reservas de rutas', r.estado >= 400 && reserva(rRech) === 'rejected' && reserva(rVal) === 'validated', String(r.estado))
  }
  comprobar('RES1-anon', 'anon no ve las reservas', (await api('/rest/v1/path_reservations?select=*')).estado >= 400)

  // ---- Huérfanos: el mantenimiento solo corre con la clave de servicio y solo toca subidas nunca validadas
  const rAband = nueva(hidB)
  await sube(B, rAband, pdf)
  sql("update public.path_reservations set created_at = now() - interval '2 days' where bucket='comprobantes' and path='" + rAband + "'")
  const antesProt = sql("select count(*) from public.path_reservations where reason in ('validated','legacy','rejected')")
  const sinPermiso = await purga(B.token, { horas: 1, dias: 1 })
  comprobar('ORF-sin-permiso', 'un usuario no puede ejecutar el mantenimiento de huérfanos', sinPermiso.estado >= 400 && existe(rAband), String(sinPermiso.estado))
  const p1 = await purga(SERVICIO, { horas: 1, dias: 7 })
  comprobar('ORF-elimina-abandonado', 'el mantenimiento elimina el archivo abandonado (nunca validado) pero conserva su reserva', p1.estado === 200 && !existe(rAband) && reserva(rAband) === 'upload', p1.estado + ' ' + p1.texto.slice(0, 100))
  sql("update public.path_reservations set created_at = now() - interval '10 days' where bucket='comprobantes' and path='" + rAband + "'")
  const p2 = await purga(SERVICIO, { horas: 1, dias: 7 })
  comprobar('ORF-libera-reserva', 'pasado el plazo, la reserva de una subida abandonada se libera (el crecimiento está acotado)', p2.estado === 200 && reserva(rAband) === '-', p2.estado + ' ' + p2.texto.slice(0, 100))
  comprobar('ORF-no-toca-protegidas', 'validadas, históricas y rechazadas permanecen reservadas', sql("select count(*) from public.path_reservations where reason in ('validated','legacy','rejected')") === antesProt)
  comprobar('ORF-no-toca-validado', 'el archivo validado sigue descargable tras el mantenimiento', (await dl(B, rVal)).estado === 200)

  // ---- Integridad: lo registrado es el objeto exacto, calculado en el servidor
  const fila = sql("select sha256||'|'||size_bytes||'|'||etag||'|'||mime||'|'||object_version from public.validated_uploads where bucket='comprobantes' and path='" + rVal + "'").split('|')
  const obj = sql("select (metadata->>'eTag')||'|'||(metadata->>'size')||'|'||coalesce(version,'') from storage.objects where bucket_id='comprobantes' and name='" + rVal + "'").split('|')
  const md5 = createHash('md5').update(pdf).digest('hex')
  comprobar('INTEG-sha256', 'el SHA-256 registrado es el de los bytes subidos (calculado por el servidor, no enviado por el cliente)', fila[0] === sha256(pdf), fila[0])
  comprobar('INTEG-objeto', 'versión, eTag y tamaño registrados coinciden con el objeto actual de Storage', fila[1] === obj[1] && fila[2] === obj[0] && fila[4] === obj[2], fila.join(',') + ' / ' + obj.join(','))
  comprobar('INTEG-etag-md5', 'el eTag de Storage corresponde al MD5 de los bytes', obj[0].replace(/"/g, '') === md5, obj[0])
  const descargado = await dl(B, rVal)
  comprobar('INTEG-descarga', 'los bytes descargables son exactamente los aprobados', descargado.estado === 200 && sha256(descargado.buf) === sha256(pdf))
  const firma = await api('/storage/v1/object/sign/comprobantes/' + rVal, { metodo: 'POST', token: B.token, cuerpo: { expiresIn: 300 } })
  const url = BASE + '/storage/v1' + firma.json.signedURL
  await sube(B, rVal, html)
  await api('/storage/v1/object/comprobantes/' + rVal, { metodo: 'DELETE', token: B.token, crudo: '' })
  const trasIntento = await fetch(url)
  const cuerpoFirma = trasIntento.status === 200 ? Buffer.from(await trasIntento.arrayBuffer()) : null
  comprobar('INTEG-firma-previa', 'una URL firmada emitida antes nunca sirve contenido distinto del validado', !cuerpoFirma || sha256(cuerpoFirma) === sha256(pdf), String(trasIntento.status))

  // ---- Cuarentena: sin descarga ni URL firmada; no se sale de ella modificando datos; recuperación controlada sin tocar importes
  const rCuar = nueva(hidA)
  await sube(A, rCuar, html)
  const g = await rpc(A, 'create_expense', { p: { description: 'Gasto con comprobante en cuarentena', amount: 77, expense_date: c.hoy, ambito_id: c.ambA, categoria_id: c.catA, payment_method_id: c.medA, expense_type: 'variable', is_recurring: false }, p_key: crypto.randomUUID() })
  const idG = g.json?.expense_id
  sql("update public.expenses set receipt_path='" + rCuar + "' where id='" + idG + "'")
  sql(SNAPSHOT_HISTORICO(rCuar))
  sql("insert into public.path_reservations(bucket,path,object_id,reason) select 'comprobantes', path, object_id, 'legacy' from public.legacy_receipts where path='" + rCuar + "' on conflict do nothing")
  const vCuar = await valida(A, rCuar)
  const firmaCuar = await api('/storage/v1/object/sign/comprobantes/' + rCuar, { metodo: 'POST', token: A.token, cuerpo: { expiresIn: 60 } })
  comprobar('CUAR-bloqueo', 'en cuarentena: sin descarga normal ni URL firmada nueva, y el archivo no se elimina', vCuar.estado === 422 && (await dl(A, rCuar)).estado >= 400 && firmaCuar.estado >= 400 && existe(rCuar + '.cuarentena') && !existe(rCuar) && (await dl(A, rCuar + '.cuarentena')).estado >= 400, vCuar.estado + '/' + firmaCuar.estado)
  const sale1 = await api('/rest/v1/legacy_receipts?path=eq.' + encodeURIComponent(rCuar), { metodo: 'PATCH', token: A.token, cuerpo: { review_status: 'validated' }, cabeceras: { Prefer: 'return=representation' } })
  const sale2 = await api('/rest/v1/legacy_receipts?path=eq.' + encodeURIComponent(rCuar), { metodo: 'DELETE', token: A.token, cabeceras: { Prefer: 'return=representation' } })
  comprobar('CUAR-no-se-sale', 'el dueño no puede sacar el archivo de cuarentena modificando o borrando su registro', sale1.estado >= 400 && sale2.estado >= 400 && sql("select review_status from public.legacy_receipts where path='" + rCuar + "'") === 'rejected', sale1.estado + '/' + sale2.estado)
  comprobar('CUAR-gasto-intacto', 'el gasto y su importe se conservan', Number(sql("select amount from public.expenses where id='" + idG + "'")) === 77)
  const rNuevo = nueva(hidA)
  await sube(A, rNuevo, pdf)
  await valida(A, rNuevo)
  const rec = await rpc(A, 'update_expense', { p_id: idG, p: { receipt_path: rNuevo } })
  comprobar('CUAR-recuperacion', 'recuperación controlada: subir y validar uno nuevo y sustituir la referencia, sin cambiar importes', rec.estado === 200 && sql("select receipt_path from public.expenses where id='" + idG + "'") === rNuevo && Number(sql("select amount from public.expenses where id='" + idG + "'")) === 77, rec.estado + ' ' + rec.texto.slice(0, 100))
  comprobar('CUAR-antiguo-conservado', 'el archivo en cuarentena sigue guardado para revisión y su ruta reservada', existe(rCuar + '.cuarentena') && reserva(rCuar) === 'legacy')

  // Cuarentena marcada sin mover (p. ej. el movimiento falló): el mantenimiento la saca de su ruta original
  const rPend = nueva(hidA)
  await sube(A, rPend, pdf)
  sql("insert into public.legacy_receipts (object_id, path, object_version, etag, size_bytes, household_id, review_status) select o.id, o.name, coalesce(o.version, ''), coalesce(o.metadata ->> 'eTag', ''), (o.metadata ->> 'size')::bigint, '" + hidA + "', 'rejected' from storage.objects o where o.bucket_id = 'comprobantes' and o.name = '" + rPend + "'")
  const cuarSinPermiso = await rpc(A, 'listar_cuarentena_pendiente', {})
  const mantCuar = await purga(SERVICIO, {})
  comprobar('CUAR-mantenimiento', 'el mantenimiento mueve las cuarentenas pendientes sin borrarlas; el cliente no puede consultarlas', cuarSinPermiso.estado >= 400 && mantCuar.estado === 200 && !existe(rPend) && existe(rPend + '.cuarentena') && (await dl(A, rPend + '.cuarentena')).estado >= 400, cuarSinPermiso.estado + '/' + mantCuar.estado)

  // Comprobantes de tamaño real: el servidor debe validar PDF grandes, hasta casi el máximo de 5 MiB (un escaneo normal supera los 300 KB)
  for (const [kb, id] of [[300, "GRANDE-300KB"], [5000, "GRANDE-5MB"]]) {
    const grande = Buffer.alloc(kb * 1024, 65); grande.write("%PDF-1.4" + String.fromCharCode(10), 0); grande.write(String.fromCharCode(10) + "%%EOF", grande.length - 6)
    const r = nueva(hidA)
    await sube(A, r, grande)
    const v = await valida(A, r)
    const bajado = await dl(A, r)
    comprobar(id, "un PDF de " + kb + " KB se valida y se descarga idéntico", v.estado === 200 && bajado.estado === 200 && sha256(bajado.buf) === sha256(grande), v.estado + "/" + bajado.estado)
  }
}
