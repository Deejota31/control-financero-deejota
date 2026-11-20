# OAuth (Google y Facebook): diagnóstico, política de vinculación y limitaciones

Fecha: 2026-11-20 · Estado: **implementado en código y probado sin credenciales**; **ningún proveedor está habilitado** (ni en local ni en producción) y el registro público sigue cerrado (`enable_signup = false`).

## 1. Qué existe
| Pieza | Dónde | Estado |
| --- | --- | --- |
| Botones Google/Facebook en el acceso | `AccesoSocial.tsx`, `LoginPage.tsx` | Solo se muestran los proveedores listados en `VITE_OAUTH_PROVIDERS` (vacío por defecto → no hay botones) |
| Inicio de sesión con redirección | `oauth.ts` (`signInWithOAuth`, PKCE) | Listo; el retorno vuelve a `/auth/callback` (origen y ruta fijos) |
| Retorno, cancelación y errores | `CallbackPage.tsx`, `mensajeErrorOAuth` | Mensajes claros sin filtrar el texto del proveedor; nunca navega a un destino tomado de la URL |
| Vincular / desvincular | `MetodosAcceso.tsx`, `politicaAcceso.ts` | Solo con sesión iniciada; confirma con contraseña si el inicio de sesión no es reciente (10 min); nunca se quita el último método |
| Contraseña local opcional (cuentas sociales) | `MetodosAcceso.tsx`, `profiles.password_set` | Listo |
| Salvaguardas en base de datos | migración `20261120000003` | Gancho `before_user_created` + disparador sobre `auth.identities` (rechazan identidades sin correo verificado) |
| Alta idempotente | `handle_new_user` | Un hogar, una membresía y un perfil por usuario, sin duplicados |

## 2. Política de vinculación (conservadora)
1. **No se vincula nada por coincidencia de correo desde la aplicación.** La única vía para unir un proveedor a una cuenta existente es `linkIdentity`, que exige sesión iniciada en esa cuenta.
2. **Reautenticación:** si el último inicio de sesión tiene más de 10 minutos, se pide la contraseña actual antes de vincular o desvincular. Una cuenta solo social (sin contraseña) debe volver a entrar con su proveedor.
3. **Correo verificado:** el gancho `before_user_created` y el disparador de `auth.identities` rechazan cualquier identidad social sin correo o con correo no verificado por el proveedor. Si el proveedor no entrega el dato `email_verified`, **se rechaza** (falla de forma segura).
4. **Sin duplicados:** el alta de perfil/hogar es idempotente (`handle_new_user`) y hay una pruebas de que un usuario tiene exactamente un hogar, una membresía y un perfil.
5. **Último método:** `unlinkIdentity` se bloquea en la interfaz si queda una sola identidad (la API de Supabase aplica la misma regla).
6. **Tokens:** no se guardan ni se muestran tokens del proveedor; la sesión usa PKCE y el código de un solo uso nunca queda en una tabla propia.

## 3. Limitación conocida y riesgo de apropiación de cuentas (A DECIDIR antes de abrir el acceso público)
Supabase Auth **vincula automáticamente** una identidad social nueva con una cuenta existente cuando el correo coincide y el proveedor lo declara verificado; **esa conducta no se puede desactivar con una opción**. Riesgos y controles:
- *Proveedor que marca como verificado un correo que no lo es* (caso típico: Facebook). Control: el disparador de `auth.identities` exige `email_verified = true` en la identidad; si Facebook no lo entrega, el acceso con Facebook **no funcionará hasta decidirlo** (preferible a un acceso inseguro).
- *Cuenta de correo/contraseña creada antes por un atacante con el correo de la víctima y sin confirmar.* Control: **activar la confirmación de correo antes de abrir el registro** (documentado en `CONFIGURACION_EXTERNA_AUTH.md`); mientras `enable_signup = false` no hay cuentas nuevas por esta vía.
- *El disparador sobre `auth.identities` no se pudo probar en el proyecto remoto* (solo en la base local): si el proyecto de producción no permite crearlo, queda el gancho `before_user_created` (cubre las cuentas nuevas pero **no** la vinculación automática a una cuenta existente). **Acción:** verificar en un proyecto de pruebas con credenciales reales antes de habilitar nada.
- Prueba obligatoria en el entorno de pruebas con credenciales oficiales: (a) Google con correo coincidente verificado, (b) Facebook con correo no verificado/ausente, (c) proveedor sin correo, (d) cuenta existente con contraseña, (e) dos proveedores sobre el mismo correo.

## 4. Escenarios probados vs. pendientes
| Escenario | Estado |
| --- | --- |
| Retorno con acceso cancelado / error del proveedor / correo no verificado / registro cerrado | **Probado** (E2E, retorno simulado) |
| Redirección PKCE con el `redirect_to` correcto y sin tokens en la URL | **Probado** (E2E) |
| Vincular con proveedor sin credenciales → rechazo claro del servidor | **Probado** (E2E, servidor local real) |
| Reglas de último método, reautenticación, proveedores habilitados | **Probado** (unitarias) |
| Rechazo de identidades sin correo verificado (gancho y disparador) | **Probado** (pgTAP) |
| Alta idempotente, sin hogares duplicados | **Probado** (pgTAP, E2E, auditoría de dos usuarios) |
| Inicio de sesión real con Google/Facebook, vinculación real, cuenta con ambos proveedores, correos coincidentes reales | **NO PROBADO**: requiere credenciales oficiales |
