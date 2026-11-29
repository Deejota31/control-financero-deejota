import type { Database } from '@/lib/database.types'

type Tabla = keyof Database['public']['Tables']

/**
 * Qué hace la exportación completa con CADA tabla. El tipo obliga a decidirlo: una tabla nueva sin entrada aquí no compila.
 *  - `orden`: columnas de orden estable para leerla por páginas con la sesión de la persona (RLS limita a lo suyo).
 *  - `excluida`: por qué no se lee.
 */
export const INVENTARIO_DATOS: Record<Tabla, { orden: string[] } | { excluida: string }> = {
  profiles: { orden: ['user_id'] },
  households: { orden: ['id'] },
  household_members: { orden: ['household_id', 'user_id'] },
  ambitos: { orden: ['id'] },
  categorias: { orden: ['id'] },
  subcategorias: { orden: ['id'] },
  medios_pago: { orden: ['id'] },
  budget_periods: { orden: ['id'] },
  funds: { orden: ['id'] },
  fund_period_budgets: { orden: ['id'] },
  fund_scope_rules: { orden: ['id'] },
  fund_payment_rules: { orden: ['id'] },
  period_fund_snapshots: { orden: ['id'] },
  period_plans: { orden: ['id'] },
  fund_templates: { orden: ['id'] },
  fund_template_scope_rules: { orden: ['id'] },
  fund_template_payment_rules: { orden: ['id'] },
  expenses: { orden: ['id'] },
  expense_fund_allocations: { orden: ['id'] },
  expense_uncovered: { orden: ['expense_id'] },
  expense_templates: { orden: ['id'] },
  template_batches: { orden: ['id'] },
  template_batch_items: { orden: ['id'] },
  events: { orden: ['id'] },
  event_items: { orden: ['id'] },
  event_commitments: { orden: ['id'] },
  description_shared_contexts: { orden: ['household_id', 'subcategoria_id'] },
  audit_logs: { orden: ['id'] },
  storage_cleanup_tasks: { orden: ['id'] },
  validated_uploads: { orden: ['id'] },
  upload_rejections: { orden: ['id'] },
  legacy_receipts: { orden: ['object_id'] },
  user_consents: { orden: ['id'] },
  security_events: { orden: ['id'] },
  data_requests: { orden: ['id'] },
  data_request_events: { orden: ['id'] },
  validation_attempts: { excluida: 'Sin lectura por tabla: se incluye mediante la función mis_intentos_validacion.' },
  account_deletions: { excluida: 'Constancias internas de cuentas ya eliminadas.' },
  ajustes_privacidad: { excluida: 'Configuración del servicio, sin datos personales.' },
  politica_retencion: { excluida: 'Configuración del servicio, sin datos personales.' },
  legal_documents: { excluida: 'Documentos públicos; tus aceptaciones están en user_consents.' },
  exchange_rate_quotes: { excluida: 'Cotizaciones públicas, sin datos personales.' },
  idempotency_requests: { excluida: 'Copia técnica temporal de respuestas para no duplicar operaciones; sus datos ya constan en las demás tablas.' },
  path_reservations: { excluida: 'Registro técnico de rutas de archivos; los archivos se incluyen aparte.' },
}

export const tablasExportables = (): [Tabla, string[]][] =>
  (Object.entries(INVENTARIO_DATOS) as [Tabla, (typeof INVENTARIO_DATOS)[Tabla]][]).flatMap(([t, v]) => ('orden' in v ? [[t, v.orden] as [Tabla, string[]]] : []))
