import { NextRequest } from 'next/server'
import { supabaseAdmin, CORS_HEADERS, errorInterno, normalizeUrl } from '@/lib/supabaseAdmin'

const MAX_NOMBRE = 60
const MAX_MENSAJE = 500
const MAX_LISTA = 100

/**
 * Muro de mensajes de los invitados.
 * Tabla propia (`mensajes`), independiente de `invitados`: las bodas que no
 * usan esta sección no se ven afectadas en nada.
 */
export async function POST(req: NextRequest) {
  let body: { url_boda?: string; nombre?: string; mensaje?: string }

  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400, headers: CORS_HEADERS })
  }

  const urlBoda = typeof body.url_boda === 'string' ? normalizeUrl(body.url_boda) : ''
  const nombre = typeof body.nombre === 'string' ? body.nombre.trim().slice(0, MAX_NOMBRE) : ''
  const mensaje = typeof body.mensaje === 'string' ? body.mensaje.trim().slice(0, MAX_MENSAJE) : ''

  if (!urlBoda || !nombre || !mensaje) {
    return Response.json(
      { error: 'url_boda, nombre y mensaje son requeridos' },
      { status: 400, headers: CORS_HEADERS }
    )
  }

  const supabase = supabaseAdmin()

  const { data, error } = await supabase
    .from('mensajes')
    .insert({ url_boda: urlBoda, nombre, mensaje })
    .select('id,nombre,mensaje,creado_en')
    .single()

  if (error) {
    return errorInterno('mensajes', error)
  }

  return Response.json({ ok: true, mensaje: data }, { headers: CORS_HEADERS })
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const urlBoda = url.searchParams.get('url_boda')

  if (!urlBoda) {
    return Response.json({ error: 'url_boda es requerido' }, { status: 400, headers: CORS_HEADERS })
  }

  const supabase = supabaseAdmin()

  const { data, error } = await supabase
    .from('mensajes')
    .select('id,nombre,mensaje,creado_en')
    .eq('url_boda', normalizeUrl(urlBoda))
    .eq('oculto', false)
    .order('creado_en', { ascending: false })
    .limit(MAX_LISTA)

  if (error) {
    return errorInterno('mensajes', error)
  }

  return Response.json({ ok: true, mensajes: data ?? [] }, { headers: CORS_HEADERS })
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}
