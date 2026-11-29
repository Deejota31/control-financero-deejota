import { ImporteMoneda } from '@/features/moneda/ImporteMoneda'
import { formatOriginal, type Conversion, type Moneda } from '@/domain/moneda'
import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronDown, Paperclip, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { DatePicker } from '@/components/ui/DatePicker'
import { Modal } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { SelectorChips } from '@/components/ui/SelectorChips'
import { ErrorState, Pill, Skeleton } from '@/components/ui/States'
import { Cargando, SkTexto } from '@/components/ui/Skeletons'
import { fechaEfectiva } from '@/domain/plantillas'
import { cn } from '@/lib/cn'
import { esErrorDeRed, mensajeDeError } from '@/lib/errors'
import { errorImporte, formatFecha, formatSoles, parseImporte, toIso } from '@/lib/format'
import { tipoRealDeArchivo } from '@/lib/tipoArchivo'
import { validarSubida } from '@/lib/validarSubida'
import { supabase } from '@/lib/supabase'
import type { Gasto, Plantilla } from '@/lib/tipos'
import { useDebounced } from '@/lib/useDebounced'
import { useCatalogo } from '@/features/catalogo/useCatalogo'
import { usePerfil } from '@/features/perfil/usePerfil'
import { DescripcionInteligente } from '@/features/descripciones/DescripcionInteligente'
import { SelectorEventoGasto } from '@/features/eventos/SelectorEventoGasto'
import { useOpcionesEventos } from '@/features/eventos/useEventos'
import { recibeGastos } from '@/features/eventos/modelo'
import { borrarArchivo, registrarLimpieza } from './comprobantes'
import { usePlantillaMutaciones, usePlantillas } from './usePlantillas'
import { useGastoMutaciones, usePrevisualizacion, type PayloadGasto } from './useGastos'

const HOY = toIso(new Date())

function rutaComprobante(hogar: string, gastoId: string, f: File): string {
  const ext = f.name.includes('.') ? f.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') : 'bin'
  return `${hogar}/${gastoId}/${Date.now()}.${ext}`
}

/**
 * Un solo formulario para el gasto y para su plantilla. `plantilla*` guarda una configuración reutilizable (no toca fondos ni saldos);
 * `desde-plantilla` registra un gasto real precargado con la plantilla, que no se modifica.
 */
export type ModoGasto = 'nuevo' | 'editar' | 'clonar' | 'plantilla' | 'plantilla-editar' | 'desde-plantilla'

const base = z.object({
  expense_date: z.string(),
  amount: z.string(),
  original_currency: z.enum(['PEN','USD']),
  ambito_id: z.string(),
  categoria_id: z.string(),
  subcategoria_id: z.string(),
  payment_method_id: z.string(),
  description: z.string().trim().min(1, 'Escribe una descripción.').max(200, 'Máximo 200 caracteres.'),
  expense_type: z.enum(['fixed', 'variable']),
  is_recurring: z.boolean(),
  notes: z.string().max(500, 'Máximo 500 caracteres.'),
  template_name: z.string(),
  day_of_month: z.string(),
  amount_variable: z.boolean(),
  event_id: z.string(),
  event_item_id: z.string(),
  event_commitment_id: z.string(),
})
type Values = z.infer<typeof base>

/** Las reglas cambian según el modo: un gasto exige fecha, importe y medio; una plantilla exige nombre y deja libres fecha, medio e importe variable. */
function crearSchema(plantilla: boolean) {
  return base.superRefine((v, ctx) => {
    const add = (path: keyof Values, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
    if (!v.ambito_id) add('ambito_id', 'Elige un ámbito.')
    if (!v.categoria_id) add('categoria_id', 'Elige una categoría.')
    if (plantilla) {
      const nombre = v.template_name.trim()
      if (!nombre) add('template_name', 'Escribe un nombre para la plantilla.')
      else if (nombre.length > 80) add('template_name', 'Máximo 80 caracteres.')
      if (v.day_of_month !== '' && !(/^\d+$/.test(v.day_of_month) && +v.day_of_month >= 1 && +v.day_of_month <= 31)) add('day_of_month', 'Escribe un día entre 1 y 31.')
      const e = v.amount === '' && v.amount_variable ? null : errorImporte(v.amount)
      if (e) add('amount', v.amount === '' ? 'Ingresa el importe sugerido o marca «¿El importe varía?».' : e)
    } else {
      if (!v.expense_date) add('expense_date', 'Elige una fecha.')
      if (!v.payment_method_id) add('payment_method_id', 'Elige un medio de pago.')
      const e = errorImporte(v.amount)
      if (e) add('amount', e)
    }
  })
}

const TIPOS_ARCHIVO = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const MAX_BYTES = 5 * 1024 * 1024

export const MOTIVOS: Record<string, string> = {
  classification: 'Ningún fondo cubre esta clasificación. Elige otra o ajusta las reglas en Fondos.',
  payment_method: 'Ningún fondo admite este medio de pago. Elige otro medio o ajusta las reglas en Fondos.',
  rules: 'Ningún fondo admite a la vez esta clasificación y este medio de pago. Ajusta las reglas en Fondos o cambia uno de los dos.',
}

/** Etiqueta + selector de chips: el grupo se nombra a sí mismo (aria-label) y el mensaje de error lo describe. */
function CampoChips({ etiqueta, contexto, error, children }: { etiqueta: string; contexto?: string; error?: string; children: (descritoPor: string | undefined) => ReactNode }) {
  const msg = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{etiqueta}</span>
        {contexto && <span className="truncate text-xs text-muted">de {contexto}</span>}
      </div>
      {children(error ? msg : undefined)}
      {error && <p id={msg} className="text-sm text-bad">{error}</p>}
    </div>
  )
}

/** Valores del formulario para crear una plantilla a partir de un gasto: no se copia nada que identifique al movimiento (id, fecha, comprobante, fondos). */
export function inicialDesdeGasto(g: Gasto): Partial<Values> {
  return {
    template_name: g.description.slice(0, 80), description: g.description, ambito_id: g.ambito_id, categoria_id: g.categoria_id,
    subcategoria_id: g.subcategoria_id ?? '', payment_method_id: g.payment_method_id, amount: Number(g.original_amount ?? g.amount).toFixed(2), original_currency: (g.original_currency ?? 'PEN') as Moneda,
    expense_type: g.expense_type as 'fixed' | 'variable', notes: g.notes ?? '', event_id: g.event_id ?? '',
  }
}

export function GastoForm({ modo, gasto, plantilla, mes, orden, inicial, onClose }: {
  modo: ModoGasto; gasto?: Gasto; inicial?: Partial<Values>; onClose: () => void
  /** Plantilla que se edita (`plantilla-editar`) o con la que se registra (`desde-plantilla`). */
  plantilla?: Plantilla
  /** Mes en el que se propone la fecha al registrar desde una plantilla. */
  mes?: string
  /** Posición de una plantilla nueva en la biblioteca. */
  orden?: number
}) {
  const catalogo = useCatalogo()
  const perfil = usePerfil()
  const opcionesEventos = useOpcionesEventos()
  const formato = perfil.data?.date_format ?? 'dd/MM/yyyy'
  const mut = useGastoMutaciones()
  const mutPlantilla = usePlantillaMutaciones()
  const nPlantillas = usePlantillas().data?.length ?? 0
  const esPlantilla = modo === 'plantilla' || modo === 'plantilla-editar'
  const schema = useMemo(() => crearSchema(esPlantilla), [esPlantilla])
  const [clave] = useState(() => crypto.randomUUID())
  const [idNuevo] = useState(() => crypto.randomUUID())
  const [archivo, setArchivo] = useState<File | null>(null)
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null)
  const [recibo, setRecibo] = useState<string | null>(modo === 'editar' ? (gasto?.receipt_path ?? null) : null)
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const subidoRef = useRef<string | null>(null)
  const validadoRef = useRef(false)
  const formId = useId()
  const idErrorImporte = useId()

  const { register, handleSubmit, control, setValue, formState: { errors, isDirty } } = useForm<Values>({
    shouldFocusError: false, // el foco al primer error lo decide enfocarPrimerError: el orden lógico del formulario, no el del registro de campos
    resolver: zodResolver(schema),
    defaultValues: {
      expense_date: gasto?.expense_date ?? inicial?.expense_date ?? (modo === 'desde-plantilla' && plantilla ? fechaEfectiva(plantilla.day_of_month, mes ?? HOY.slice(0, 8) + '01').iso : HOY),
      original_currency: (gasto?.original_currency ?? plantilla?.original_currency ?? inicial?.original_currency ?? 'PEN') as Moneda,
      amount: gasto ? Number(gasto.original_amount ?? gasto.amount).toFixed(2) : plantilla?.default_amount ? Number(plantilla.default_amount).toFixed(2) : (inicial?.amount ?? ''),
      ambito_id: gasto?.ambito_id ?? plantilla?.ambito_id ?? inicial?.ambito_id ?? '',
      categoria_id: gasto?.categoria_id ?? plantilla?.categoria_id ?? inicial?.categoria_id ?? '',
      subcategoria_id: gasto?.subcategoria_id ?? plantilla?.subcategoria_id ?? inicial?.subcategoria_id ?? '',
      payment_method_id: gasto?.payment_method_id ?? plantilla?.payment_method_id ?? inicial?.payment_method_id ?? '',
      description: gasto?.description ?? plantilla?.description ?? inicial?.description ?? '',
      expense_type: ((gasto?.expense_type ?? plantilla?.expense_type) as 'fixed' | 'variable' | undefined) ?? inicial?.expense_type ?? (esPlantilla ? 'fixed' : 'variable'),
      is_recurring: gasto?.is_recurring ?? (modo === 'desde-plantilla' ? true : (inicial?.is_recurring ?? false)),
      notes: gasto?.notes ?? plantilla?.notes ?? inicial?.notes ?? '',
      template_name: modo === 'plantilla-editar' ? (plantilla?.name ?? '') : (inicial?.template_name ?? ''),
      day_of_month: plantilla?.day_of_month ? String(plantilla.day_of_month) : (inicial?.day_of_month ?? ''),
      amount_variable: plantilla?.is_amount_variable ?? inicial?.amount_variable ?? false,
      event_id: gasto?.event_id ?? plantilla?.event_id ?? inicial?.event_id ?? '',
      event_item_id: gasto?.event_item_id ?? inicial?.event_item_id ?? '',
      event_commitment_id: gasto?.event_commitment_id ?? inicial?.event_commitment_id ?? '',
    },
  })
  const [conversion,setConversion] = useState<Conversion|null>(null)
  const [detalles, setDetalles] = useState(() => Boolean(gasto?.notes || (modo === 'editar' && gasto?.receipt_path)))
  const detallesAbiertos = detalles || Boolean(errors.notes) || Boolean(errorArchivo)
  const v = useWatch({ control })
  const eventoDeOrigen = gasto?.event_id ?? plantilla?.event_id ?? inicial?.event_id
  const origenNoDisponible = modo !== 'editar' && modo !== 'plantilla-editar' && eventoDeOrigen && !v.event_id && opcionesEventos.data && !opcionesEventos.data.some((e) => e.id === eventoDeOrigen && recibeGastos(e))
  useEffect(() => {
    if (modo === 'editar' || modo === 'plantilla-editar' || !v.event_id || !opcionesEventos.data) return
    const actual = opcionesEventos.data.find((e) => e.id === v.event_id)
    if (!actual || !recibeGastos(actual)) {
      setValue('event_id', ''); setValue('event_item_id', ''); setValue('event_commitment_id', '')
    }
  }, [modo, opcionesEventos.data, v.event_id, setValue])

  const ambitoSel = catalogo.ambitos.find((x) => x.id === v.ambito_id)
  const categoriaSel = catalogo.categorias.find((x) => x.id === v.categoria_id)
  const medioSel = catalogo.medios.find((x) => x.id === v.payment_method_id)
  const categorias = useMemo(() => catalogo.categorias.filter((c) => c.ambito_id === v.ambito_id), [catalogo.categorias, v.ambito_id])
  const subcategorias = useMemo(() => catalogo.subcategorias.filter((s) => s.categoria_id === v.categoria_id), [catalogo.subcategorias, v.categoria_id])

  // Previsualización de fondos: solo con datos completos y válidos; con retraso para no saturar al servidor.
  const payloadPrevio = useMemo(() => {
    const monto = conversion ? Number(conversion.amount) : null
    if (esPlantilla || !v.expense_date || monto === null || !v.ambito_id || !v.categoria_id || !v.payment_method_id) return null
    return JSON.stringify({
      ...conversion, editing_id: modo === 'editar' ? gasto?.id : undefined,
      expense_date: v.expense_date, amount: monto, description: (v.description || 'x').trim() || 'x',
      ambito_id: v.ambito_id, categoria_id: v.categoria_id, subcategoria_id: v.subcategoria_id || null,
      payment_method_id: v.payment_method_id, expense_type: v.expense_type ?? 'variable', is_recurring: Boolean(v.is_recurring),
    })
  }, [conversion, v.expense_date, v.ambito_id, v.categoria_id, v.subcategoria_id, v.payment_method_id, v.description, v.expense_type, v.is_recurring, modo, gasto?.id, esPlantilla])
  const payloadDebounced = useDebounced(payloadPrevio, 400)
  const previo = usePrevisualizacion(useMemo(() => (payloadDebounced ? (JSON.parse(payloadDebounced) as PayloadGasto) : null), [payloadDebounced]))
  const previoActualizando = payloadPrevio !== payloadDebounced || previo.isFetching
  const bloqueado = Boolean(previo.data?.blocked) && payloadPrevio === payloadDebounced

  async function elegirArchivo(f: File | null) {
    setErrorArchivo(null)
    if (!f) return setArchivo(null)
    if (!TIPOS_ARCHIVO.includes(f.type)) return setErrorArchivo('Usa una imagen JPG, PNG o WebP, o un PDF.')
    if (f.size > MAX_BYTES) return setErrorArchivo('El archivo supera los 5 MB.')
    // El tipo declarado lo puede falsear quien elige el archivo: se comprueba el contenido real.
    if ((await tipoRealDeArchivo(f)) !== f.type) return setErrorArchivo('El contenido no coincide con el tipo del archivo. Usa una imagen JPG, PNG o WebP, o un PDF.')
    setArchivo(f)
  }

  /** Enfoca un control del formulario; un grupo de chips (radiogroup) enfoca su opción elegida o la primera. */
  function enfocarControl(el: Element | null | undefined) {
    if (!el) return
    const objetivo = el.getAttribute('role') === 'radiogroup' ? (el.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? el.querySelector<HTMLElement>('[role="radio"]')) : (el as HTMLElement)
    objetivo?.focus()
  }

  // Foco inicial: el primer dato (Ámbito), no el botón Cerrar. Se difiere para que el diálogo termine de montarse y pausar la trampa de foco inferior.
  useEffect(() => {
    const id = window.setTimeout(() => enfocarControl(document.getElementById(formId)?.querySelector('[role="radiogroup"]')), 0)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Al guardar con errores, el foco va al primero en el orden de lectura (Ámbito antes que Descripción), tras pintarse sus marcas de error. */
  function enfocarPrimerError() {
    window.setTimeout(() => enfocarControl(document.getElementById(formId)?.querySelector('[aria-invalid="true"]')), 0)
  }

  const enviar = (ev: React.FormEvent<HTMLFormElement>) => handleSubmit(async (vals) => {
    if (bloqueado) return
    setErrorEnvio(null)
    if (esPlantilla) {
      // Una plantilla solo guarda una configuración: no crea gastos ni imputa a fondos.
      try {
        await mutPlantilla.guardar.mutateAsync({
          id: plantilla?.id, orden: orden ?? nPlantillas + 1,
          valores: {
            name: vals.template_name.trim(), description: vals.description.trim(), notes: vals.notes.trim() || null,
            original_currency: vals.original_currency,
            event_id: vals.event_id || null,
            default_amount: parseImporte(vals.amount), is_amount_variable: vals.amount_variable,
            ambito_id: vals.ambito_id, categoria_id: vals.categoria_id, subcategoria_id: vals.subcategoria_id || null,
            payment_method_id: vals.payment_method_id || null, default_fund_id: plantilla?.default_fund_id ?? null,
            expense_type: vals.expense_type, day_of_month: vals.day_of_month ? Number(vals.day_of_month) : null,
          },
        })
        toast.success(modo === 'plantilla-editar' ? 'Plantilla actualizada.' : 'Plantilla guardada.')
        onClose()
      } catch (e) {
        setErrorEnvio(mensajeDeError(e, 'No se pudo guardar la plantilla. Revisa los datos e inténtalo de nuevo.'))
      }
      return
    }
    if (!conversion) { setErrorEnvio('Completa una conversión válida antes de guardar.'); return }
    setEnviando(true)
    const expenseId = modo === 'editar' ? gasto!.id : idNuevo
    const anterior = modo === 'editar' ? (gasto?.receipt_path ?? null) : null
    try {
      let receipt: string | null = recibo
      if (archivo) {
        if (!subidoRef.current) {
          const hid = perfil.data?.household_id
          if (!hid) throw new Error('Perfil sin hogar')
          const ruta = rutaComprobante(hid, expenseId, archivo)
          // Intención previa: si el navegador se cierra tras subir el archivo, el servidor podrá limpiarlo más tarde.
          await registrarLimpieza([ruta], 'intencion', 10)
          const { error } = await supabase.storage.from('comprobantes').upload(ruta, archivo, { contentType: archivo.type, upsert: false })
          if (error) throw error
          subidoRef.current = ruta
        }
        // El servidor examina el contenido real; si lo rechaza, ya lo eliminó de Storage.
        if (!validadoRef.current) {
          await validarSubida('comprobantes', subidoRef.current)
          validadoRef.current = true
        }
        receipt = subidoRef.current
      }
      const payload: PayloadGasto = {
        expense_date: vals.expense_date,
        ...conversion,
        amount: Number(conversion.amount),
        description: vals.description.trim(),
        ambito_id: vals.ambito_id,
        categoria_id: vals.categoria_id,
        subcategoria_id: vals.subcategoria_id || null,
        payment_method_id: vals.payment_method_id,
        expense_type: vals.expense_type,
        is_recurring: vals.is_recurring,
        notes: vals.notes.trim(),
        receipt_path: receipt,
        template_id: modo === 'desde-plantilla' ? (plantilla?.id ?? null) : undefined,
        event_id: vals.event_id || null, event_item_id: vals.event_item_id || null, event_commitment_id: vals.event_commitment_id || null,
      }
      const reporte =
        modo === 'editar'
          ? await mut.actualizar.mutateAsync({ id: gasto!.id, payload })
          : await mut.crear.mutateAsync({ payload: { ...payload, id: expenseId }, clave })
      subidoRef.current = null
      validadoRef.current = false
      // Solo tras guardar con éxito se elimina el comprobante reemplazado o quitado (nunca antes).
      if (anterior && anterior !== receipt) await borrarArchivo(anterior, 'reemplazo')
      toast.success(modo === 'editar' ? 'Gasto actualizado.' : 'Gasto guardado.')
      for (const w of reporte.warnings ?? []) {
        toast.warning(w.code === 'general_negative' ? `El Fondo General queda en ${formatSoles(w.remaining_after)}.` : `${w.fund_name} queda en sobregasto: ${formatSoles(w.remaining_after)}.`)
      }
      onClose()
    } catch (e) {
      if (esErrorDeRed(e)) {
        // Resultado ambiguo: puede que el gasto sí se haya guardado y apunte al archivo. Se conserva y se reintenta con la misma ruta y clave.
        setErrorEnvio('No se pudo confirmar si el gasto se guardó. Es seguro reintentar: se usa la misma clave y no se duplicará.')
      } else {
        // Fallo definitivo: el archivo recién subido sobra. El comprobante que ya tenía el gasto no se toca.
        if (subidoRef.current) {
          await borrarArchivo(subidoRef.current)
          subidoRef.current = null
          validadoRef.current = false
        }
        setErrorEnvio(mensajeDeError(e, 'No se pudo guardar el gasto. Revisa los datos e inténtalo de nuevo.'))
      }
    } finally {
      setEnviando(false)
    }
  }, enfocarPrimerError)(ev)

  const resumenValido = parseImporte(v.amount ?? '') !== null && Boolean(v.expense_date)
  const titulo = { nuevo: 'Nuevo gasto', editar: 'Editar gasto', clonar: 'Clonar gasto', plantilla: 'Nueva plantilla de gasto', 'plantilla-editar': 'Editar plantilla de gasto', 'desde-plantilla': 'Registrar gasto' }[modo]
  const textoGuardar = { nuevo: 'Guardar gasto', editar: 'Guardar cambios', clonar: 'Guardar gasto', plantilla: 'Guardar plantilla', 'plantilla-editar': 'Guardar cambios', 'desde-plantilla': 'Confirmar gasto' }[modo]
  const descripcionModal = ({
    clonar: 'La copia conserva la fecha del gasto original.',
    plantilla: 'No afecta a tus fondos hasta registrar el gasto.',
    'plantilla-editar': 'Se aplica a próximos registros; conserva los gastos existentes.',
    'desde-plantilla': `Con la plantilla «${plantilla?.name ?? ''}». La plantilla no cambia.`,
  } as Partial<Record<ModoGasto, string>>)[modo]
  const pendiente = enviando || mut.crear.isPending || mut.actualizar.isPending || mutPlantilla.guardar.isPending
  const importePlantilla = parseImporte(v.amount ?? '')

  return (
    <Modal open onOpenChange={(o) => !o && !pendiente && onClose()} title={titulo} size="xl"
      sucio={isDirty || Boolean(archivo) || (modo === 'editar' && recibo !== (gasto?.receipt_path ?? null))}
      footer={(cerrar) => (
        <>
          {esPlantilla ? (
            <p className="mr-auto min-w-0 truncate text-sm text-muted" aria-live="polite"><b className="text-fg">{v.template_name?.trim() || 'Sin nombre'}</b> · {v.amount_variable ? 'importe variable' : importePlantilla !== null ? formatOriginal(importePlantilla, v.original_currency) : 'sin importe'}</p>
          ) : resumenValido && <p className="mr-auto min-w-0 truncate text-sm text-muted" aria-live="polite">Se guardará <b className="num text-fg">{formatSoles(Number(conversion?.amount ?? 0))}</b> · {formatFecha(v.expense_date ?? HOY, formato)}{medioSel ? ` · ${medioSel.name}` : ''}</p>}
          <Button variant="secondary" onClick={cerrar} disabled={pendiente}>Cancelar</Button>
          <Button type="submit" form={formId} loading={pendiente} disabled={bloqueado}>{pendiente ? 'Guardando…' : textoGuardar}</Button>
        </>
      )}
      description={descripcionModal}>
      <form id={formId} onSubmit={enviar} noValidate className="grid min-w-0 gap-4 lg:grid-cols-2 lg:gap-x-6">
        <div className="flex min-w-0 flex-col gap-4">
          {errorEnvio && <Alert tone="error">{errorEnvio}</Alert>}

          {/* Cascada: cada paso aparece al elegir el anterior, con el icono, el color y el orden del Catálogo. */}
          <div className="flex min-w-0 flex-col gap-3">
            {catalogo.isPending ? <Cargando etiqueta="Cargando catálogo"><SkTexto lineas={3} /></Cargando> : catalogo.isError ? <ErrorState message="No se pudo cargar el catálogo." onRetry={catalogo.refetch} /> : <CampoChips etiqueta="Ámbito" error={errors.ambito_id?.message}>
              {(id) => (
                <Controller control={control} name="ambito_id" render={({ field }) => (
                  <SelectorChips etiqueta="Ámbito" items={catalogo.ambitos} value={field.value} invalido={Boolean(errors.ambito_id)} descritoPor={id}
                    onChange={(x) => { field.onChange(x); setValue('categoria_id', ''); setValue('subcategoria_id', '') }} />
                )} />
              )}
            </CampoChips>}

            {v.ambito_id ? (
              <div className="paso-cascada">
                <CampoChips etiqueta="Categoría" contexto={ambitoSel?.name} error={errors.categoria_id?.message}>
                  {(id) => (
                    <Controller control={control} name="categoria_id" render={({ field }) => (
                      <SelectorChips etiqueta="Categoría" items={categorias} value={field.value} invalido={Boolean(errors.categoria_id)} descritoPor={id}
                        onChange={(x) => { field.onChange(x); setValue('subcategoria_id', '') }} />
                    )} />
                  )}
                </CampoChips>
              </div>
            ) : <p className="rounded-md bg-surface-2 px-3 py-2 text-sm text-muted">Elige un ámbito y aparecen sus categorías.</p>}

            {v.categoria_id && (
              <div className="paso-cascada">
                {subcategorias.length === 0 ? (
                  <p className="rounded-md bg-surface-2 px-3 py-2 text-sm text-muted">Esta categoría no tiene subcategorías.</p>
                ) : (
                  <CampoChips etiqueta="Subcategoría (opcional)" contexto={categoriaSel?.name}>
                    {() => (
                      <Controller control={control} name="subcategoria_id" render={({ field }) => (
                        <SelectorChips etiqueta="Subcategoría (opcional)" items={subcategorias} value={field.value} limpiable
                          onChange={field.onChange} />
                      )} />
                    )}
                  </CampoChips>
                )}
              </div>
            )}
          </div>

          <Field label="Descripción" error={errors.description?.message}>
            {(p) => <Controller control={control} name="description" render={({ field }) => (
              <DescripcionInteligente {...p} name={field.name} ref={field.ref} onBlur={field.onBlur} value={field.value} onValueChange={field.onChange} maxLength={200}
                contexto={{ tipo: 'expense', ambito_id: v.ambito_id ?? '', categoria_id: v.categoria_id ?? '', subcategoria_id: v.subcategoria_id ?? '' }} />
            )} />}
          </Field>

          {esPlantilla && (
            <Field label="Nombre de plantilla" error={errors.template_name?.message}>
              {(p) => <Input {...p} {...register('template_name')} />}
            </Field>
          )}

          <SelectorEventoGasto evento={v.event_id ?? ''} concepto={v.event_item_id ?? ''} compromiso={v.event_commitment_id ?? ''} soloEvento={esPlantilla} conservarHistorial={modo === 'editar'}
            onEvento={(id) => { setValue('event_id', id, { shouldDirty: true }); setValue('event_item_id', ''); setValue('event_commitment_id', '') }}
            onConcepto={(id) => { setValue('event_item_id', id, { shouldDirty: true }); setValue('event_commitment_id', '') }}
            onCompromiso={(id, item) => { setValue('event_commitment_id', id, { shouldDirty: true }); if (item) setValue('event_item_id', item, { shouldDirty: true }) }} />
          {origenNoDisponible && <p role="status" className="text-xs text-muted">El evento de origen ya no recibe gastos y se ha omitido. Puedes elegir otro o continuar sin evento.</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <CampoChips etiqueta={esPlantilla ? 'Medio de pago (opcional)' : 'Medio de pago'} error={errors.payment_method_id?.message}>
            {(id) => (
              <Controller control={control} name="payment_method_id" render={({ field }) => (
                <SelectorChips etiqueta="Medio de pago" variante="ficha" items={catalogo.medios} value={field.value} invalido={Boolean(errors.payment_method_id)} descritoPor={id}
                  limpiable={esPlantilla} onChange={(x) => field.onChange(x)} />
              )} />
            )}
          </CampoChips>

          <div className="flex min-w-0 flex-col gap-1.5">
            <Controller control={control} name="amount" render={({ field }) => (
              <ImporteMoneda titulo={esPlantilla ? 'Importe sugerido' : 'Importe del gasto'} aria-label={esPlantilla ? 'Importe sugerido' : 'Importe'} aria-describedby={errors.amount ? idErrorImporte : undefined} invalid={Boolean(errors.amount)}
                currency={v.original_currency ?? 'PEN'} onCurrencyChange={(c) => setValue('original_currency', c, { shouldDirty: true })} amount={field.value} onAmountChange={field.onChange} date={v.expense_date ?? HOY} template={esPlantilla} onConversionChange={setConversion}
                initial={modo === 'editar' && gasto?.original_currency === 'USD' ? { original_currency: 'USD', original_amount: String(gasto.original_amount), amount: String(gasto.amount), exchange_rate: String(gasto.exchange_rate), exchange_rate_source: gasto.exchange_rate_source, exchange_rate_reference_date: gasto.exchange_rate_reference_date, conversion_method: gasto.conversion_method as Conversion['conversion_method'], exchange_rate_fetched_at: gasto.exchange_rate_fetched_at, conversion_snapshot_version: 1 } : undefined} />
            )} />
            {errors.amount && <p id={idErrorImporte} className="text-sm text-bad">{errors.amount.message}</p>}
          </div>
          {esPlantilla && (
            <label className="-mt-1 flex items-center gap-2 text-sm font-medium" title="Si varía, el importe sugerido es solo una referencia y se confirma al registrar; nunca se asume cero.">
              <input type="checkbox" {...register('amount_variable')} /> ¿El importe varía?
            </label>
          )}

          <div className="grid gap-4 min-[420px]:grid-cols-2">
            {esPlantilla ? (
              <Field label="Día sugerido" error={errors.day_of_month?.message}>
                {(p) => <Input {...p} inputMode="numeric" placeholder="1–31" title="Se propone este día en cada mes (en meses cortos, el último día). Vacío: eliges la fecha al registrar." {...register('day_of_month')} />}
              </Field>
            ) : (
            <Field label="Fecha" error={errors.expense_date?.message}>
              {(p) => <Controller control={control} name="expense_date" render={({ field }) => <DatePicker id={p.id} aria-describedby={p['aria-describedby']} invalid={p['aria-invalid']} value={field.value} onChange={field.onChange} formato={formato} />} />}
            </Field>
            )}
            <div className="flex min-w-0 flex-col gap-1.5">
              <span id="tipo-label" className="text-sm font-medium">Tipo de gasto</span>
              <Controller control={control} name="expense_type" render={({ field }) => (
                <div role="radiogroup" aria-labelledby="tipo-label" className="inline-flex self-start rounded-md bg-surface-2 p-0.5 text-sm font-semibold">
                  {([['variable', 'Variable'], ['fixed', 'Fijo']] as const).map(([val, label]) => (
                    <button key={val} type="button" role="radio" aria-checked={field.value === val} onClick={() => field.onChange(val)}
                      className={cn('rounded px-3 py-1.5', field.value === val ? 'bg-surface text-pri shadow-sm' : 'text-muted')}>{label}</button>
                  ))}
                </div>
              )} />
            </div>
          </div>

          {!esPlantilla && <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('is_recurring')} /> Es un gasto recurrente</label>}
          {!esPlantilla && <aside aria-label="Imputación a fondos" className="flex min-w-0 flex-col gap-2 border-t border-line pt-3">
            <h3 className="font-display text-sm font-bold">Cobertura estimada por fondos <span className="text-xs font-normal text-muted">· se confirma al guardar</span></h3>
            <PanelPrevio payload={payloadPrevio} actualizando={previoActualizando} error={previo.isError} reporte={payloadPrevio === payloadDebounced ? previo.data : undefined} />
          </aside>}
        </div>
        <details className="group min-w-0 rounded-lg border border-line lg:col-span-2" open={detallesAbiertos} onToggle={(e) => setDetalles((e.currentTarget as HTMLDetailsElement).open)}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium">
            <span>Detalles adicionales{!detallesAbiertos && (v.notes || recibo || archivo) ? <span className="ml-2 text-xs font-normal text-muted">{[v.notes ? 'notas' : '', recibo || archivo ? 'comprobante' : ''].filter(Boolean).join(' · ')}</span> : null}</span>
            <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="grid min-w-0 gap-4 border-t border-line p-3 lg:grid-cols-2">
            <Field label="Notas (opcional)" error={errors.notes?.message}>
              {(p) => <textarea {...p} rows={2} {...register('notes')} className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-sm placeholder:text-muted" placeholder="Detalles que no caben en el concepto" />}
            </Field>
  
            {!esPlantilla && <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Comprobante (opcional)</span>
              {recibo && !archivo ? (
                <div className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm">
                  <Paperclip className="size-4 text-muted" aria-hidden="true" />
                  <span className="flex-1 truncate">{recibo.split('/').pop()}</span>
                  <button type="button" aria-label="Quitar comprobante" onClick={() => setRecibo(null)} className="grid size-6 place-items-center rounded hover:bg-surface-2"><X className="size-4" aria-hidden="true" /></button>
                </div>
              ) : (
                <input type="file" accept={TIPOS_ARCHIVO.join(',')} aria-label="Comprobante" onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)}
                  className="text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:font-medium" />
              )}
              <p className="text-xs text-muted">Imagen JPG, PNG o WebP, o PDF. Máximo 5 MB. Se guarda en un espacio privado.</p>
              {errorArchivo && <p role="alert" className="text-sm text-bad">{errorArchivo}</p>}
            </div>}
          </div>
        </details>
      </form>
    </Modal>
  )
}

function PanelPrevio({ payload, actualizando, error, reporte }: { payload: string | null; actualizando: boolean; error: boolean; reporte?: import('./useGastos').ReporteGasto }) {
  if (!payload) return <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">Completa los datos para ver la cobertura.</p>
  if (error) return <Alert tone="error">No se pudo calcular la cobertura. Puedes guardar igualmente: el servidor valida y asigna los fondos.</Alert>
  if (!reporte) return <div role="status" aria-label="Calculando cobertura" className="flex flex-col gap-2"><Skeleton className="h-8" /></div>
  if (reporte.blocked) {
    return (
      <Alert tone="error">
        <p className="font-semibold">No se puede guardar con esta combinación.</p>
        <p className="mt-1">{(reporte.reason && MOTIVOS[reporte.reason]) || reporte.message}</p>
      </Alert>
    )
  }
  return (
    <div className={cn('flex flex-col gap-2', actualizando && 'opacity-60')} aria-live="polite">
      <ul className="flex flex-col gap-2">
        {reporte.allocations.map((a) => (
          <li key={a.fund_id} className="rounded-md border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{a.fund_name}</span>
              <span className="num font-semibold">{a.fund_currency === 'USD' ? formatOriginal(a.fund_amount ?? a.amount, 'USD') : formatSoles(a.amount)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
              <Pill tone={a.is_general ? 'warn' : 'pri'}>{a.is_general ? 'Excedente al General' : 'Fondo específico'}</Pill>
              <span className={cn('num', a.remaining_after < 0 && 'font-semibold text-bad')}>Saldo después: {formatOriginal(a.remaining_after, a.fund_currency ?? 'PEN')}</span>
            </div>
          </li>
        ))}
      </ul>
      {reporte.uncovered && (
        <Alert tone="info">
          <p className="font-semibold">Sin fondo para {formatOriginal(reporte.uncovered.original_amount, reporte.uncovered.currency)}{reporte.uncovered.currency === 'USD' ? ` (${formatSoles(reporte.uncovered.amount)})` : ''}.</p>
          <p className="mt-0.5">Los fondos elegibles no lo cubren por su moneda. El gasto se guarda completo y cuenta en el Dashboard; ningún otro fondo se descuenta.</p>
        </Alert>
      )}
      {reporte.warnings.map((w) => (
        <Alert key={`${w.fund_id}-${w.code}`} tone="info">
          {w.code === 'general_negative'
            ? `El Fondo General quedará en ${formatOriginal(w.remaining_after, w.fund_currency ?? 'PEN')}. Un saldo negativo no impide guardar.`
            : `${w.fund_name} quedará en sobregasto (${formatOriginal(w.remaining_after, w.fund_currency ?? 'PEN')}). Se registra el importe completo.`}
        </Alert>
      ))}
    </div>
  )
}
