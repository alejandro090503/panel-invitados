import { supabase } from '@/lib/supabase'
import type { Boda } from '@/lib/supabase'
import { EVENTO_VENCIDA, cerrarSesion, guardarSesion, leerToken, slugActual } from '@/lib/token'

/** Lo único que se sabe de un evento antes de poner la contraseña */
export type InfoPanel = Pick<Boda, 'slug' | 'nombre' | 'url_boda'>

/** `sinConexion` = la base no respondió; `info: null` sin él = el panel de verdad no existe */
export async function leerInfo(slug: string): Promise<{ info: InfoPanel | null; sinConexion: boolean }> {
  for (let intento = 0; ; intento++) {
    const { data, error } = await supabase.rpc('panel_info', { p_slug: slug })
    if (!error) return { info: (data as InfoPanel | null) ?? null, sinConexion: false }
    if (intento === 1) return { info: null, sinConexion: true }
    await new Promise(r => setTimeout(r, 1200))
  }
}

export type ResultadoEntrar = 'ok' | 'clave' | 'espera' | 'conexion'

export async function entrar(slug: string, clave: string): Promise<ResultadoEntrar> {
  const { data, error } = await supabase.rpc('panel_entrar', { p_slug: slug, p_clave: clave })
  if (error || !data) return 'conexion'
  const r = data as { ok: boolean; token?: string; error?: string }
  if (r.ok && r.token) {
    guardarSesion(slug, r.token)
    return 'ok'
  }
  return r.error === 'espera' ? 'espera' : 'clave'
}

/** true = vigente · false = venció o la cerraron · null = no se pudo preguntar (no se saca a nadie) */
export async function sesionViva(slug: string): Promise<boolean | null> {
  if (!leerToken(slug)) return false
  const { data, error } = await supabase.rpc('panel_sesion')
  if (error) return null
  return !!data
}

/**
 * Con la sesión vencida la base responde listas VACÍAS, no un error. Antes de mostrar
 * "0 invitados" se confirma que la sesión siga viva; si no, el panel pide la contraseña.
 */
export async function sesionSigue(): Promise<boolean> {
  const slug = slugActual()
  if ((await sesionViva(slug)) !== false) return true
  cerrarSesion(slug)
  window.dispatchEvent(new Event(EVENTO_VENCIDA))
  return false
}
