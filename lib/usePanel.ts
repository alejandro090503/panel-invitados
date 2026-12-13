'use client'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Boda } from '@/lib/supabase'
import { leerInfo, sesionViva, type InfoPanel } from '@/lib/sesion'
import { EVENTO_VENCIDA, cerrarSesion, haySesion } from '@/lib/token'

/**
 * Carga de un panel: primero los datos públicos (nombre), luego la sesión y solo con ella
 * la fila completa del evento. `auth` null = todavía no se sabe.
 */
export function usePanel(slug: string) {
  const [info, setInfo] = useState<InfoPanel | null>(null)
  const [boda, setBoda] = useState<Boda | null>(null)
  const [auth, setAuth] = useState<boolean | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [sinConexion, setSinConexion] = useState(false)

  const abrir = useCallback(async () => {
    const viva = haySesion(slug) ? await sesionViva(slug) : false
    if (viva === false) {
      cerrarSesion(slug)
      setBoda(null)
      setAuth(false)
      return
    }
    const { data, error } = viva === null
      ? { data: null, error: true }
      : await supabase.from('bodas').select('*').eq('slug', slug).maybeSingle()
    if (error || !data) { setSinConexion(true); return }
    setBoda(data as Boda)
    setAuth(true)
  }, [slug])

  const cargar = useCallback(async () => {
    const r = await leerInfo(slug)
    if (r.sinConexion) { setSinConexion(true); return }
    if (!r.info) { setNotFound(true); return }
    setInfo(r.info)
    await abrir()
  }, [slug, abrir])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial; los setState ocurren tras el await
  useEffect(() => { cargar() }, [cargar])

  useEffect(() => {
    const alVencer = () => { setBoda(null); setAuth(false) }
    window.addEventListener(EVENTO_VENCIDA, alVencer)
    return () => window.removeEventListener(EVENTO_VENCIDA, alVencer)
  }, [])

  const reintentar = useCallback(() => { setSinConexion(false); cargar() }, [cargar])
  const alEntrar = useCallback(() => { setAuth(null); abrir() }, [abrir])
  /** Vuelve a leer el evento; si falla se queda lo que ya se veía */
  const recargar = useCallback(async () => {
    const { data } = await supabase.from('bodas').select('*').eq('slug', slug).maybeSingle()
    if (data) setBoda(data as Boda)
  }, [slug])

  return { info, boda, auth, notFound, sinConexion, reintentar, alEntrar, recargar }
}
