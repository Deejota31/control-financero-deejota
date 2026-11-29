import { Cargando, SkFilas, SkTexto, SkTitulo } from '@/components/ui/Skeletons'
import { FileText, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { ErrorState } from '@/components/ui/States'
import { formatFecha } from '@/lib/format'
import { ETIQUETA_FINALIDAD, REVOCABLES, ultimoPorFinalidad, useConsentimientos, useDocumentosLegales, useRegistrarConsentimiento, type Finalidad } from './consentimientos'
import { EliminarCuenta } from './EliminarCuenta'
import { SolicitudesDatos } from './SolicitudesDatos'

/**
 * Documentos legales, consentimientos vigentes y derechos sobre los datos. Solo muestra lo que existe: no hay textos legales definitivos
 * publicados hasta su validación jurídica, y cada derecho remite a la función real de la app (o dice que aún no está disponible).
 */
export function PanelPrivacidad() {
  const docs = useDocumentosLegales()
  const consentimientos = useConsentimientos()
  const registrar = useRegistrarConsentimiento()

  if (docs.isPending || consentimientos.isPending) return <Cargando etiqueta="Cargando privacidad"><SkTitulo /><SkFilas n={2} /><SkTexto lineas={3} /></Cargando>
  if (docs.isError || consentimientos.isError) return <ErrorState message="No se pudo cargar la información de privacidad." onRetry={() => { void docs.refetch(); void consentimientos.refetch() }} />
  const vigentes = [...ultimoPorFinalidad(consentimientos.data).values()]

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="priv-docs" className="flex flex-col gap-2">
        <h3 id="priv-docs" className="font-display text-base font-bold">Documentos legales</h3>
        {docs.data.length === 0 ? (
          <p className="text-sm text-muted">Los Términos y Condiciones, la Política de Privacidad y, si corresponde, la Política de Cookies se publicarán aquí antes de abrir el registro.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {docs.data.map((d) => (
              <li key={`${d.doc_type}-${d.version}`} className="flex items-center gap-3 rounded-lg border border-line p-3 text-sm">
                <FileText className="size-4 shrink-0 text-pri" aria-hidden="true" />
                <a href={d.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-medium underline">{d.title}</a>
                <span className="shrink-0 text-xs text-muted">v{d.version}{d.published_at ? ` · ${formatFecha(d.published_at.slice(0, 10), 'dd/MM/yyyy')}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="priv-cons" className="flex flex-col gap-2">
        <h3 id="priv-cons" className="font-display text-base font-bold">Tus consentimientos</h3>
        {vigentes.length === 0 ? (
          <p className="text-sm text-muted">Todavía no has registrado ninguno.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {vigentes.map((c) => (
              <li key={c.purpose} className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3 text-sm">
                <ShieldCheck className={c.granted ? 'size-4 shrink-0 text-ok' : 'size-4 shrink-0 text-muted'} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{ETIQUETA_FINALIDAD[c.purpose] ?? c.purpose}</p>
                  <p className="text-xs text-muted">{c.granted ? 'Otorgado' : 'Revocado'} el {formatFecha(c.created_at.slice(0, 10), 'dd/MM/yyyy')}{c.doc_version ? ` · versión ${c.doc_version}` : ''}</p>
                </div>
                {c.granted && REVOCABLES.includes(c.purpose) && (
                  <Button variant="secondary" loading={registrar.isPending} onClick={() => registrar.mutate({ finalidad: c.purpose as Finalidad, otorgado: false }, { onSuccess: () => toast.success('Consentimiento revocado.'), onError: () => toast.error('No se pudo revocar. Inténtalo de nuevo.') })}>Revocar</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="priv-der" className="flex flex-col gap-2">
        <h3 id="priv-der" className="font-display text-base font-bold">Tus derechos sobre tus datos</h3>
        <ul className="flex flex-col gap-1.5 text-sm">
          <li><b>Acceso y portabilidad:</b> descarga tus datos en <Link className="font-medium text-pri underline" to="/configuracion?seccion=exportar">Exportar datos</Link>.</li>
          <li><b>Rectificación:</b> corrige tu alias y preferencias en <Link className="font-medium text-pri underline" to="/configuracion?seccion=perfil">Perfil y preferencias</Link>; tus gastos, fondos y eventos se editan desde sus pantallas.</li>
          <li><b>Cancelación (eliminar tus datos o tu cuenta) y oposición:</b> envía una solicitud aquí abajo. Los plazos y el canal alternativo se informarán con el aviso de privacidad definitivo.</li>
        </ul>
        <p className="text-xs text-muted">Personas menores de 18 años no pueden crear cuenta. Evita escribir datos sensibles de terceros, en especial de menores, en descripciones, notas y comprobantes.</p>
      </section>

      <SolicitudesDatos />
      <EliminarCuenta />
    </div>
  )
}
