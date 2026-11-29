import { describe, expect, it } from 'vitest'
import { textoVariacion } from './dashboard'

const v = (actual: number, anterior: number, extra: Partial<{ diaElegido: boolean; comparable: boolean }> = {}) =>
  textoVariacion({ diaElegido: false, comparable: true, actual, anterior, ...extra })

describe('textoVariacion', () => {
  it('con los dos tramos en cero la variación es 0 %', () => {
    expect(v(0, 0)).toEqual({ valor: '0%', pct: 0, motivo: 'calculada' })
  })
  it('con gasto anterior y nada ahora es −100 %', () => {
    expect(v(0, 250)).toEqual({ valor: '-100.0%', pct: -100, motivo: 'calculada' })
  })
  it('sin base anterior no divide entre cero', () => {
    expect(v(80, 0)).toEqual({ valor: 'Sin base comparable', pct: null, motivo: 'sin-base' })
  })
  it('sin período válido no hay comparación, aunque los importes sean cero', () => {
    expect(v(0, 0, { comparable: false })).toEqual({ valor: 'Sin datos comparables', pct: null, motivo: 'sin-periodo' })
  })
  it('con un día elegido no aplica', () => {
    expect(v(10, 20, { diaElegido: true }).valor).toBe('No aplica')
  })
  it('conserva el cálculo y el formato de siempre cuando hay datos', () => {
    expect(v(3030, 7849.52)).toEqual({ valor: '-61.4%', pct: -61.4, motivo: 'calculada' })
    expect(v(150, 100).valor).toBe('+50.0%')
    expect(v(100, 100).valor).toBe('0.0%')
  })
})
