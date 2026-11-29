import { describe, expect, it } from 'vitest'
import { ultimoPorFinalidad, type Consentimiento } from './consentimientos'

const c = (purpose: string, granted: boolean, created_at: string): Consentimiento => ({ id: purpose + created_at, purpose, doc_type: null, doc_version: null, granted, created_at })

describe('ultimoPorFinalidad', () => {
  it('toma el registro más reciente de cada finalidad', () => {
    const m = ultimoPorFinalidad([c('notificaciones', true, '2026-01-01'), c('notificaciones', false, '2026-02-01'), c('declaracion_mayor_18', true, '2026-01-01')])
    expect(m.get('notificaciones')?.granted).toBe(false)
    expect(m.get('declaracion_mayor_18')?.granted).toBe(true)
  })
  it('no depende del orden de llegada', () => {
    const m = ultimoPorFinalidad([c('cookies', false, '2026-03-01'), c('cookies', true, '2026-01-01')])
    expect(m.get('cookies')?.granted).toBe(false)
  })
  it('sin registros no hay estado', () => {
    expect(ultimoPorFinalidad([]).size).toBe(0)
  })
})
