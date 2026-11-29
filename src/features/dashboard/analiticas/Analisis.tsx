/** Pestaña Análisis: calendario, mapa de gastos, medios de pago y consumo por fondo del período elegido. */
import { Calculator, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, Coins, CreditCard, LayoutGrid, Percent, PiggyBank, Receipt, Sigma, Trophy } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Pie, PieChart, ResponsiveContainer, Sector, Tooltip, type PieSectorShapeProps } from 'recharts'
import { Button } from '@/components/ui/Button'
import { Hint } from '@/components/ui/Hint'
import { ItemIcon } from '@/components/ui/ItemIcon'
import { Cargando, SkFilas } from '@/components/ui/Skeletons'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { TooltipGrafico, TTBarra, TTCabecera, TTMetrica, TTPie, TTPrincipal } from '@/components/ui/TooltipGrafico'
import { agruparMovimientos, filtrarMovimientos, finDeMes, moverMes, movimientosDeFondo, nivelPorCuartil, porcentaje, rejillaMes, resumenMovimientos, totalActivo, treemap, type ClaveGrupo, type FiltrosMovimiento, type Grupo } from '@/domain/analiticas'
import { esMesCompleto, rangoComparable, textoVariacion } from '@/domain/dashboard'
import type { Catalogo } from '@/features/catalogo/useCatalogo'
import { useGastosRango } from '@/features/gastos/useGastosRango'
import { cn } from '@/lib/cn'
import { colorVar } from '@/lib/icons'
import { formatFechaLarga, formatMes, formatSoles, formatSolesCorto } from '@/lib/format'
import type { Gasto } from '@/lib/tipos'
import type { PanelDashboard } from '../useDashboard'
import { Marca, PanelDetalle, Seccion, Segmentado } from './comun'
import { DetalleDia } from './DetalleDia'
import { SkAnalisis } from './esqueletos'
import { BarrasComparativas, IconoColor, Indicadores, useSeleccion } from './piezas'
import { TablaMovimientos } from './TablaMovimientos'
import { TarjetaFondo } from './TarjetaFondo'
import { useImputacionesRango } from './useAnaliticas'

interface Props {
  catalogo: Catalogo
  filtros: FiltrosMovimiento
  desde: string
  hasta: string
  hoy: string
  formato: string
  fondos: PanelDashboard['fondos']
  onDia: (fecha: string) => void
  onPeriodo: (desde: string, hasta: string) => void
}

const pct = (parte: number, todo: number) => { const p = porcentaje(parte, todo); return p === null ? '—' : `${p.toFixed(1)} %` }

export default function Analisis(p: Props) {
  const { desde, hasta, filtros, hoy } = p
  const q = useGastosRango(desde, hasta, { incluirAnulados: true })
  // Período anterior comparable, para la variación de cada elemento.
  const comp = rangoComparable(desde, hasta, hoy)
  const anterior = useGastosRango(comp.anterior.desde, comp.anterior.hasta, { habilitado: comp.comparable })

  if (q.isError) return <ErrorState message="No se pudo cargar el análisis." onRetry={() => void q.refetch()} />
  if (q.isPending) return <SkAnalisis />

  const delPeriodo = filtrarMovimientos(q.data, { ...filtros, dia: '' })
  // El día elegido actúa como filtro adicional en el mapa y en los medios; el calendario siempre muestra el mes completo.
  const contexto = filtros.dia ? delPeriodo.filter((g) => g.expense_date === filtros.dia) : delPeriodo
  const variacion = (clave: ClaveGrupo, id: string) => {
    if (filtros.dia) return 'No aplica a un día'
    const actual = totalActivo(delPeriodo.filter((g) => g[clave] === id && g.expense_date <= comp.corte))
    const base = anterior.data ? totalActivo(filtrarMovimientos(anterior.data, { ...filtros, dia: '' }).filter((g) => g[clave] === id)) : 0
    return textoVariacion({ diaElegido: false, comparable: comp.comparable && Boolean(anterior.data), actual, anterior: base }).valor
  }
  const firma = JSON.stringify([filtros, desde, hasta])
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Calendario {...p} filas={delPeriodo} />
      {filtros.dia && <DetalleDia dia={filtros.dia} filtros={filtros} catalogo={p.catalogo} formato={p.formato} onLimpiar={() => p.onDia(filtros.dia)} />}
      <MapaGastos key={firma} catalogo={p.catalogo} formato={p.formato} filas={contexto} variacion={variacion} />
      <Medios firma={firma} catalogo={p.catalogo} formato={p.formato} filas={contexto} variacion={variacion} />
      <Fondos {...p} firma={firma} gastos={delPeriodo} />
    </div>
  )
}

const NIVEL = [0, 12, 24, 36, 48].map((n) => (n ? `color-mix(in srgb, var(--pri) ${n}%, var(--surface))` : 'var(--surface)'))

interface Dia { fecha: string; filas: Gasto[]; total: number; fuera: boolean }

function TooltipDelDia({ d, promedio, catalogo }: { d: Dia; promedio: number; catalogo: Catalogo }) {
  const r = resumenMovimientos(d.filas)
  const principal = agruparMovimientos(d.filas, 'ambito_id')[0]
  const ambito = catalogo.ambitos.find((a) => a.id === principal?.id)
  const frente = r.cantidad && promedio ? ((r.total - promedio) / promedio) * 100 : null
  return (
    <TooltipGrafico ancho="ancho">
      <TTCabecera titulo={formatFechaLarga(d.fecha)} />
      <TTPrincipal etiqueta="Total gastado" valor={formatSoles(r.total)} />
      {r.cantidad ? (
        <div className="flex flex-col gap-1">
          <TTMetrica etiqueta="Movimientos" valor={r.cantidad} />
          <TTMetrica etiqueta="Mayor gasto" valor={formatSoles(Number(r.mayor!.amount))} />
          <p className="truncate text-xs text-muted">{r.mayor!.description}</p>
          <TTMetrica etiqueta="Ámbito predominante" valor={<span className="inline-flex items-center gap-1.5"><ItemIcon name={ambito?.icon_key} color={ambito?.color_css} className="size-3.5" />{ambito?.name}</span>} />
          {frente !== null && <TTMetrica etiqueta="Vs promedio por día con gasto" valor={`${frente > 0 ? '+' : ''}${frente.toFixed(0)} %`} />}
        </div>
      ) : <p className="text-xs text-muted">Sin gastos registrados.</p>}
      <TTPie>Pulsa para ver los movimientos</TTPie>
    </TooltipGrafico>
  )
}

function Calendario({ catalogo, desde, hasta, hoy, filtros, filas, onDia, onPeriodo }: Props & { filas: Gasto[] }) {
  const primero = desde.slice(0, 7), ultimo = hasta.slice(0, 7)
  const [visto, setVisto] = useState('')
  // Mes mostrado: el del día elegido, el que se haya navegado dentro del rango o el último con sentido.
  const enRango = (m: string) => m >= primero && m <= ultimo
  const mes = filtros.dia ? filtros.dia.slice(0, 7) : visto && enRango(visto) ? visto : enRango(hoy.slice(0, 7)) ? hoy.slice(0, 7) : ultimo
  const mesCompleto = esMesCompleto(desde, hasta)
  const ir = (paso: number) => {
    const destino = moverMes(mes, paso)
    // Con un período de un mes, las flechas cambian el período de todo el Dashboard; con un rango, se mueven dentro de él.
    if (mesCompleto) return onPeriodo(`${destino}-01`, finDeMes(destino))
    if (filtros.dia) onDia(filtros.dia)
    setVisto(destino)
  }
  const { dias, huecos } = rejillaMes(mes)
  const datos: Dia[] = dias.map((fecha) => { const f = filas.filter((g) => g.expense_date === fecha && g.status === 'active'); return { fecha, filas: f, total: totalActivo(f), fuera: fecha < desde || fecha > hasta } })
  const positivos = datos.filter((d) => !d.fuera && d.total > 0)
  const importes = positivos.map((d) => d.total)
  const maximo = Math.max(0, ...importes)
  const mensual = totalActivo(filas.filter((g) => g.expense_date.startsWith(mes)))
  const promedio = positivos.length ? Math.round((importes.reduce((s, v) => s + v, 0) / positivos.length) * 100) / 100 : 0
  const diaMaximo = positivos.find((d) => d.total === maximo)
  const rejilla = useRef<HTMLDivElement>(null)
  const [foco, setFoco] = useState('')
  const enfocable = dias.includes(foco) ? foco : dias.includes(filtros.dia) ? filtros.dia : (datos.find((d) => !d.fuera)?.fecha ?? dias[0])
  const teclas = (e: KeyboardEvent, fecha: string) => {
    const paso = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (!paso) return
    e.preventDefault()
    const destino = dias[dias.indexOf(fecha) + paso]
    if (destino) { setFoco(destino); rejilla.current?.querySelector<HTMLButtonElement>(`[data-fecha="${destino}"]`)?.focus() }
  }
  const nombre = formatMes(`${mes}-01`)
  return (
    <Seccion titulo="Calendario de gastos" descripcion="Más intenso, más gasto. Pulsa un día para ver sus movimientos; con el teclado, usa las flechas." icono={CalendarDays} acento="indigo"
      derecha={<div className="flex items-center gap-1 rounded-xl border border-line p-1">
        <Button variant="ghost" aria-label="Mes anterior" disabled={!mesCompleto && mes <= primero} onClick={() => ir(-1)}><ChevronLeft className="size-4" aria-hidden="true" /></Button>
        <span className="min-w-32 text-center text-sm font-bold" aria-live="polite">{nombre}</span>
        <Button variant="ghost" aria-label="Mes siguiente" disabled={!mesCompleto && mes >= ultimo} onClick={() => ir(1)}><ChevronRight className="size-4" aria-hidden="true" /></Button>
      </div>}>
      <Indicadores etiqueta="Indicadores del calendario" datos={[
        { etiqueta: 'Total del mes mostrado', valor: formatSoles(mensual), icono: Coins },
        { etiqueta: 'Días con gasto', valor: positivos.length, nota: `de ${dias.length} días`, icono: CalendarCheck, acento: 'sky' },
        { etiqueta: 'Promedio por día con gasto', valor: formatSoles(promedio), icono: Sigma, acento: 'teal' },
        { etiqueta: 'Día de mayor gasto', valor: formatSoles(maximo), nota: diaMaximo ? formatFechaLarga(diaMaximo.fecha) : 'Sin gastos', icono: Trophy, acento: 'amber' },
      ]} />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-1.5">
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted sm:gap-1.5" aria-hidden="true">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => <span key={d}>{d}</span>)}</div>
        <div ref={rejilla} role="group" aria-label={`Días de ${nombre}`} className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {Array.from({ length: huecos }, (_, i) => <span key={i} />)}
          {datos.map((d) => {
            const cantidad = d.filas.length, elegido = filtros.dia === d.fecha, n = d.fuera ? 0 : nivelPorCuartil(d.total, importes), futuro = d.fecha > hoy
            const texto = `${formatFechaLarga(d.fecha)}: ${formatSoles(d.total)}, ${cantidad} ${cantidad === 1 ? 'movimiento' : 'movimientos'}${futuro ? ' (fecha futura)' : ''}`
            return (
              <Hint key={d.fecha} side="top" contenido={<TooltipDelDia d={d} promedio={promedio} catalogo={catalogo} />}>
                <button type="button" data-fecha={d.fecha} data-nivel={n} aria-pressed={elegido} aria-label={texto} disabled={d.fuera} tabIndex={d.fecha === enfocable ? 0 : -1}
                  onKeyDown={(e) => teclas(e, d.fecha)} onClick={() => onDia(d.fecha)} style={{ background: NIVEL[n] }}
                  className={cn('relative flex min-h-14 min-w-0 flex-col items-center justify-between overflow-hidden rounded-md border px-0.5 pb-2 pt-1.5 text-xs transition enabled:hover:border-pri motion-safe:enabled:hover:-translate-y-0.5 enabled:hover:shadow-md disabled:opacity-40 sm:min-h-[4.75rem] sm:rounded-lg',
                    elegido ? 'border-pri shadow-md ring-2 ring-pri/50' : 'border-line', futuro && 'border-dashed')}>
                  <span className={cn('grid size-6 place-items-center rounded-full font-bold', elegido ? 'bg-pri text-pri-fg' : d.fecha === hoy && 'border border-pri')}>{Number(d.fecha.slice(8))}</span>
                  <span className="num hidden max-w-full truncate text-[0.75rem] font-semibold sm:block">{cantidad ? formatSoles(d.total) : '—'}</span>
                  <span className="num max-w-full truncate text-[0.625rem] font-semibold leading-none sm:hidden">{cantidad ? formatSolesCorto(d.total) : '—'}</span>
                  <span aria-hidden="true" className="absolute inset-x-2 bottom-1 flex justify-center gap-0.5">{Array.from({ length: n }, (_, k) => <span key={k} className="h-1 w-2 rounded-full bg-pri" />)}</span>
                </button>
              </Hint>
            )
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3"><span className="text-xs font-semibold text-muted">Intensidad:</span>{['Sin gasto', 'Bajo', 'Medio', 'Alto', 'Muy alto'].map((t, n) => <Marca key={t} color={n ? NIVEL[n] : 'var(--surface-2)'} texto={t} />)}<span className="text-xs text-muted">Borde punteado: fecha futura</span></div>
      <p className="text-center text-xs text-muted">Los niveles agrupan por cuartos los días con gasto del mes, así una compra grande no apaga los demás. Las rayas repiten el nivel.</p>
    </Seccion>
  )
}

const NIVELES: ClaveGrupo[] = ['ambito_id', 'categoria_id', 'subcategoria_id']
type Variacion = (clave: ClaveGrupo, id: string) => string
interface Elemento { name: string; icon_key: string; color_css: string }

function useElemento(catalogo: Catalogo) {
  return (clave: ClaveGrupo, id: string): Elemento => {
    const lista = { ambito_id: catalogo.ambitos, categoria_id: catalogo.categorias, subcategoria_id: catalogo.subcategorias, payment_method_id: catalogo.medios }[clave] as (Elemento & { id: string })[]
    return lista.find((x) => x.id === id) ?? { name: clave === 'subcategoria_id' ? 'Sin subcategoría' : 'Sin nombre', icon_key: 'tag', color_css: '' }
  }
}

function MapaGastos({ catalogo, formato, filas, variacion }: { catalogo: Catalogo; formato: string; filas: Gasto[]; variacion: Variacion }) {
  const de = useElemento(catalogo)
  const [ruta, setRuta] = useState<string[]>([])
  const [hoja, setHoja] = useState<string | null>(null)
  const [gastos, setGastos] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(600)
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(([e]) => setAncho(e.contentRect.width || 600))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  const clave = NIVELES[ruta.length]
  const nivel = filas.filter((g) => ruta.every((id, i) => (g[NIVELES[i]] ?? '') === id))
  const todo = totalActivo(nivel), global = totalActivo(filas)
  const grupos = agruparMovimientos(nivel, clave)
  const ALTO = ancho < 520 ? 440 : 400
  const ir = (r: string[]) => { setRuta(r); setHoja(null); setGastos(false) }
  const tocar = (id: string) => (ruta.length < 2 ? ir([...ruta, id]) : setHoja(hoja === id ? null : id))
  const caminos = (id: string) => [...ruta.map((x, i) => de(NIVELES[i], x).name), de(clave, id).name].join(' / ')
  const principal = (g: Grupo<Gasto>) => [...g.filas].sort((a, b) => Number(b.amount) - Number(a.amount))[0]?.description

  // El panel resume la subcategoría elegida o, si no hay, el nivel en el que se está.
  const hojaGrupo = hoja === null ? undefined : grupos.find((g) => g.id === hoja)
  const actualId = ruta[ruta.length - 1]
  const foco = hoja !== null
    ? { clave: 'subcategoria_id' as ClaveGrupo, id: hoja, filas: hojaGrupo?.filas ?? [] }
    : ruta.length ? { clave: NIVELES[ruta.length - 1], id: actualId, filas: nivel.filter((g) => g.status === 'active') } : null
  const nombreFoco = foco ? de(foco.clave, foco.id).name : ''
  return (
    <Seccion titulo="Mapa de gastos" descripcion="Ámbito → categoría → subcategoría. El tamaño de cada bloque es proporcional al gasto." icono={LayoutGrid} acento="violet">
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Nivel del mapa" className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl bg-surface-2 p-1 text-sm">
          <button type="button" aria-current={!ruta.length ? 'page' : undefined} disabled={!ruta.length} onClick={() => ir([])} className="rounded-lg px-2.5 py-1 font-semibold text-pri enabled:hover:bg-surface disabled:bg-surface disabled:text-fg">Todos los ámbitos</button>
          {ruta.map((id, i) => <span key={id} className="flex items-center gap-1"><ChevronRight className="size-4 text-muted" aria-hidden="true" /><button type="button" aria-current={i === ruta.length - 1 ? 'page' : undefined} disabled={i === ruta.length - 1} onClick={() => ir(ruta.slice(0, i + 1))} className="rounded-lg px-2.5 py-1 font-semibold text-pri enabled:hover:bg-surface disabled:bg-surface disabled:text-fg">{de(NIVELES[i], id).name}</button></span>)}
        </nav>
        {ruta.length > 0 && <Button variant="secondary" onClick={() => ir(ruta.slice(0, -1))}><ChevronLeft className="size-4" aria-hidden="true" />Volver</Button>}
        <span className="num ml-auto text-sm text-muted">Total del nivel: <b className="text-valor">{formatSoles(todo)}</b></span>
      </div>
      <div ref={ref} className="relative w-full min-w-0" style={{ height: ALTO }}>
        {!grupos.length && <div className="grid h-full place-items-center rounded-xl border border-dashed border-line"><EmptyState title="Sin gastos para mostrar en este nivel" description="No hay movimientos que representar con esta selección." /></div>}
        {treemap(grupos, ancho, ALTO).map((r) => {
          const x = de(clave, r.id), color = colorVar(x.color_css), intensidad = 14 + Math.round((r.total / grupos[0].total) * 16)
          const grande = r.w >= 118 && r.h >= 118, medio = r.w >= 76 && r.h >= 84, nombre = r.w >= 58 && r.h >= 34
          return (
            <Hint key={`${clave}${r.id}`} contenido={
              <TooltipGrafico ancho="ancho">
                <TTCabecera icono={<ItemIcon name={x.icon_key} color={x.color_css} />} titulo={x.name} subtitulo={caminos(r.id)} />
                <TTPrincipal etiqueta="Importe" valor={formatSoles(r.total)} />
                <div className="flex flex-col gap-1">
                  <TTMetrica etiqueta="Del nivel actual" valor={pct(r.total, todo)} /><TTBarra pct={porcentaje(r.total, todo) ?? 0} color={color} />
                  <TTMetrica etiqueta="Del total filtrado" valor={pct(r.total, global)} />
                  <TTMetrica etiqueta="Movimientos" valor={r.cantidad} />
                  <TTMetrica etiqueta="Promedio" valor={formatSoles(Math.round((r.total / r.cantidad) * 100) / 100)} />
                  <TTMetrica etiqueta="Mayor concepto" valor={<span className="block max-w-40 truncate">{principal(r)}</span>} />
                </div>
                <TTPie>{ruta.length < 2 ? 'Pulsa para abrir el siguiente nivel' : 'Pulsa para ver sus movimientos'}</TTPie>
              </TooltipGrafico>}>
              <button type="button" data-bloque={r.id} aria-pressed={ruta.length === 2 ? hoja === r.id : undefined} onClick={() => tocar(r.id)} aria-label={`${x.name}: ${formatSoles(r.total)}, ${pct(r.total, todo)}`}
                className="anim-pop absolute p-[3px] text-left hover:z-10 focus-visible:z-10" style={{ left: `${(r.x / ancho) * 100}%`, top: r.y, width: `${(r.w / ancho) * 100}%`, height: r.h }}>
                <span className={cn('flex size-full flex-col items-start overflow-hidden rounded-lg border p-2 text-xs text-fg transition hover:shadow-lg hover:brightness-105 motion-reduce:transition-none', hoja === r.id ? 'border-2 border-fg' : 'border-transparent', !medio && 'items-center justify-center p-0.5')}
                  style={{ background: `color-mix(in srgb, ${color} ${intensidad}%, var(--surface))`, boxShadow: `inset 0 3px 0 ${color}` }}>
                  {(medio || !nombre || r.h >= 58) && r.w >= 28 && r.h >= 26 && <span className={cn('grid shrink-0 place-items-center rounded-lg bg-surface/80', grande ? 'mb-1.5 size-9' : medio ? 'mb-0.5 size-6' : 'size-5')}><ItemIcon name={x.icon_key} color={x.color_css} className={grande ? 'size-5' : 'size-3.5'} /></span>}
                  {medio && <><span className={cn('w-full truncate font-bold', grande && 'text-sm')}>{x.name}</span><span className={cn('num w-full truncate font-semibold', grande && 'text-base')}>{formatSoles(r.total)}</span></>}
                  {grande && <span className="w-full truncate">{pct(r.total, todo)} · {r.cantidad} mov.</span>}
                  {!medio && nombre && <span className="w-full truncate px-0.5 text-center text-[0.625rem] font-semibold">{x.name}</span>}
                </span>
              </button>
            </Hint>
          )
        })}
      </div>
      {grupos.length > 0 && <BarrasComparativas etiqueta="Lista del nivel actual" onElegir={tocar} barras={grupos.map((g) => { const x = de(clave, g.id); return { id: g.id, nombre: x.name, valor: g.total, icono: x.icon_key, color: x.color_css, nota: `${pct(g.total, todo)} · ${g.cantidad} movimientos` } })} />}
      {foco && (
        <div role="region" aria-label={`Resumen de ${nombreFoco}`} className="flex min-w-0 flex-col gap-3 rounded-xl border border-pri/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold" aria-live="polite">{nombreFoco}</h3>
            <Button variant="secondary" onClick={() => (hoja !== null ? setHoja(null) : ir([]))}>Limpiar selección</Button>
          </div>
          <Indicadores etiqueta="Resumen de la selección" datos={[
            { etiqueta: 'Importe', valor: formatSoles(totalActivo(foco.filas)), icono: Coins },
            { etiqueta: 'Del total filtrado', valor: pct(totalActivo(foco.filas), global), icono: Percent, acento: 'violet' },
            { etiqueta: 'Movimientos', valor: resumenMovimientos(foco.filas).cantidad, icono: Receipt, acento: 'sky' },
            { etiqueta: 'Vs período anterior', valor: variacion(foco.clave, foco.id), icono: Calculator, acento: 'teal' },
          ]} />
          {hoja === null && <div><Button aria-expanded={gastos} onClick={() => setGastos(!gastos)}>{gastos ? 'Ocultar movimientos' : 'Ver movimientos'}</Button></div>}
          {(hoja !== null || gastos) && <TablaMovimientos key={foco.id} filas={foco.filas.map((gasto) => ({ gasto }))} catalogo={catalogo} formato={formato} etiqueta="Gastos asociados" />}
        </div>
      )}
    </Seccion>
  )
}

function Medios({ firma, catalogo, formato, filas, variacion }: { firma: string; catalogo: Catalogo; formato: string; filas: Gasto[]; variacion: Variacion }) {
  const [tipo, setTipo] = useState<'barras' | 'dona'>('barras')
  const [sel, setSel] = useSeleccion(firma, '')
  const grupos = agruparMovimientos(filas, 'payment_method_id')
  const todo = totalActivo(filas)
  // Los medios activos sin gasto también se muestran, en cero.
  const datos = [...grupos, ...catalogo.medios.filter((m) => m.is_active && !grupos.some((g) => g.id === m.id)).map((m) => ({ id: m.id, total: 0, cantidad: 0, filas: [] as Gasto[] }))]
    .map((g) => { const m = catalogo.medios.find((x) => x.id === g.id); return { ...g, nombre: m?.name ?? 'Sin nombre', icono: m?.icon_key, color: m?.color_css, fill: colorVar(m?.color_css) } })
  const maximo = Math.max(1, ...datos.map((d) => d.total))
  const detalle = datos.find((d) => d.id === sel)
  return (
    <Seccion titulo="Medios de pago" descripcion="Con qué pagaste en el período." icono={CreditCard} acento="sky"
      derecha={<Segmentado etiqueta="Presentación de medios" valor={tipo} onCambio={setTipo} opciones={[{ id: 'barras', nombre: 'Barras' }, { id: 'dona', nombre: 'Dona' }]} />}>
      <div className={cn('grid min-w-0 gap-4', tipo === 'dona' && todo > 0 && 'lg:grid-cols-[18rem_minmax(0,1fr)]')}>
        {tipo === 'dona' && todo > 0 && (
          <div className="h-64 min-w-0" role="img" aria-label={`Distribución por medio de pago. Total ${formatSoles(todo)}.`}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={datos.filter((d) => d.total > 0)} dataKey="total" nameKey="nombre" innerRadius="58%" outerRadius="90%" paddingAngle={2} animationDuration={500} className="cursor-pointer" onClick={(d) => setSel((d as unknown as { payload: { id: string } }).payload.id)}
                  shape={(s: PieSectorShapeProps) => { const d = (s as unknown as { payload: { id: string; fill: string } }).payload; return <Sector {...s} fill={d.fill} fillOpacity={sel && sel !== d.id ? 0.35 : 1} stroke="var(--surface)" strokeWidth={2} /> }} />
                <Tooltip formatter={(v) => formatSoles(Number(v))} contentStyle={{ background: 'var(--chart-tooltip)', border: '1px solid var(--line)', borderRadius: 12 }} itemStyle={{ color: 'var(--fg)' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
        <ul aria-label="Medios de pago" className="flex min-w-0 flex-col gap-2">
          {datos.map((d) => (
            <li key={d.id}>
              <button type="button" aria-pressed={sel === d.id} onClick={() => setSel(sel === d.id ? '' : d.id)} className={cn('grid w-full min-w-0 grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border px-3 py-2 text-left transition motion-safe:hover:-translate-y-0.5 hover:shadow-md', sel === d.id ? 'border-pri bg-pri-soft' : 'border-line')}>
                <IconoColor icono={d.icono} color={d.color} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{d.nombre}</span>
                  <span aria-hidden="true" className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${(d.total / maximo) * 100}%`, background: d.fill }} /></span>
                  <span className="block text-xs text-muted">{d.cantidad} {d.cantidad === 1 ? 'movimiento' : 'movimientos'} · {pct(d.total, todo)}</span>
                </span>
                <span className="num text-sm font-semibold">{formatSoles(d.total)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {detalle && (
        <PanelDetalle titulo={detalle.nombre} onCerrar={() => setSel('')}>
          <Indicadores etiqueta="Indicadores del medio" datos={[
            { etiqueta: 'Total gastado', valor: formatSoles(detalle.total), icono: Coins }, { etiqueta: 'Participación', valor: pct(detalle.total, todo), icono: Percent, acento: 'violet' },
            { etiqueta: 'Movimientos', valor: detalle.cantidad, icono: Receipt, acento: 'sky' }, { etiqueta: 'Vs período anterior', valor: variacion('payment_method_id', detalle.id), icono: Calculator, acento: 'teal' },
          ]} />
          <TablaMovimientos key={detalle.id} filas={detalle.filas.map((gasto) => ({ gasto }))} catalogo={catalogo} formato={formato} etiqueta="Gastos del medio" />
        </PanelDetalle>
      )}
    </Seccion>
  )
}

function Fondos({ firma, catalogo, formato, desde, hasta, fondos, gastos, filtros }: Props & { firma: string; gastos: Gasto[] }) {
  const [sel, setSel] = useSeleccion(firma, '')
  const datos = useImputacionesRango(desde, hasta, true)
  const hayFiltros = Boolean(filtros.ambito || filtros.categoria || filtros.subcategoria || filtros.medio || filtros.tipo || filtros.dia)
  const elegido = fondos.find((f) => f.fund_id === sel)
  const movimientos = elegido ? movimientosDeFondo(sel, datos.fondos, datos.imputaciones, filtros.dia ? gastos.filter((g) => g.expense_date === filtros.dia) : gastos) : []
  return (
    <Seccion titulo="Consumo por fondo" descripcion="Presupuesto y consumo de los fondos activos de los meses del período, cada uno en su moneda." icono={PiggyBank} acento="green">
      {datos.cargando && <Cargando etiqueta="Cargando fondos"><SkFilas n={2} /></Cargando>}
      {!fondos.length ? <EmptyState title="Sin fondos en este período" description="Configura fondos en el módulo Fondos para ver su consumo." /> : (
        <>
          {hayFiltros && <p role="note" className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">Las barras muestran el consumo total de cada fondo; el detalle respeta los filtros activos.</p>}
          <ul aria-label="Fondos" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {fondos.map((f) => {
              const x = datos.fondos.find((y) => y.id === f.fund_id)
              return <li key={f.fund_id} className="min-w-0"><TarjetaFondo fondo={f} icono={x?.icon_key} color={x?.color_token} elegido={sel === f.fund_id} onElegir={() => setSel(sel === f.fund_id ? '' : f.fund_id)} /></li>
            })}
          </ul>
        </>
      )}
      {elegido && (
        <PanelDetalle titulo={`Movimientos de ${elegido.nombre}`} onCerrar={() => setSel('')}>
          {datos.error ? <ErrorState message="No se pudieron cargar las imputaciones." onRetry={datos.reintentar} /> : datos.cargando ? <Cargando etiqueta="Cargando imputaciones"><SkFilas n={3} /></Cargando>
            : <><p className="text-xs text-muted">Cada importe es la parte imputada a este fondo.</p><TablaMovimientos key={sel} filas={movimientos} catalogo={catalogo} formato={formato} etiqueta="Gastos del fondo" moneda={elegido.moneda ?? 'PEN'} /></>}
        </PanelDetalle>
      )}
    </Seccion>
  )
}
