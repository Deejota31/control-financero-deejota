import { useMutation, useQueryClient } from '@tanstack/react-query'
import { claves } from '@/lib/consultas'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'

export interface PasoOnboarding { step: number; display_name?: string; timezone?: string; theme?: 'claro' | 'oscuro'; date_format?: string; household_name?: string }

export function useGuardarOnboarding() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: PasoOnboarding) => {
      const { data, error } = await supabase.rpc('save_onboarding', { p: p as never })
      if (error) throw error
      return data
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: claves.perfil(user?.id) }), qc.invalidateQueries({ queryKey: ['hogar'] })]),
  })
}

export function useTerminarOnboarding() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('finish_onboarding')
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: claves.perfil(user?.id) }),
  })
}

export function useEstadoTour() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (estado: 'pending' | 'completed' | 'skipped') => {
      const { error } = await supabase.rpc('set_tour_status', { p_status: estado })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: claves.perfil(user?.id) }),
  })
}
