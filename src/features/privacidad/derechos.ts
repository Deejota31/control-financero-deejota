import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'

export type TipoSolicitud = 'acceso' | 'rectificacion' | 'cancelacion' | 'oposicion'
export const TIPOS_SOLICITUD: Record<TipoSolicitud, string> = {
  acceso: 'Acceso a mis datos',
  rectificacion: 'Rectificación',
  cancelacion: 'Cancelación (eliminar datos o cuenta)',
  oposicion: 'Oposición a un uso de mis datos',
}
export const ETIQUETA_ESTADO: Record<string, string> = {
  recibida: 'Recibida', en_revision: 'En revisión', atendida: 'Atendida', rechazada: 'Rechazada', desistida: 'Retirada', cerrada_por_eliminacion: 'Cerrada',
}
export const estaAbierta = (estado: string) => estado === 'recibida' || estado === 'en_revision'
export const MAX_DETALLE = 2000
export const FRASE_ELIMINAR = 'ELIMINAR'

/** Mensajes de la base pensados para la persona (códigos propios); cualquier otro error se resume. */
export function mensajeSolicitud(e: unknown): string {
  const err = e as { code?: string; message?: string }
  if (err?.code && ['GD023', 'GD024', 'GD004', '22023'].includes(err.code) && err.message) return err.message
  return 'No se pudo completar. Inténtalo de nuevo.'
}

export function useSolicitudes() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['solicitudes-datos', user?.id ?? null],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.from('data_requests').select('id,type,detail,status,response,created_at,updated_at').order('created_at', { ascending: false }).limit(50)
      if (error) throw error
      return data
    },
  })
}

export function useAccionSolicitud() {
  const qc = useQueryClient()
  const alTerminar = () => qc.invalidateQueries({ queryKey: ['solicitudes-datos'] })
  const crear = useMutation({
    mutationFn: async (v: { tipo: TipoSolicitud; detalle: string }) => {
      const { error } = await supabase.rpc('crear_solicitud_datos', { p_type: v.tipo, p_detail: v.detalle })
      if (error) throw error
    },
    onSuccess: alTerminar,
  })
  const retirar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('desistir_solicitud_datos', { p_id: id })
      if (error) throw error
    },
    onSuccess: alTerminar,
  })
  return { crear, retirar }
}

/** ¿El servicio permite que la persona elimine su cuenta desde la aplicación? Ante cualquier duda, no. */
export function useEliminacionHabilitada() {
  return useQuery({
    queryKey: ['eliminacion-habilitada'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('eliminacion_habilitada')
      return !error && data === true
    },
  })
}

export interface ResultadoEliminacion { ok: boolean; mensaje?: string }

export async function eliminarCuenta(confirmacion: string): Promise<ResultadoEliminacion> {
  const { error } = await supabase.functions.invoke('delete-account', { body: { confirmacion } })
  if (!error) return { ok: true }
  const respuesta = (error as { context?: Response }).context
  const cuerpo = respuesta && typeof respuesta.json === 'function' ? ((await respuesta.json().catch(() => null)) as { error?: string } | null) : null
  return { ok: false, mensaje: cuerpo?.error ?? 'No se pudo completar la eliminación. Vuelve a intentarlo.' }
}
