'use client'
import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'

// Un solo canal por evento y pestaña, aunque varias secciones lo escuchen
const oyentes = new Map<string, Set<() => void>>()

function escuchar(bodaId: string, aviso: () => void): () => void {
  let grupo = oyentes.get(bodaId)
  if (!grupo) {
    const nuevo = new Set<() => void>()
    grupo = nuevo
    oyentes.set(bodaId, nuevo)
    supabase
      .channel(`panel-${bodaId}`)
      .on('broadcast', { event: 'cambio' }, () => nuevo.forEach(f => f()))
      .subscribe()
  }
  const g = grupo
  g.add(aviso)
  return () => { g.delete(aviso) }
}

/**
 * Tiempo real: la base avisa "algo cambió" (sin datos) y el panel vuelve a pedir su lista con su
 * sesión. Respaldo por si el aviso se pierde: al volver a la pestaña y cada 60 segundos.
 */
export function useCambios(bodaId: string | undefined, alCambiar: () => void) {
  const actual = useRef(alCambiar)
  useEffect(() => { actual.current = alCambiar }, [alCambiar])

  useEffect(() => {
    if (!bodaId) return
    let espera: ReturnType<typeof setTimeout> | undefined
    const aviso = () => {
      clearTimeout(espera)
      espera = setTimeout(() => actual.current(), 400)
    }
    const siVisible = () => { if (document.visibilityState === 'visible') aviso() }
    const dejar = escuchar(bodaId, aviso)
    const cada = setInterval(siVisible, 60000)
    document.addEventListener('visibilitychange', siVisible)
    return () => {
      clearTimeout(espera)
      clearInterval(cada)
      document.removeEventListener('visibilitychange', siVisible)
      dejar()
    }
  }, [bodaId])
}
