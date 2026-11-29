import { Cargando, SkFilas } from '@/components/ui/Skeletons'
import { useState } from 'react'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Combobox } from '@/components/ui/Combobox'
import { Field } from '@/components/ui/Field'
import { ErrorState, Pill } from '@/components/ui/States'
import { formatFecha } from '@/lib/format'
import { ETIQUETA_ESTADO, MAX_DETALLE, TIPOS_SOLICITUD, estaAbierta, mensajeSolicitud, useAccionSolicitud, useSolicitudes, type TipoSolicitud } from './derechos'

const OPCIONES = Object.entries(TIPOS_SOLICITUD).map(([value, label]) => ({ value, label }))

/** Solicitudes sobre los datos personales: crear, seguir su estado, leer la respuesta y retirarlas. No promete plazos: los define el aviso de privacidad. */
export function SolicitudesDatos() {
  const solicitudes = useSolicitudes()
  const { crear, retirar } = useAccionSolicitud()
  const [tipo, setTipo] = useState<TipoSolicitud>('acceso')
  const [detalle, setDetalle] = useState('')
  const [error, setError] = useState<string | null>(null)

  function enviar() {
    setError(null)
    crear.mutate({ tipo, detalle }, {
      onSuccess: () => { setDetalle(''); toast.success('Solicitud registrada.') },
      onError: (e) => setError(mensajeSolicitud(e)),
    })
  }

  return (
    <section aria-labelledby="priv-sol" className="flex flex-col gap-3">
      <h3 id="priv-sol" className="font-display text-base font-bold">Solicitudes sobre tus datos</h3>
      <form className="flex flex-col gap-3 rounded-lg border border-line p-3" onSubmit={(e) => { e.preventDefault(); enviar() }}>
        <Field label="Tipo de solicitud">
          {(p) => <Combobox id={p.id} value={tipo} options={OPCIONES} searchable={false} placeholder="Elegir tipo" onChange={(v) => v && setTipo(v as TipoSolicitud)} />}
        </Field>
        <Field label="Qué necesitas" hint={`Máximo ${MAX_DETALLE} caracteres. No incluyas contraseñas ni datos de tarjetas.`}>
          {(p) => <textarea {...p} rows={3} maxLength={MAX_DETALLE} value={detalle} onChange={(e) => setDetalle(e.target.value)} className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-fg" />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" className="w-fit" loading={crear.isPending} disabled={!detalle.trim()}>Enviar solicitud</Button>
      </form>

      {solicitudes.isPending ? <Cargando etiqueta="Cargando solicitudes"><SkFilas n={2} /></Cargando> : solicitudes.isError ? (
        <ErrorState message="No se pudieron cargar tus solicitudes." onRetry={() => void solicitudes.refetch()} />
      ) : solicitudes.data.length === 0 ? (
        <p className="text-sm text-muted">No tienes solicitudes registradas.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Tus solicitudes">
          {solicitudes.data.map((s) => (
            <li key={s.id} className="flex flex-col gap-1.5 rounded-lg border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 font-medium">{TIPOS_SOLICITUD[s.type as TipoSolicitud] ?? s.type}</p>
                <Pill tone={estaAbierta(s.status) ? 'warn' : s.status === 'atendida' ? 'ok' : 'neutral'}>{ETIQUETA_ESTADO[s.status] ?? s.status}</Pill>
              </div>
              <p className="text-xs text-muted">Enviada el {formatFecha(s.created_at.slice(0, 10), 'dd/MM/yyyy')}</p>
              {s.detail && <p className="break-words">{s.detail}</p>}
              {s.response && <p className="break-words rounded-md bg-surface-2 p-2"><b>Respuesta:</b> {s.response}</p>}
              {estaAbierta(s.status) && (
                <Button variant="ghost" className="w-fit" loading={retirar.isPending && retirar.variables === s.id}
                  onClick={() => retirar.mutate(s.id, { onSuccess: () => toast.success('Solicitud retirada.'), onError: (e) => toast.error(mensajeSolicitud(e)) })}>Retirar solicitud</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
