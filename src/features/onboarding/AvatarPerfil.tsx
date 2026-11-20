import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Trash2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { claves } from '@/lib/consultas'
import { mensajeDeError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { ArchivoRechazado } from '@/lib/validarSubida'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePerfil } from '@/features/perfil/usePerfil'
import { AvatarInvalido, guardarAvatar, quitarAvatar } from './avatar'

/** URL firmada (privada y temporal) de la foto del perfil; null si no hay foto. */
export function useAvatarUrl(ruta: string | null | undefined) {
  return useQuery({
    queryKey: ['avatar-url', ruta ?? null],
    enabled: Boolean(ruta),
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('avatares').createSignedUrl(ruta!, 3600)
      if (error) throw error
      return data.signedUrl
    },
  })
}

export function Avatar({ nombre, ruta, tamano = 'size-16', className }: { nombre: string; ruta?: string | null; tamano?: string; className?: string }) {
  const url = useAvatarUrl(ruta)
  const inicial = (nombre.trim()[0] ?? '?').toUpperCase()
  if (url.data) return <img src={url.data} alt="" className={cn('shrink-0 rounded-full object-cover', tamano, className)} />
  return <span aria-hidden="true" className={cn('grid shrink-0 place-items-center rounded-full bg-pri-soft font-bold text-pri', tamano, className)}>{inicial}</span>
}

/** Foto de perfil con subir, cambiar y quitar. Valida el contenido en el navegador y de nuevo en el servidor. */
export function AvatarPerfil({ nombre }: { nombre: string }) {
  const { user } = useAuth()
  const perfil = usePerfil()
  const qc = useQueryClient()
  const entrada = useRef<HTMLInputElement>(null)
  const idEntrada = useId()
  const [error, setError] = useState<string | null>(null)

  const refrescar = () => qc.invalidateQueries({ queryKey: claves.perfil(user?.id) })
  const subir = useMutation({ mutationFn: (f: File) => guardarAvatar(user!.id, f), onSuccess: refrescar })
  const quitar = useMutation({ mutationFn: quitarAvatar, onSuccess: refrescar })
  const ocupado = subir.isPending || quitar.isPending
  const ruta = perfil.data?.avatar_path

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar nombre={nombre} ruta={ruta} tamano="size-20" />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <input ref={entrada} id={idEntrada} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Foto de perfil" className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              setError(null)
              subir.mutate(f, { onError: (er) => setError(er instanceof AvatarInvalido || er instanceof ArchivoRechazado ? er.message : mensajeDeError(er, 'No se pudo guardar la foto. Inténtalo de nuevo.')) })
            }} />
          <Button variant="secondary" loading={subir.isPending} disabled={ocupado} onClick={() => entrada.current?.click()}><Camera className="size-4" aria-hidden="true" />{ruta ? 'Cambiar foto' : 'Subir foto'}</Button>
          {ruta && <Button variant="ghost" loading={quitar.isPending} disabled={ocupado} onClick={() => { setError(null); quitar.mutate(undefined, { onError: () => setError('No se pudo quitar la foto.') }) }}><Trash2 className="size-4" aria-hidden="true" />Quitar</Button>}
        </div>
        <p className="text-xs text-muted">JPG, PNG o WebP. Se recorta en cuadrado y se guarda sin metadatos, en un espacio privado.</p>
      </div>
      {error && <div className="w-full"><Alert tone="error">{error}</Alert></div>}
    </div>
  )
}
