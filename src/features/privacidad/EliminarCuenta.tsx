import { Cargando, SkTexto } from '@/components/ui/Skeletons'
import { KeyRound, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCaptcha } from '@/features/auth/useCaptcha'
import { usePerfil } from '@/features/perfil/usePerfil'
import { supabase } from '@/lib/supabase'
import { FRASE_ELIMINAR, eliminarCuenta, useEliminacionHabilitada } from './derechos'

/**
 * Eliminación de la cuenta por su titular. Solo aparece operativa si el servicio la habilitó (hasta entonces, se pide mediante una solicitud).
 * Exige la contraseña (el servidor comprueba que el inicio de sesión sea reciente) y escribir la frase de confirmación.
 */
export function EliminarCuenta() {
  const habilitada = useEliminacionHabilitada()
  const [abierto, setAbierto] = useState(false)
  return (
    <section aria-labelledby="priv-baja" className="flex flex-col gap-2">
      <h3 id="priv-baja" className="font-display text-base font-bold">Eliminar mi cuenta</h3>
      {habilitada.isPending ? <Cargando etiqueta="Cargando"><SkTexto /></Cargando> : habilitada.data ? (
        <>
          <p className="text-sm text-muted">Borra tu cuenta, tu hogar, tus gastos, fondos, eventos y archivos. No se puede deshacer.</p>
          <Button variant="secondary" className="w-fit text-bad" onClick={() => setAbierto(true)}><Trash2 className="size-4" aria-hidden="true" /> Eliminar mi cuenta</Button>
        </>
      ) : (
        <p className="text-sm text-muted">Todavía no se puede hacer desde la aplicación. Envía una solicitud de cancelación en el apartado anterior.</p>
      )}
      {abierto && <DialogoEliminar onCerrar={() => setAbierto(false)} />}
    </section>
  )
}

function DialogoEliminar({ onCerrar }: { onCerrar: () => void }) {
  const { user, signOut } = useAuth()
  const perfil = usePerfil()
  const conContrasena = perfil.data?.password_set ?? true
  const [clave, setClave] = useState('')
  const [frase, setFrase] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const captcha = useCaptcha()
  const listo = frase === FRASE_ELIMINAR && (!conContrasena || (clave.length > 0 && captcha.listo))

  async function confirmar() {
    if (!listo || trabajando) return
    setError(null)
    setTrabajando(true)
    try {
      if (conContrasena && user?.email) {
        const { error: e } = await supabase.auth.signInWithPassword({ email: user.email, password: clave, options: { captchaToken: captcha.token } })
        captcha.reiniciar()
        if (e) return setError('La contraseña no es correcta.')
      }
      const r = await eliminarCuenta(frase)
      if (!r.ok) return setError(r.mensaje!)
      toast.success('Tu cuenta y tus datos se eliminaron.')
      await signOut()
    } catch {
      setError('No se pudo completar la eliminación. Vuelve a intentarlo.')
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && !trabajando && onCerrar()} title="Eliminar mi cuenta" description="Esta acción es permanente.">
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void confirmar() }}>
        <p className="text-sm">Se borrarán tus gastos, fondos, eventos, comprobantes, foto y acceso. Si quieres conservar una copia, <Link className="font-medium text-pri underline" to="/configuracion?seccion=exportar" onClick={onCerrar}>descarga antes todos tus datos</Link>.</p>
        {conContrasena ? (
          <Field label="Tu contraseña actual">{(p) => <PasswordInput {...p} icono={KeyRound} autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} />}</Field>
        ) : (
          <p className="text-sm text-muted">Tu cuenta no tiene contraseña: para confirmar que eres tú, cierra sesión, vuelve a entrar con tu proveedor y repite este paso antes de 10 minutos.</p>
        )}
        {conContrasena && captcha.widget}
        <Field label={`Escribe ${FRASE_ELIMINAR} para confirmar`}>{(p) => <Input {...p} autoComplete="off" value={frase} onChange={(e) => setFrase(e.target.value)} />}</Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onCerrar} disabled={trabajando}>Cancelar</Button>
          <Button type="submit" variant="danger" loading={trabajando} disabled={!listo}>Eliminar definitivamente</Button>
        </div>
      </form>
    </Modal>
  )
}
