import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { supabase } from '@/lib/supabase'
import { AuthShell } from './AuthShell'
import { errorDeRegistro } from './errorDeRegistro'
import { registroSchema, type RegistroValues } from './schemas'
import { useCaptcha } from './useCaptcha'

export function RegisterPage() {
  const [enviado, setEnviado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const captcha = useCaptcha()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegistroValues>({ resolver: zodResolver(registroSchema), defaultValues: { email: '', password: '', confirm: '' } })

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setError(null)
    try {
      const { error: e } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/`, captchaToken: captcha.token } })
      const mensaje = e ? errorDeRegistro(e) : null
      if (mensaje) return setError(mensaje)
      setEnviado(true)
    } catch {
      setError('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.')
    } finally {
      captcha.reiniciar()
    }
  })

  return (
    <AuthShell title="Crear cuenta" subtitle="Solo para personas de 18 años o más.">
      {enviado ? (
        <Alert tone="success">Revisa tu correo: si la dirección puede registrarse, recibirás un enlace para confirmar la cuenta.</Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Correo electrónico" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}</Field>
          <Field label="Contraseña" error={errors.password?.message} hint="Mínimo 10 caracteres, con mayúscula, minúscula y número.">{(p) => <Input {...p} type="password" autoComplete="new-password" {...register('password')} />}</Field>
          <Field label="Repite la contraseña" error={errors.confirm?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register('confirm')} />}</Field>
          {captcha.widget}
          <Button type="submit" loading={isSubmitting} disabled={!captcha.listo}>Crear cuenta</Button>
        </form>
      )}
      <Link to="/acceso" className="text-sm font-medium text-pri underline">Ya tengo cuenta: iniciar sesión</Link>
    </AuthShell>
  )
}
