# 13. Informe de cierre de P0 (verificaciones previas en staging)

Fecha: 2026-11-26 · Rama `develop`, commit `b331d4a` (los archivos de esta fase siguen **sin commitear**) · Ejecutado por la persona responsable con `scripts/staging/ejecutar-p0.ps1`.
**Resultado: P0 sin hallazgos bloqueantes** (24 comprobaciones: 16 correctas, 8 informativas, 0 fallidas). **Solo lectura: no se aplicó ninguna migración, no se desplegó ninguna función, no se crearon usuarios y no se tocó producción.** P1 **no** se ha iniciado.
Evidencia: `qa/staging/p0-2026-11-26T19-52-51-096Z.json` (no versionado; sin cadenas de conexión ni claves; SHA-256 `7e3aae6c9c57cce0…`) y capturas del panel.

## 1. Proyecto y entorno verificados
| Dato | Valor | Cómo se comprobó |
| --- | --- | --- |
| Proyecto / referencia | `deejota-staging` / `livyghtwnlnbjbupxjrg` (distinta de producción) | Script (A1) y captura |
| Organización / plan | Deejota Staging / Free, cómputo Nano | Captura (el script no puede verlo) |
| Región | `us-east-1`, igual que producción | Captura y host del pooler (A2) |
| Servidor | PostgreSQL 17.12 | Script (B5) |
| Aislamiento | Sin referencia de producción en las variables de la sesión; directorio de trabajo temporal sin enlace | Script (A4, E0) |
| GitHub | Staging sin repositorio conectado | Captura |
| Copias de seguridad | Ninguna | Captura |

## 2. Limpieza
Disparadores, funciones y políticas de prueba: **0, 0, 0** (SQL Editor y script B3). Usuarios 0, tablas en `public` 0, objetos de Storage 0, buckets 0 (B1).

## 3. Estado de Auth
| Ajuste | Estado | Evidencia |
| --- | --- | --- |
| Registro de nuevos usuarios | Desactivado | Script C1 (desde fuera) y captura |
| Proveedores además de email | Ninguno (Google y Facebook deshabilitados) | Script C2 y capturas |
| Confirmación de correo | Exigida | Script C3 |
| Usuarios anónimos / teléfono | Desactivados | Script C4 |
| Vinculación manual | Activada | Captura 2026-11-20 (no visible desde fuera) |
| Contraseña | Mínimo 10; minúsculas, mayúsculas y números | Captura 2026-11-26 |
| Enlaces mágicos y OTP por correo | Apagados | Captura 2026-11-26 |
| Auth Hooks | Ninguno | Captura 2026-11-20 |
Durante P0 la persona responsable **restableció la contraseña de la base de datos de staging** (no la recordaba). Es el único cambio hecho en staging, lo hizo ella en el panel y no afecta a nada más.

## 4. Historial remoto de migraciones
La tabla `supabase_migrations.schema_migrations` **no existe** (base nueva): ninguna migración aplicada. Ni el listado ni el dry-run la crearon (E3). No se usó ninguna reparación.

## 5. Dry-run del lote A1
**8 migraciones listadas, exactamente las 8 de A1 y en orden** (E2): `20261025000001`, `…025000002`, `…026000001` a `…026000006`. No se creó ninguna tabla (E4).

## 6. Comparación de huellas
- **Archivos:** SHA-256 de las 36 migraciones **idéntico** al inventario del plan (D2); carpeta sin cambios respecto al commit (D3).
- **Esquema:** **no se ha comparado en staging.** La huella de `02_huella_esquema.sql` solo es comparable con la referencia **después del lote F**; P0 no tomó una huella de partida. Referencia disponible (comprobada en instalación desde cero): 41 tablas, 463 columnas, 92 funciones, 60 políticas, 61 disparadores, 0 tablas sin RLS, 0 `SECURITY DEFINER` sin `search_path`, 0 privilegios de `anon`, 2 buckets.
- Opcional antes de P1 (solo lectura): ejecutar `02_huella_esquema.sql` en el SQL Editor para dejar la línea base de la plataforma vacía.

## 7. Incidencia durante P0
La primera ejecución marcó ✘ en E2 («0 migraciones»). **Defecto del script, no del proyecto:** la CLI responde en texto en una terminal normal y en JSON cuando detecta un agente; la validación previa se hizo bajo detección de agente. Corregido pidiendo el formato JSON explícito y haciendo que una salida no interpretable falle; reproducido y comprobado en local; la segunda ejecución fue correcta. Antes de ejecutar P0 se había corregido además un defecto que podía imprimir la contraseña en un mensaje de error (doc. 12 §0c).

## 8. Riesgos abiertos
| ID | Riesgo | Efecto en P1 |
| --- | --- | --- |
| R-21 | El repositorio local está enlazado a **producción** | Mitigado con destino explícito y directorio temporal; un comando mal escrito desde la raíz es el peligro principal |
| R-23 | **Nuevo:** el proyecto de **producción** tiene un repositorio de GitHub conectado; según su configuración, un merge podría aplicar migraciones a producción automáticamente **[VERIFICAR en Settings → Integrations, sin cambiar nada]** | No afecta a P1; **bloquea cualquier merge a `main`** hasta revisarlo |
| R-24 | **No cubierto por la prueba de permisos:** disparador sobre `auth.users` (migración 1) e `insert` en `storage.buckets` (migración 8) | Es el riesgo propio de P1. Si falla la 1, no se aplica nada; si falla la 8, quedan aplicadas 1–7 |
| — | Un lote no es atómico (cada archivo sí; comprobado en local, no en el servicio alojado) | La recuperación se razona por archivo |
| — | Plan Free: sin copias de seguridad; pausa por inactividad | Staging es desechable (recrear el proyecto); comprobar que no está pausado antes de P1 |
| R-22 | La cadena de conexión es argumento de la CLI mientras corre | Rotar la contraseña al cerrar la fase |
| R-12 | Claves nuevas frente a la verificación JWT de las funciones | Afecta a P5, no a P1 |
| — | M-01 **sin validar en remoto**; OAuth, SMTP, CAPTCHA y legal pendientes | Siguen bloqueando el registro público |

## 9. Recomendación para P1
**Recomiendo autorizar P1 (solo el lote A1, migraciones 1–8)**, porque la base está vacía y sin historial, el destino está verificado, los archivos coinciden con el inventario, el dry-run real lista exactamente A1 y el método se ensayó completo en local con la misma versión de la CLI. El coste de un fallo es bajo: no hay datos que perder y el proyecto puede recrearse.
**Condiciones:**
1. Autorización expresa «Autorizo P1».
2. Aplicar con un asistente equivalente al de P0 (**por preparar y revisar con tu permiso**): repite las comprobaciones, muestra el dry-run, exige que liste exactamente A1, pide una confirmación escrita, aplica **solo** A1 y ejecuta los postchecks. Evita copiar comandos a mano con el repositorio enlazado a producción.
3. Postchecks (doc. 12 §8): historial = 8 versiones; 0 tablas sin RLS; disparador `on_auth_user_created`; bucket `comprobantes` privado de 5 MiB y sus 4 políticas.
4. Detenerse ante cualquier criterio del doc. 12 §18. **No** continuar a P2.
**No recomendado ahora:** el ensayo de fallo controlado en staging (escribe en el proyecto y la atomicidad ya se observó en local).
