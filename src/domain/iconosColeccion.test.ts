import { readFileSync } from 'node:fs'
import { Tag } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { iconFor } from '@/lib/icons'
import { buscarIconos, sugerirIconos } from './iconos'
import { ICONO_POR_NOMBRE } from './iconosAmpliados'
import { ICONOS_CATALOGO } from './iconosCatalogo'

const ids = ICONOS_CATALOGO.map((i) => i.id)
const migracion = readFileSync('supabase/migrations/20261129000001_iconos_coleccion.sql', 'utf8')
const admitidos = new Set([...migracion.slice(migracion.indexOf('array[')).matchAll(/'([^']+)'/g)].map((m) => m[1]))

describe('colección ampliada de íconos', () => {
  it('cada ícono ofrecido tiene dibujo propio', () => {
    expect(ids.filter((id) => id !== 'tag' && iconFor(id) === Tag)).toEqual([])
    expect(new Set(ids.map((id) => iconFor(id))).size).toBe(ids.length)
  })
  it('la base de datos admite todos los íconos ofrecidos', () => {
    expect(ids.filter((id) => !admitidos.has(id))).toEqual([])
  })
  it('no repite nombres visibles', () => {
    const nombres = ICONOS_CATALOGO.map((i) => i.nombre)
    expect(nombres.filter((n, i) => nombres.indexOf(n) !== i)).toEqual([])
  })
  it('cada nombre habitual tiene un ícono distinto y existente', () => {
    const asignados = Object.values(ICONO_POR_NOMBRE)
    expect(asignados.length).toBeGreaterThanOrEqual(200)
    expect(new Set(asignados).size).toBe(asignados.length)
    expect(asignados.filter((id) => !ids.includes(id))).toEqual([])
  })
  it('un nombre con texto adicional conserva la sugerencia de la colección base', () => {
    for (const [nombre, id] of [['Internet casa', 'wifi'], ['Estacionamiento centro', 'parking'], ['Barbería del barrio', 'scissors'], ['Sodexo vale', 'credit-card']]) expect(sugerirIconos(nombre)[0].id, nombre).toBe(id)
  })
  it('«Delivery» propone la moto de reparto y no la pizza', () => {
    expect(sugerirIconos('Delivery', 'Alimentación')[0].id).toBe('motorbike')
    expect(sugerirIconos('Delivery').map((s) => s.id)).not.toContain('pizza')
    expect(buscarIconos('delivery').map((i) => i.id)).toContain('motorbike')
  })
})
