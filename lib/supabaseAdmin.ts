import { createClient, SupabaseClient } from '@supabase/supabase-js'

/**
 * Cliente de las rutas del servidor: usa la llave service_role, que nunca llega al navegador.
 * TEMPORAL: el respaldo a la llave pública solo sirve para poder desplegar antes de tener la otra.
 * Se quita en el corte (2_cierre): con la base cerrada, la pública ya no puede confirmar nada.
 */
export function supabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  return createClient(url, key, { auth: { persistSession: false } })
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

/** El detalle de la base se queda en los registros del servidor; afuera solo sale un error genérico */
export function errorInterno(donde: string, error: unknown): Response {
  console.error(`[${donde}]`, error)
  return Response.json({ ok: false, error: 'error_interno' }, { status: 500, headers: CORS_HEADERS })
}

export function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

// Escapa los comodines de LIKE/ILIKE (%, _, \) para que el nombre se compare
// de forma literal. Sin esto, un nombre '%' haría match masivo (declinar toda
// la boda) o filtraría invitados de otros.
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, c => '\\' + c)
}

/**
 * Filtro "se llama exactamente así, sin importar mayúsculas". La API de la base trata `*` como
 * comodín en ilike y no hay forma de escaparlo: esos nombres se comparan con expresión regular.
 */
export function llamado<Q extends { ilike(c: string, p: string): Q; filter(c: string, o: string, v: string): Q }>(q: Q, nombre: string): Q {
  const n = nombre.trim()
  return n.includes('*')
    ? q.filter('nombre', 'imatch', `^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
    : q.ilike('nombre', escapeLike(n))
}

/**
 * Solo para envíos que NO dicen de qué evento son: resuelve a UNA invitación o a ninguna.
 * Primero por la página que hizo el envío (Origin), si es una invitación registrada; si no, solo
 * cuando hay una única invitación con ese nombre en todos los eventos.
 */
export async function invitacionSinUrl(
  supabase: SupabaseClient,
  origen: string | null,
  nombre: string,
): Promise<{ id: string | null; ambiguo: boolean; error: unknown }> {
  const url = origen ? normalizeUrl(origen) : ''
  if (/^https?:\/\//.test(url)) {
    const { data: boda, error } = await supabase.from('bodas').select('id').eq('url_boda', url).limit(1).maybeSingle()
    if (error) return { id: null, ambiguo: false, error }
    if (boda) {
      const r = await llamado(supabase.from('invitados').select('id').eq('url_boda', url), nombre)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      return { id: (r.data?.id as string | undefined) ?? null, ambiguo: false, error: r.error }
    }
  }
  const { data, error } = await llamado(supabase.from('invitados').select('id'), nombre).limit(2)
  if (error) return { id: null, ambiguo: false, error }
  return { id: data.length === 1 ? (data[0].id as string) : null, ambiguo: data.length > 1, error: null }
}
