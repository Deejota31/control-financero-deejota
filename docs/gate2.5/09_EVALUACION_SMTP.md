# 9. Evaluación del proveedor SMTP (sin contratar nada)

> Evaluación **de criterio**, hecha sin consultar las páginas de precios ni cuentas reales: todo precio, límite o región es **[VERIFICAR]** en la fuente oficial antes de decidir. No se contrata, registra ni activa ningún proveedor sin tu autorización (acción 6).

## 9.1 Qué necesita Deejota Finanzas del correo
Solo correo **transaccional** de Supabase Auth: confirmación de correo, recuperación de contraseña, cambio de correo, aviso de cambio de contraseña. Volumen bajo (decenas/día en pruebas; cientos/día al lanzar). Supabase se conecta por **SMTP** (host, puerto, usuario, contraseña). Requisitos:
1. SMTP estándar con TLS (587/465).
2. Dominio propio verificable con **SPF, DKIM** y política **DMARC** (para entregabilidad y para que Google/Microsoft no lo manden a spam).
3. Entorno de pruebas separado del de producción (otro dominio/subdominio y otra clave de API).
4. Registro de entrega/rebotes y supresión automática de rebotes y quejas.
5. Sin marketing ni pie de publicidad en correos transaccionales.
6. Región/jurisdicción del proveedor conocida (se anota en el inventario de encargados; doc. 5, §5.4).
7. Costo bajo y predecible; sin tarjeta obligatoria para pruebas, si es posible.

## 9.2 Comparación (criterio general; verificar cada celda)
| Proveedor | Encaja con | Puntos a favor | Puntos en contra / dudas | Veredicto |
| --- | --- | --- | --- | --- |
| **Resend** | SMTP + API; dominios con SPF/DKIM guiados | Configuración simple, buena documentación para Supabase, nivel gratuito de pruebas **[VERIFICAR límites diarios/mensuales]** | Proveedor relativamente joven; revisar región de envío y política de retención | **Recomendado para staging**; candidato a producción |
| **Postmark** | Transaccional puro | Reputación de entregabilidad y separación transaccional/difusión, buen *dashboard* de eventos | Sin nivel gratuito amplio **[VERIFICAR]**; precio por volumen mínimo | **Mejor opción de producción si priorizas entregabilidad**; para staging, solo si su plan de prueba basta |
| **Amazon SES** | SMTP/API | Muy barato a escala; control total | Cuenta AWS con método de pago; salida de *sandbox* a solicitar; más configuración (DKIM, MAIL FROM, reputación) | Solo si ya usas AWS; excesivo ahora |
| **Brevo** | SMTP | Nivel gratuito generoso **[VERIFICAR]**; SMTP directo | Orientado a marketing; riesgo de marca/pie en el gratuito; entregabilidad variable | Alternativa de respaldo |
| **Mailgun / SendGrid** | SMTP/API | Conocidos | Cambios frecuentes de planes gratuitos **[VERIFICAR]**; panel más pesado | No prioritarios |
| **SMTP integrado de Supabase** | Pruebas rápidas | Cero configuración | Limitado a muy pocos correos por hora, remitente genérico, sin SPF/DKIM propios, **no apto** para probar C-01…C-03 ni producción | Solo para humo; **no** sirve como evidencia de entregabilidad |

## 9.3 Recomendación y plan
1. **Staging:** Resend (o el de mejor plan de prueba verificado), con un **subdominio de envío exclusivo** `mail-staging.<dominio>`; clave de API/SMTP propia de staging; remitente `no-reply@mail-staging.<dominio>`.
2. **Producción (Gate posterior):** decidir entre el mismo proveedor y Postmark con evidencia de entregabilidad de staging (C-01…C-05); dominio y claves **distintos**.
3. DNS: SPF, DKIM (los entrega el proveedor) y DMARC en `p=none` con informes `rua` al inicio, endurecer a `quarantine`/`reject` tras observar (doc. 3, §3.5).
4. Rotar la credencial SMTP al terminar la fase de pruebas.
5. **Antes de decidir tú:** confirmar precios, límites, región de datos, términos de uso transaccional y si pide tarjeta.

## 9.4 Lo que necesito de ti para continuar (cuando decidas)
Proveedor elegido, dominio/subdominio a usar y quién controla su DNS. Las credenciales SMTP se escriben **solo** en el panel de Supabase (Authentication → SMTP Settings).
