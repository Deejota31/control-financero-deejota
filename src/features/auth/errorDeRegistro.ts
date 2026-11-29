/** Respuesta del servidor al registro → mensaje. `null` = respuesta neutra de éxito: nunca se revela si un correo ya tiene cuenta. */
export function errorDeRegistro(e: { code?: string; status?: number }): string | null {
  if (e.code === 'user_already_exists' || e.code === 'email_exists') return null
  if (e.code === 'signup_disabled') return 'El registro de cuentas nuevas no está disponible.'
  if (e.code === 'weak_password') return 'La contraseña es demasiado débil. Usa letras, números y más caracteres.'
  if (e.code === 'captcha_failed') return 'No se pudo comprobar la verificación. Inténtalo de nuevo.'
  if (e.status === 429) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
  return 'No se pudo crear la cuenta. Inténtalo de nuevo.'
}
