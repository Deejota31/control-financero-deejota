import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router'
import { Alert } from '@/components/ui/Alert'
import { FullScreenLoader } from '@/components/ui/Spinner'
import { useAuth } from './AuthProvider'
import { AuthShell } from './AuthShell'
import { errorDeUrl, mensajeErrorOAuth, proveedorRecordado } from './oauth'

const PROVEEDORES = new Set(['google', 'facebook'])

/**
 * Destino del retorno de Google/Facebook (inicio de sesión y vinculación). Con error —acceso cancelado, correo no verificado, registro cerrado—
 * muestra un mensaje claro; sin error espera a que Supabase termine de canjear el código y entra. Nunca navega a un destino tomado de la URL.
 */
export function CallbackPage() {
  const { status } = useAuth()
  const { search, hash } = useLocation()
  const [params] = useSearchParams()
  const vinculo = params.get('vinculo') === '1'
  const proveedor = params.get('proveedor')
  const error = useMemo(() => errorDeUrl(search, hash), [search, hash])
  const [agotado, setAgotado] = useState(false)

  useEffect(() => {
    const t = window.setTimeout(() => setAgotado(true), 15000)
    return () => window.clearTimeout(t)
  }, [])

  const volver = vinculo && status === 'authenticated' ? { a: '/configuracion?seccion=cuenta', texto: 'Volver a Configuración' } : { a: '/acceso', texto: 'Volver a iniciar sesión' }

  if (error) {
    return (
      <AuthShell title={vinculo ? 'No se pudo vincular' : 'No se pudo iniciar sesión'} tituloPestana="Acceso">
        <Alert tone="error">{mensajeErrorOAuth(error, proveedor && PROVEEDORES.has(proveedor) ? (proveedor as 'google' | 'facebook') : proveedorRecordado())}</Alert>
        <Link to={volver.a} replace className="text-sm font-medium text-pri underline">{volver.texto}</Link>
      </AuthShell>
    )
  }
  if (status === 'authenticated') return <Navigate to={vinculo ? '/configuracion?seccion=cuenta&vinculado=1' : '/'} replace />
  if (status === 'loading' && !agotado) return <FullScreenLoader label="Completando tu acceso…" />
  return (
    <AuthShell title="No se pudo iniciar sesión" tituloPestana="Acceso">
      <Alert tone="error">No pudimos completar el acceso. Inténtalo de nuevo o entra con tu correo.</Alert>
      <Link to="/acceso" replace className="text-sm font-medium text-pri underline">Volver a iniciar sesión</Link>
    </AuthShell>
  )
}
