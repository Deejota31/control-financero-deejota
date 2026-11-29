import { ErrorState } from '@/components/ui/States'
import { Cargando, SkFilas } from '@/components/ui/Skeletons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Link2, Mail, Unlink } from 'lucide-react'
import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { FacebookLogo, GoogleLogo } from '@/components/brand/LogosSociales'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { claves } from '@/lib/consultas'
import { supabase } from '@/lib/supabase'
import { usePerfil } from '@/features/perfil/usePerfil'
import { useAuth } from './AuthProvider'
import { evaluarMetodos } from './politicaAcceso'
import { NOMBRES_PROVEEDOR, proveedoresHabilitados, vincularOAuth, type IdProveedor } from './oauth'
import { PasswordForm } from './PasswordForm'
import { useCaptcha } from './useCaptcha'

const LOGOS: Record<IdProveedor, ComponentType<{ className?: string }>> = { google: GoogleLogo, facebook: FacebookLogo }

type Accion = { tipo: 'vincular'; id: IdProveedor } | { tipo: 'desvincular'; id: IdProveedor }

/**
 * Métodos de acceso de la cuenta. Política conservadora: no se vincula nada automáticamente por coincidencia de correo; vincular o desvincular
 * solo ocurre con la sesión iniciada y tras confirmar la identidad si el inicio de sesión no es reciente; nunca se puede quitar el último método.
 */
export function MetodosAcceso() {
  const { user } = useAuth()
  const perfil = usePerfil()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const habilitados = useMemo(() => proveedoresHabilitados(), [])
  const [pendiente, setPendiente] = useState<Accion | null>(null)
  const [clave, setClave] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [ultimoInicio, setUltimoInicio] = useState<string | null>(null)
  const captcha = useCaptcha()

  const identidades = useQuery({
    queryKey: ['identidades', user?.id ?? null],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error: e } = await supabase.auth.getUserIdentities()
      if (e) throw e
      return data.identities
    },
  })

  const vinculado = params.get('vinculado') === '1'
  useEffect(() => {
    if (!vinculado) return
    toast.success('Cuenta vinculada.')
    void qc.invalidateQueries({ queryKey: ['identidades'] })
    setParams((p) => { p.delete('vinculado'); return p }, { replace: true })
  }, [vinculado, qc, setParams])

  const estado = useMemo(
    () => evaluarMetodos({
      identidades: (identidades.data ?? []).map((i) => ({ provider: i.provider, correo: (i.identity_data as { email?: string } | undefined)?.email })),
      passwordSet: perfil.data?.password_set ?? true,
      habilitados,
      ultimoInicio: ultimoInicio ?? user?.last_sign_in_at,
    }),
    [identidades.data, perfil.data?.password_set, habilitados, ultimoInicio, user?.last_sign_in_at],
  )

  async function ejecutar(a: Accion) {
    setError(null)
    setTrabajando(true)
    try {
      if (a.tipo === 'vincular') {
        const r = await vincularOAuth(a.id) // redirige al proveedor; al volver, /auth/callback?vinculo=1
        if (r.error) setError(r.error)
        return
      }
      const identidad = identidades.data?.find((i) => i.provider === a.id)
      if (!identidad) return setError('Ese método ya no está vinculado.')
      const { error: e } = await supabase.auth.unlinkIdentity(identidad)
      if (e) return setError('No se pudo desvincular. Inténtalo de nuevo.')
      toast.success(`${NOMBRES_PROVEEDOR[a.id]} desvinculado.`)
      await qc.invalidateQueries({ queryKey: ['identidades'] })
    } finally {
      setTrabajando(false)
      setPendiente(null)
    }
  }

  function pedir(a: Accion) {
    setError(null)
    if (a.tipo === 'desvincular' && !estado.puedeDesvincular(a.id)) return
    if (estado.requiereConfirmar) return setPendiente(a)
    void ejecutar(a)
  }

  async function confirmar() {
    if (!pendiente || !user?.email) return
    setError(null)
    setTrabajando(true)
    const { data, error: e } = await supabase.auth.signInWithPassword({ email: user.email, password: clave, options: { captchaToken: captcha.token } })
    captcha.reiniciar()
    setTrabajando(false)
    if (e) return setError('La contraseña no es correcta.')
    setClave('')
    setUltimoInicio(data.user?.last_sign_in_at ?? new Date().toISOString())
    await ejecutar(pendiente)
  }

  if (identidades.isPending) return <Cargando etiqueta="Cargando métodos de acceso"><SkFilas n={2} /></Cargando>
  if (identidades.isError) return <ErrorState message="No se pudieron cargar tus métodos de acceso." onRetry={() => void identidades.refetch()} />

  const correoIdentidad = (id: string) => (identidades.data.find((i) => i.provider === id)?.identity_data as { email?: string } | undefined)?.email
  const filas: { id: 'email' | IdProveedor; etiqueta: string; detalle: string; activo: boolean }[] = [
    { id: 'email', etiqueta: 'Correo y contraseña', detalle: estado.tieneContrasena ? (user?.email ?? '') : 'Aún no has creado una contraseña', activo: estado.tieneContrasena },
    ...(['google', 'facebook'] as const)
      .filter((id) => estado.vinculados.has(id) || habilitados.has(id))
      .map((id) => ({ id, etiqueta: NOMBRES_PROVEEDOR[id], detalle: estado.vinculados.has(id) ? (correoIdentidad(id) ?? 'Vinculado') : 'No vinculado', activo: estado.vinculados.has(id) })),
  ]

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2" aria-label="Métodos de acceso">
        {filas.map((f) => {
          const Logo = f.id === 'email' ? null : LOGOS[f.id]
          return (
            <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2">{Logo ? <Logo className="size-5" /> : <Mail className="size-5 text-pri" aria-hidden="true" />}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{f.etiqueta}</p>
                <p className="truncate text-xs text-muted">{f.detalle}</p>
              </div>
              {f.id !== 'email' && (f.activo ? (
                estado.puedeDesvincular(f.id) ? (
                  <Button variant="secondary" disabled={trabajando} onClick={() => pedir({ tipo: 'desvincular', id: f.id as IdProveedor })} aria-label={`Desvincular ${f.etiqueta}`}><Unlink className="size-4" aria-hidden="true" />Desvincular</Button>
                ) : (
                  <span className="text-xs text-muted">Es tu único método de acceso</span>
                )
              ) : (
                <Button variant="secondary" disabled={trabajando} onClick={() => pedir({ tipo: 'vincular', id: f.id as IdProveedor })} aria-label={`Vincular ${f.etiqueta}`}><Link2 className="size-4" aria-hidden="true" />Vincular</Button>
              ))}
            </li>
          )
        })}
      </ul>
      {habilitados.size === 0 && <p className="text-xs text-muted">El acceso con Google y Facebook aún no está disponible en esta instalación.</p>}
      {error && <Alert tone="error">{error}</Alert>}

      {pendiente && (
        <form className="flex flex-col gap-3 rounded-lg border border-pri/40 bg-pri-soft p-4" onSubmit={(e) => { e.preventDefault(); void confirmar() }}>
          <p className="text-sm font-medium">Por seguridad, confirma que eres tú antes de {pendiente.tipo === 'vincular' ? 'vincular' : 'desvincular'} {NOMBRES_PROVEEDOR[pendiente.id]}.</p>
          {estado.confirmaConContrasena ? (
            <>
              <Field label="Tu contraseña actual">{(p) => <PasswordInput {...p} icono={KeyRound} autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} />}</Field>
              {captcha.widget}
              <div className="flex gap-2"><Button type="submit" loading={trabajando} disabled={!clave || !captcha.listo}>Confirmar</Button><Button variant="ghost" onClick={() => { setPendiente(null); setClave('') }}>Cancelar</Button></div>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">Tu cuenta no tiene contraseña. Cierra sesión y vuelve a entrar con tu proveedor; después podrás continuar.</p>
              <Button variant="ghost" className="w-fit" onClick={() => setPendiente(null)}>Entendido</Button>
            </>
          )}
        </form>
      )}

      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <h3 className="font-display text-base font-bold">{perfil.data?.password_set === false ? 'Crear una contraseña (opcional)' : 'Cambiar contraseña'}</h3>
        {perfil.data?.password_set === false && <p className="text-sm text-muted">Te permite entrar también con tu correo, sin depender de un proveedor.</p>}
        <PasswordForm
          submitLabel={perfil.data?.password_set === false ? 'Crear contraseña' : 'Cambiar contraseña'}
          onDone={async () => {
            await supabase.rpc('mark_password_set')
            await qc.invalidateQueries({ queryKey: claves.perfil(user?.id) })
            toast.success('Contraseña actualizada.')
          }}
        />
      </div>
    </div>
  )
}
