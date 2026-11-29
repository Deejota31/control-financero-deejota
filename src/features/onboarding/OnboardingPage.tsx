import { ErrorState } from '@/components/ui/States'
import { ArrowLeft, ArrowRight, CalendarCheck, Check, Home, Moon, ShieldCheck, Sparkles, Sun, User } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Combobox } from '@/components/ui/Combobox'
import { Field, Input } from '@/components/ui/Field'
import { FullScreenLoader } from '@/components/ui/Spinner'
import { cn } from '@/lib/cn'
import { formatFecha, toIso } from '@/lib/format'
import { mensajeDeError } from '@/lib/errors'
import { useAuth } from '@/features/auth/AuthProvider'
import { useHogar } from '@/features/dashboard/useDashboard'
import { FORMATOS_FECHA, zonasHorarias } from '@/features/perfil/perfil'
import { usePerfil } from '@/features/perfil/usePerfil'
import { ultimoPorFinalidad, useConsentimientos, useDocumentosLegales, useRegistrarConsentimiento } from '@/features/privacidad/consentimientos'
import { useTema } from '@/features/tema/ThemeProvider'
import { ThemeSwitch } from '@/features/tema/ThemeSwitch'
import { AvatarPerfil } from './AvatarPerfil'
import { useGuardarOnboarding, useTerminarOnboarding } from './useOnboarding'

const PASOS = [
  { id: 'bienvenida', titulo: 'Bienvenida', icono: ShieldCheck },
  { id: 'perfil', titulo: 'Tu perfil', icono: User },
  { id: 'preferencias', titulo: 'Preferencias', icono: Sparkles },
  { id: 'hogar', titulo: 'Tu hogar', icono: Home },
  { id: 'planificacion', titulo: 'Planificación', icono: CalendarCheck },
] as const

const HOY = toIso(new Date())
const ETIQUETA_FORMATO: Record<string, string> = { 'dd/MM/yyyy': 'Día / mes / año', 'MM/dd/yyyy': 'Mes / día / año', 'yyyy-MM-dd': 'Año-mes-día' }

function zonaDelNavegador(zonas: string[]): string {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (z && zonas.includes(z)) return z
  } catch { /* sin Intl */ }
  return 'America/Lima'
}

/**
 * Configuración inicial guiada. Cada «Continuar» guarda en el servidor (idempotente): si se interrumpe, al volver se retoma en el paso donde se quedó.
 * No crea datos financieros ni hogares: usa el perfil y el hogar que ya existen para la cuenta.
 */
export function OnboardingPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const perfil = usePerfil()
  const hogar = useHogar()
  const consentimientos = useConsentimientos()
  const documentos = useDocumentosLegales()
  const guardar = useGuardarOnboarding()
  const terminar = useTerminarOnboarding()
  const registrar = useRegistrarConsentimiento()
  const { setTema } = useTema()
  const zonas = useMemo(() => zonasHorarias(), [])

  const [paso, setPaso] = useState<number | null>(null)
  const [alias, setAlias] = useState<string | null>(null)
  const [tema, setTemaLocal] = useState<'claro' | 'oscuro' | null>(null)
  const [zona, setZona] = useState<string | null>(null)
  const [formato, setFormato] = useState<string | null>(null)
  const [nombreHogar, setNombreHogar] = useState<string | null>(null)
  const [mayor, setMayor] = useState(false)
  const [acepta, setAcepta] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)

  if (perfil.isPending || hogar.isPending || consentimientos.isPending || documentos.isPending) return <FullScreenLoader label="Preparando tu espacio…" />
  // Un error no es una carga: se dice y se ofrece reintentar.
  if (perfil.isError || hogar.isError || consentimientos.isError || documentos.isError) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
        <ErrorState message="No se pudo cargar tu configuración inicial." onRetry={() => { void perfil.refetch(); void hogar.refetch(); void consentimientos.refetch(); void documentos.refetch() }} />
      </main>
    )
  }
  if (perfil.data!.onboarding_status === 'completed' && !terminar.isPending && !terminar.isSuccess) return <Navigate to="/" replace />

  const p = perfil.data!
  // Retoma el paso guardado en el servidor mientras la persona no haya navegado todavía.
  const actual = paso ?? Math.min(p.onboarding_step, PASOS.length - 1)
  const nombre = alias ?? p.display_name ?? ''
  const temaElegido = tema ?? (p.theme === 'oscuro' ? 'oscuro' : 'claro')
  const zonaElegida = zona ?? (p.timezone && p.timezone !== 'UTC' ? p.timezone : zonaDelNavegador(zonas))
  const formatoElegido = formato ?? p.date_format
  const hogarNombre = nombreHogar ?? hogar.data!.name ?? ''
  const vigentes = ultimoPorFinalidad(consentimientos.data ?? [])
  const mayorVigente = vigentes.get('declaracion_mayor_18')?.granted === true
  // Solo se piden aceptaciones de documentos realmente publicados (no hay textos definitivos hasta la validación jurídica).
  const publicados = (documentos.data ?? []).filter((d, i, a) => a.findIndex((x) => x.doc_type === d.doc_type) === i)
  const pendientesDocs = publicados.filter((d) => vigentes.get(d.doc_type)?.doc_version !== d.version || vigentes.get(d.doc_type)?.granted !== true)
  const opcionesZona = (zonas.includes(zonaElegida) ? zonas : [zonaElegida, ...zonas]).map((z) => ({ value: z, label: z.replaceAll('_', ' ') }))

  async function continuar() {
    setError(null)
    try {
      if (actual === 0) {
        if (!mayorVigente) {
          if (!mayor) return setError('Para continuar confirma que tienes 18 años o más.')
          await registrar.mutateAsync({ finalidad: 'declaracion_mayor_18', otorgado: true })
        }
        for (const d of pendientesDocs) {
          if (!acepta[d.doc_type]) return setError('Acepta los documentos publicados para continuar.')
          await registrar.mutateAsync({ finalidad: d.doc_type as 'terminos', otorgado: true, docTipo: d.doc_type, docVersion: d.version })
        }
        await guardar.mutateAsync({ step: 1 })
      } else if (actual === 1) {
        if (nombre.trim().length > 80) return setError('El alias admite hasta 80 caracteres.')
        await guardar.mutateAsync({ step: 2, display_name: nombre.trim() })
      } else if (actual === 2) {
        await guardar.mutateAsync({ step: 3, theme: temaElegido, timezone: zonaElegida, date_format: formatoElegido })
        setTema(temaElegido)
      } else if (actual === 3) {
        if (!hogarNombre.trim()) return setError('Ponle un nombre a tu hogar.')
        await guardar.mutateAsync({ step: 4, household_name: hogarNombre.trim() })
      }
      setPaso(actual + 1)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'))
    }
  }

  async function finalizar(planificar: boolean) {
    setError(null)
    try {
      await terminar.mutateAsync()
      toast.success('¡Todo listo!')
      navigate('/', { replace: true, state: planificar ? { planificar: true } : null })
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo terminar la configuración. Inténtalo de nuevo.'))
    }
  }

  const ocupado = guardar.isPending || registrar.isPending || terminar.isPending
  const Cuerpo: Record<(typeof PASOS)[number]['id'], ReactNode> = {
    bienvenida: (
      <div className="flex flex-col gap-4">
        <p className="text-muted">Vamos a dejar tu cuenta lista en unos pocos pasos. Puedes cambiar todo después desde Configuración.</p>
        {!mayorVigente && (
          <label className="flex items-start gap-3 rounded-lg border border-line p-3">
            <input type="checkbox" checked={mayor} onChange={(e) => setMayor(e.target.checked)} className="mt-1 size-4 accent-[var(--pri)]" />
            <span className="text-sm">Declaro que tengo <b>18 años o más</b>. Por ahora la app es solo para personas adultas.</span>
          </label>
        )}
        {mayorVigente && <p className="flex items-center gap-2 text-sm text-ok"><Check className="size-4" aria-hidden="true" />Ya confirmaste que eres mayor de 18 años.</p>}
        {pendientesDocs.map((d) => (
          <label key={d.doc_type} className="flex items-start gap-3 rounded-lg border border-line p-3">
            <input type="checkbox" checked={Boolean(acepta[d.doc_type])} onChange={(e) => setAcepta({ ...acepta, [d.doc_type]: e.target.checked })} className="mt-1 size-4 accent-[var(--pri)]" />
            <span className="text-sm">Acepto: <a href={d.url} target="_blank" rel="noreferrer" className="font-medium text-pri underline">{d.title}</a></span>
          </label>
        ))}
        {publicados.length === 0 && <p className="text-xs text-muted">Los Términos y Condiciones y la Política de Privacidad se mostrarán aquí en cuanto se publiquen. Tus datos se usan solo para prestarte el servicio.</p>}
        <p className="text-xs text-muted">Si introduces datos de otras personas (por ejemplo, descripciones de gastos), evita incluir información sensible, sobre todo de menores de edad.</p>
      </div>
    ),
    perfil: (
      <div className="flex flex-col gap-5">
        <Field label="Alias" hint="Así te llamaremos en la app. Es opcional." error={nombre.trim().length > 80 ? 'Máximo 80 caracteres.' : undefined}>
          {(f) => <Input {...f} value={nombre} maxLength={90} autoComplete="nickname" onChange={(e) => setAlias(e.target.value)} />}
        </Field>
        <div className="flex flex-col gap-2"><span className="text-sm font-medium">Foto de perfil <span className="font-normal text-muted">(opcional)</span></span><AvatarPerfil nombre={nombre || user?.email || ''} /></div>
      </div>
    ),
    preferencias: (
      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Tema</legend>
          <div className="inline-flex w-fit rounded-lg border border-line bg-surface-2 p-1" role="radiogroup">
            {([['claro', 'Claro', Sun], ['oscuro', 'Oscuro', Moon]] as const).map(([v, etiqueta, Icono]) => (
              <button key={v} type="button" role="radio" aria-checked={temaElegido === v} onClick={() => { setTemaLocal(v); setTema(v) }}
                className={cn('flex items-center gap-2 rounded-md px-4 py-1.5 text-sm font-medium', temaElegido === v ? 'bg-surface text-pri shadow-sm' : 'text-muted hover:text-fg')}>
                <Icono className="size-4" aria-hidden="true" /> {etiqueta}
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Zona horaria" hint="Define cuándo empieza «hoy» y cada mes.">
          {(f) => <Combobox id={f.id} aria-describedby={f['aria-describedby']} value={zonaElegida} options={opcionesZona} placeholder="Elegir zona horaria" searchPlaceholder="Buscar zona horaria…" onChange={(v) => v && setZona(v)} />}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Formato de fecha</legend>
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup">
            {FORMATOS_FECHA.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={formatoElegido === f} onClick={() => setFormato(f)}
                className={cn('flex flex-col items-start gap-0.5 rounded-lg border p-3 text-left transition-colors', formatoElegido === f ? 'border-pri bg-pri-soft' : 'border-line hover:bg-surface-2')}>
                <span className="text-xs text-muted">{ETIQUETA_FORMATO[f]}</span>
                <span className="num text-base font-semibold">{formatFecha(HOY, f)}</span>
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    ),
    hogar: (
      <div className="flex flex-col gap-4">
        <p className="text-muted">Tu hogar agrupa todo lo que registres: gastos, fondos, eventos y plantillas. Por ahora eres su único titular.</p>
        <Field label="Nombre del hogar" error={undefined}>
          {(f) => <Input {...f} value={hogarNombre} maxLength={80} placeholder="Ej. Casa Pérez" onChange={(e) => setNombreHogar(e.target.value)} />}
        </Field>
      </div>
    ),
    planificacion: (
      <div className="flex flex-col gap-4">
        <p className="text-muted">El siguiente paso es <b>planificar el mes</b>: decidir cuánto asignas a cada fondo antes de gastar. Es lo que le da sentido al resto de la app.</p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
          <li>Primero define tus categorías y medios de pago en <b>Catálogo</b>.</li>
          <li>Luego crea tus fondos y reparte el presupuesto del mes.</li>
          <li>Registra cada gasto con el botón «+» y la app lo imputa al fondo correcto.</li>
        </ul>
        <p className="text-sm text-muted">Te mostraremos un breve recorrido por el Dashboard al entrar.</p>
      </div>
    ),
  }

  return (
    <div className="min-h-dvh bg-bg pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 pb-8 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">
        <header className="flex items-center justify-between gap-3">
          <BrandLogo variante="compacto" tono="aurora" tamano={34} />
          <ThemeSwitch />
        </header>
        <nav aria-label="Progreso de configuración">
          <ol className="grid grid-cols-5 gap-1.5">
            {PASOS.map((s, i) => (
              <li key={s.id} aria-current={i === actual ? 'step' : undefined} className="flex flex-col gap-1.5">
                <span className={cn('h-1.5 rounded-full', i <= actual ? 'bg-pri' : 'bg-line')} aria-hidden="true" />
                <span className={cn('truncate text-center text-[0.6875rem] font-medium sm:text-xs', i === actual ? 'text-fg' : 'text-muted')}>{s.titulo}</span>
              </li>
            ))}
          </ol>
        </nav>
        <main className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 sm:p-7">
          <h1 className="font-display text-2xl font-bold">{actual === 0 ? '¡Te damos la bienvenida!' : PASOS[actual].titulo}</h1>
          <p className="sr-only" aria-live="polite">Paso {actual + 1} de {PASOS.length}: {PASOS[actual].titulo}</p>
          {error && <Alert tone="error">{error}</Alert>}
          {Cuerpo[PASOS[actual].id]}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            {actual > 0 ? <Button variant="ghost" disabled={ocupado} onClick={() => { setError(null); setPaso(actual - 1) }}><ArrowLeft className="size-4" aria-hidden="true" />Atrás</Button> : <span />}
            {actual < PASOS.length - 1 ? (
              <Button loading={ocupado} onClick={continuar}>Continuar <ArrowRight className="size-4" aria-hidden="true" /></Button>
            ) : (
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" disabled={ocupado} onClick={() => finalizar(false)}>Lo haré después</Button>
                <Button loading={ocupado} onClick={() => finalizar(true)}>Planificar este mes <ArrowRight className="size-4" aria-hidden="true" /></Button>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
