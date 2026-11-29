// M-01 · pruebas de rutas alternativas para saltarse la validación de archivos. Se ejecutan desde auditar-aislamiento.mjs (solo Supabase local)
// con dos usuarios ficticios. Política evaluada: FAIL-CLOSED (un fallo técnico nunca convierte un archivo pendiente en aprobado).

export const SNAPSHOT_HISTORICO = (ruta) =>
  "insert into public.legacy_receipts (object_id, path, object_version, etag, size_bytes, household_id, expense_id) " +
  "select o.id, o.name, coalesce(o.version, ''), coalesce(o.metadata ->> 'eTag', ''), (o.metadata ->> 'size')::bigint, e.household_id, e.id " +
  "from storage.objects o join public.expenses e on e.receipt_path = o.name and e.household_id = public.storage_household(o.name) " +
  "where o.bucket_id = 'comprobantes' and o.name = '" + ruta + "' on conflict do nothing"

export async function pruebasBypass(c) {
  const { api, sql, comprobar, A, B, hidA, hidB, rpc, rutasSubidas, BASE, ANON, hoy, ambB, catB, medB, idGastoA } = c
  const pdfOriginal = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n% original\n')
  const html = Buffer.from('<html><script>alert(1)</script></html>')
  const nueva = (hid, ext) => hid + '/' + crypto.randomUUID() + '/' + Date.now() + '.' + ext
  const existe = (ruta) => sql("select count(*) from storage.objects where bucket_id='comprobantes' and name='" + ruta + "'") === '1'
  const filas = (ruta) => Number(sql("select count(*) from public.validated_uploads where bucket='comprobantes' and path='" + ruta + "'"))
  const subir = async (user, ruta, bytes, mime = 'application/pdf', extra = {}, metodo = 'POST') => {
    const r = await api('/storage/v1/object/comprobantes/' + ruta, { metodo, token: user.token, crudo: bytes, cabeceras: { 'Content-Type': mime, ...extra } })
    if (r.estado < 400) rutasSubidas.push(ruta)
    return r
  }
  const validar = (user, ruta) => api('/functions/v1/validate-upload', { metodo: 'POST', token: user.token, cuerpo: { bucket: 'comprobantes', path: ruta } })
  const leer = async (user, ruta) => {
    // Storage alojado guarda en su CDN la respuesta por sesión: para comprobar la AUTORIZACIÓN del servidor se descarga sin caché (cacheNonce).
    // La aplicación abre archivos con enlaces firmados nuevos, que sí se autorizan en cada firma.
    const d = await fetch(BASE + '/storage/v1/object/authenticated/comprobantes/' + ruta + '?cacheNonce=' + crypto.randomUUID(), { headers: { apikey: ANON, Authorization: 'Bearer ' + user.token } })
    return { estado: d.status, cuerpo: d.status === 200 ? await d.text() : '' }
  }

  // ---- Vía 1: sobrescribir los bytes de un archivo ya validado
  const rOv = nueva(hidB, 'pdf')
  await subir(B, rOv, pdfOriginal)
  const vOv = await validar(B, rOv)
  comprobar('BYP1-preparacion', 'el archivo queda validado y se descarga', vOv.estado === 200 && (await leer(B, rOv)).cuerpo.includes('% original'), String(vOv.estado))
  const ovPost = await subir(B, rOv, html, 'application/pdf', { 'x-upsert': 'true' })
  const ovPut = await subir(B, rOv, html, 'application/pdf', { 'x-upsert': 'true' }, 'PUT')
  const tras = await leer(B, rOv)
  comprobar('BYP1-upsert', 'no se pueden reemplazar los bytes validados (POST+upsert ni PUT)', ovPost.estado >= 400 && ovPut.estado >= 400 && tras.cuerpo.includes('% original') && !tras.cuerpo.includes('<script>'), ovPost.estado + '/' + ovPut.estado)
  const mover = await api('/storage/v1/object/move', { metodo: 'POST', token: B.token, cuerpo: { bucketId: 'comprobantes', sourceKey: rOv, destinationKey: nueva(hidB, 'pdf') } })
  comprobar('BYP1-mover', 'no se puede mover un archivo validado', mover.estado >= 400 && existe(rOv), String(mover.estado))
  const copia = nueva(hidB, 'pdf')
  const copiar = await api('/storage/v1/object/copy', { metodo: 'POST', token: B.token, cuerpo: { bucketId: 'comprobantes', sourceKey: rOv, destinationKey: copia } })
  if (copiar.estado < 400) rutasSubidas.push(copia)
  comprobar('BYP1-copiar', 'una copia de un archivo validado NO hereda la validación', copiar.estado >= 400 || (await leer(B, copia)).estado >= 400, String(copiar.estado))
  comprobar('BYP1-registro', 'el registro de validación sigue siendo uno solo e inmutable', filas(rOv) === 1)
  const regAjeno = await api('/rest/v1/validated_uploads?bucket=eq.comprobantes&path=eq.' + encodeURIComponent(rOv), { metodo: 'PATCH', token: B.token, cuerpo: { etag: 'x' }, cabeceras: { Prefer: 'return=representation' } })
  comprobar('BYP1-registro-cliente', 'el cliente no puede modificar ni borrar registros de validación', (regAjeno.estado >= 400 || (Array.isArray(regAjeno.json) && regAjeno.json.length === 0)) && filas(rOv) === 1)

  // ---- Vía 2: borrar y volver a subir en la misma ruta
  const firmaPrevia = await api('/storage/v1/object/sign/comprobantes/' + rOv, { metodo: 'POST', token: B.token, cuerpo: { expiresIn: 300 } })
  const delOv = await api('/storage/v1/object/comprobantes/' + rOv, { metodo: 'DELETE', token: B.token, crudo: '' })
  const reSube = await subir(B, rOv, html)
  comprobar('BYP2-reserva', 'tras borrar un archivo validado su ruta queda reservada: no se sube otro objeto ahí', reSube.estado >= 400 && !existe(rOv), 'borrar ' + delOv.estado + ' ' + delOv.texto.slice(0, 120) + ' / resubir ' + reSube.estado)
  comprobar('BYP2-descarga', 'la ruta reservada no sirve bytes nuevos', (await leer(B, rOv)).estado >= 400)
  if (firmaPrevia.json?.signedURL) {
    const viejo = await fetch(BASE + '/storage/v1' + firmaPrevia.json.signedURL)
    comprobar('BYP2-firma-previa', 'una URL firmada anterior no sirve contenido sustituido', viejo.status >= 400, String(viejo.status))
  }

  // ---- Vía 3: comprobantes históricos (identificados objeto por objeto; sin suplantación ni borrado)
  const rH = nueva(hidA, 'pdf')
  await subir(A, rH, pdfOriginal)
  // el histórico del script va adjunto a un gasto (como en producción): se vincula por SQL administrativo y se identifica como lo hace la migración
  sql("update public.expenses set receipt_path='" + rH + "' where id='" + idGastoA + "'")
  sql(SNAPSHOT_HISTORICO(rH))
  comprobar('BYP3-identificado', 'el comprobante histórico queda identificado explícitamente', sql("select count(*) from public.legacy_receipts where path='" + rH + "'") === '1')
  comprobar('BYP3-acceso-dueno', 'el hogar sigue viendo su comprobante histórico', (await leer(A, rH)).estado === 200)
  comprobar('BYP3-acceso-ajeno', 'otro hogar no lo ve', (await leer(B, rH)).estado >= 400)
  const histBorrado = await api('/storage/v1/object/comprobantes/' + rH, { metodo: 'DELETE', token: A.token, crudo: '' })
  const histResube = await subir(A, rH, html)
  comprobar('BYP3-suplantar', 'borrar y subir otro archivo en la ruta histórica no hereda el acceso', histResube.estado >= 400 && (await leer(A, rH)).estado >= 400, histBorrado.estado + '/' + histResube.estado)
  // cuarentena: un histórico inválido no se borra, pero deja de servirse
  const rQ = nueva(hidA, 'pdf')
  await subir(A, rQ, html)
  const gQ = await rpc(A, 'create_expense', { p: { description: 'Gasto con histórico dudoso', amount: 1, expense_date: hoy, ambito_id: c.ambA, categoria_id: c.catA, payment_method_id: c.medA, expense_type: 'variable', is_recurring: false }, p_key: crypto.randomUUID() })
  sql("update public.expenses set receipt_path='" + rQ + "' where id='" + gQ.json?.expense_id + "'")
  sql(SNAPSHOT_HISTORICO(rQ))
  const antesQ = (await leer(A, rQ)).estado
  const vQ = await validar(A, rQ)
  comprobar('BYP3-cuarentena', 'un histórico que no es un archivo válido NO se elimina: queda en cuarentena y deja de servirse', antesQ === 200 && vQ.estado === 422 && !existe(rQ) && existe(rQ + '.cuarentena') && (await leer(A, rQ)).estado >= 400 && (await leer(A, rQ + '.cuarentena')).estado >= 400 && sql("select review_status from public.legacy_receipts where path='" + rQ + "'") === 'rejected', antesQ + '/' + vQ.estado)
  const firmaQ = await api('/storage/v1/object/sign/comprobantes/' + rQ, { metodo: 'POST', token: A.token, cuerpo: { expiresIn: 60 } })
  comprobar('BYP3-cuarentena-firma', 'no se puede firmar un enlace (la vía que usa la aplicación) para un archivo en cuarentena', firmaQ.estado >= 400, String(firmaQ.estado))
  const hist = await rpc(A, 'listar_comprobantes_historicos', {})
  comprobar('BYP3-listado', 'el hogar puede listar sus históricos para revisarlos y B solo ve los suyos', hist.estado === 200 && hist.json.every((f) => f.path.startsWith(hidA)) && (await rpc(B, 'listar_comprobantes_historicos', {})).json.length === 0)
  const nuevoARutaHist = await rpc(B, 'create_expense', { p: { description: 'Usar ruta ajena', amount: 1, expense_date: hoy, ambito_id: ambB, categoria_id: catB, payment_method_id: medB, expense_type: 'variable', is_recurring: false, receipt_path: rH }, p_key: crypto.randomUUID() })
  comprobar('BYP3-adjuntar-ajeno', 'no se puede adjuntar un archivo histórico de otro hogar a un gasto propio', nuevoARutaHist.estado >= 400, String(nuevoARutaHist.estado))

  // ---- Vía 4: fallos, reintentos y concurrencia (fail-closed)
  const malo = await api('/functions/v1/validate-upload', { metodo: 'POST', token: B.token, cuerpo: { bucket: 'comprobantes' } })
  comprobar('BYP4-solicitud-invalida', 'una solicitud inválida no valida nada (400)', malo.estado === 400, String(malo.estado))
  const noExiste = nueva(hidB, 'pdf')
  const vNo = await validar(B, noExiste)
  comprobar('BYP4-inexistente', 'validar un archivo que no existe (eliminado) → 404 y ningún registro', vNo.estado === 404 && filas(noExiste) === 0, String(vNo.estado))
  const rIdem = nueva(hidB, 'pdf')
  await subir(B, rIdem, pdfOriginal)
  const [i1, i2] = [await validar(B, rIdem), await validar(B, rIdem)]
  comprobar('BYP4-idempotente', 'validar dos veces es idempotente (200 y un solo registro)', i1.estado === 200 && i2.estado === 200 && filas(rIdem) === 1, i1.estado + '/' + i2.estado)
  const rPar = nueva(hidB, 'pdf')
  await subir(B, rPar, pdfOriginal)
  const par = await Promise.all(Array.from({ length: 6 }, () => validar(B, rPar)))
  comprobar('BYP4-simultanea', 'seis validaciones simultáneas del mismo archivo: todas OK y un solo registro', par.every((x) => x.estado === 200) && filas(rPar) === 1, par.map((x) => x.estado).join(','))
  const rMalo = nueva(hidB, 'pdf')
  await subir(B, rMalo, html)
  const parMalo = await Promise.all(Array.from({ length: 6 }, () => validar(B, rMalo)))
  comprobar('BYP4-simultanea-invalida', 'seis validaciones simultáneas de un archivo inválido: ninguna lo aprueba y desaparece', parMalo.every((x) => [404, 409, 422].includes(x.estado)) && filas(rMalo) === 0 && !existe(rMalo), parMalo.map((x) => x.estado).join(','))
  const doble = nueva(hidB, 'pdf')
  const d1 = await subir(B, doble, pdfOriginal), d2 = await subir(B, doble, html)
  comprobar('BYP4-doble-subida', 'la segunda subida a la misma ruta se rechaza y conserva el original', d1.estado === 200 && d2.estado >= 400 && sql("select (metadata->>'size')::int from storage.objects where bucket_id='comprobantes' and name='" + doble + "'") === String(pdfOriginal.length), d1.estado + '/' + d2.estado)
  // Carrera: reemplazar el archivo mientras se valida. Invariante: nada descargable puede ser distinto de lo aprobado.
  let violaciones = 0, aprobados = 0
  for (let i = 0; i < 8; i++) {
    const ruta = nueva(hidB, 'pdf')
    await subir(B, ruta, pdfOriginal)
    const [v] = await Promise.all([
      validar(B, ruta),
      (async () => { await api('/storage/v1/object/comprobantes/' + ruta, { metodo: 'DELETE', token: B.token, crudo: '' }); await subir(B, ruta, html) })(),
    ])
    const d = await leer(B, ruta)
    if (v.estado === 200) aprobados++
    if (d.estado === 200 && !d.cuerpo.startsWith('%PDF')) violaciones++
  }
  comprobar('BYP4-carrera', 'reemplazar el archivo durante la validación nunca deja descargable un contenido no aprobado (8 carreras; aprobadas: ' + aprobados + ')', violaciones === 0, violaciones + ' violaciones')
  const pendiente = nueva(hidB, 'pdf')
  await subir(B, pendiente, pdfOriginal)
  comprobar('BYP4-pendiente', 'un archivo pendiente no se puede descargar mientras no se valide', (await leer(B, pendiente)).estado >= 400)
  const ajeno = nueva(hidA, 'pdf')
  await subir(A, ajeno, pdfOriginal)
  const [vB, rB] = [await validar(B, ajeno), await subir(B, ajeno, html, 'application/pdf', { 'x-upsert': 'true' }, 'PUT')]
  comprobar('BYP4-usuario-b', 'B no puede validar, reemplazar ni descargar archivos de A', vB.estado === 403 && rB.estado >= 400 && (await leer(B, ajeno)).estado >= 400 && filas(ajeno) === 0, vB.estado + '/' + rB.estado)
}
