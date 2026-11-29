import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'

export type Finalidad = 'declaracion_mayor_18' | 'terminos' | 'privacidad' | 'cookies' | 'notificaciones' | 'comunicaciones'
export interface Consentimiento { id: string; purpose: string; doc_type: string | null; doc_version: string | null; granted: boolean; created_at: string }

/** Finalidades que la persona puede revocar desde Configuración (aceptar términos o privacidad se retira cerrando la cuenta, no con un interruptor). */
export const REVOCABLES: readonly string[] = ['cookies', 'notificaciones', 'comunicaciones']

export const ETIQUETA_FINALIDAD: Record<string, string> = {
  declaracion_mayor_18: 'Declaración de mayoría de edad (18 años o más)',
  terminos: 'Términos y Condiciones',
  privacidad: 'Política de Privacidad',
  cookies: 'Cookies no esenciales',
  notificaciones: 'Notificaciones',
  comunicaciones: 'Comunicaciones',
}

/** Estado vigente por finalidad: el registro más reciente. La evidencia es de solo agregar; revocar crea una fila nueva. */
export function ultimoPorFinalidad(filas: Consentimiento[]): Map<string, Consentimiento> {
  const out = new Map<string, Consentimiento>()
  for (const f of [...filas].sort((a, b) => a.created_at.localeCompare(b.created_at))) out.set(f.purpose, f)
  return out
}

export function useConsentimientos() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['consentimientos', user?.id ?? null],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.from('user_consents').select('id,purpose,doc_type,doc_version,granted,created_at').order('created_at')
      if (error) throw error
      return data as Consentimiento[]
    },
  })
}

export function useDocumentosLegales() {
  return useQuery({
    queryKey: ['documentos-legales'],
    queryFn: async () => {
      const { data, error } = await supabase.from('legal_documents').select('doc_type,version,title,url,published_at').order('published_at', { ascending: false })
      if (error) throw error
      return data
    },
  })
}

export function useRegistrarConsentimiento() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { finalidad: Finalidad; otorgado: boolean; docTipo?: string; docVersion?: string }) => {
      const { error } = await supabase.rpc('record_consent', { p_purpose: v.finalidad, p_granted: v.otorgado, p_doc_type: v.docTipo, p_doc_version: v.docVersion })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['consentimientos'] }),
  })
}
